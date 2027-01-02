<script lang="ts">
  import { editKeys } from "$lib/studio/shortcuts.ts";
  import { triggerBlobDownload } from "$lib/utils.ts";
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import {
    fieldCommand, fieldLocations, fieldDocument, movedVertex, pickField, projectField, readFieldPatch, readGeometry, vertexEdit,
    type StudioDraft, type FieldProjection, type Axis, type EditorWorkspaceClient, type Field, type FieldItem,
    type FieldEdit, type MeshVertex, type Geometry,
  } from "$lib/studio/workspaces/editorClient.ts";

  let { editor, tracks, handles = $bindable(), editing, mesh = $bindable(), projection = $bindable(), serverBaseUrl, draft = $bindable(), suggestedArea, onPreview }: {
    handles: boolean;
    editing: boolean;
    mesh: Geometry | null;
    projection: FieldProjection | null;
    tracks: import("$lib/model.ts").PreviewTrack[];
    serverBaseUrl: string;
    draft: StudioDraft;
    editor: EditorWorkspaceClient;
    suggestedArea?: number;
    onPreview: () => void;
  } = $props();

  let field = $state.raw<Field | null>(null);
  let vertexId = $state<number | null>(null);
  const vertex = $derived(vertexId === null ? null : mesh?.vertices[vertexId]);
  let selection = $state.raw<FieldItem | null>(null);
  const locations = $derived(fieldLocations(tracks));
  let search = $state("");
  const area = $derived.by(() => {
    const query = search.trim().toLowerCase();
    if (/^\d{1,5}$/.test(query) && Number(query) < 65535) return Number(query);
    const matches = locations.filter(item => item.label.toLowerCase().includes(query));
    return query && matches.length === 1 ? matches[0]?.id : undefined;
  });
  const title = $derived(locations.find(item => item.id === field?.area)?.label ?? `Area ${field?.area}`);

  const changes = $derived(draft.changes);
  const cursor = $derived(draft.cursor);
  let busy = $state(false);
  let message = $state("");
  let map = $state<HTMLCanvasElement>();
  let controller: AbortController | undefined;
  let follow = $state(false);
  let zoomed = $state(false);
  let drag = $state.raw<{ item: Field["models"][number]; x: number; z: number } | null>(null);
  const view = $derived.by(() => {
    if (!field) return null;
    const width = zoomed ? Math.min(24, field.width) : field.width;
    const height = zoomed ? Math.min(16, field.height) : field.height;
    const center = selection ?? field.player;
    const x = Math.max(0, Math.min(field.width - width, Math.round(center.x - width / 2)));
    const z = Math.max(0, Math.min(field.height - height, Math.round(center.z - height / 2)));
    return { x, z, width, height, unit: 640 / Math.max(width, height) };
  });
  let patchInput = $state<HTMLInputElement>();
  const patch = $derived(field && cursor ? fieldDocument(field.area, changes.slice(0, cursor).map(c => c.after)) : null);
  const modTitle = $derived(draft.modTitle ?? title);
  let exportStatus = $state("");

  let includeScript = $state(false);
  $effect(() => {
    // Authorize only the selected source and destination.
    void draft.script;
    void modTitle;
    void patch;
    includeScript = false;
  });

  async function downloadMod() {
    if (!patch || !modTitle.trim() || busy) return;
    const owner = controller;
    const script = includeScript ? draft.script : undefined;
    busy = true;
    const mod = await editor.exportFieldMod(modTitle.trim(), patch, script);
    if (owner?.signal.aborted) return;
    busy = false;
    if (!mod) {
      exportStatus = "Could not create the mod. Check the name and Studio server version.";
      return;
    }
    triggerBlobDownload(mod.blob, mod.filename);
    draft = { ...draft, saved: cursor };
    includeScript = false;
    exportStatus = `Downloaded ${mod.filename} ${script ? "with the control script" : "without scripts"}.`;
  }

  async function importEdits(file: File) {
    if (!field) return;
    const owner = controller;
    busy = true;
    let edits;
    try {
      edits = await readFieldPatch(field, await file.text(), editor);
    } catch {
      message = `Choose compatible edits for area ${field.area}.`;
      return;
    } finally {
      if (!owner?.signal.aborted) busy = false;
    }
    for (const { before, after } of edits) {
      if (owner?.signal.aborted) return;
      if (fieldCommand(before) === fieldCommand(after)) continue;
      const previous = cursor;
      await apply(before, after);
      if (cursor === previous) return;
    }
    message = "Edits imported.";
  }

  function nearestCell(data: Field, x: number, z: number) {
    return data.cells[Math.round(z) * data.width + Math.round(x)] ?? data.cells[0] ?? data.models[0] ?? null;
  }

  async function load(target?: number) {
    if (target !== undefined && cursor !== draft.saved && !window.confirm("Discard your unexported field edits?")) return;
    controller?.abort();
    const operation = new AbortController();
    controller = operation;
    busy = true;
    message = "Reading field…";
    if (target !== undefined) {
      const result = await editor.execCommand(`preview_area ${target}`);
      if (operation.signal.aborted) return;
      if (!result?.ok) {
        message = "Area unavailable. Check the area number and mounted disc.";
        busy = false;
        return;
      }
      onPreview();
    }
    const data = await editor.readField();
    if (operation.signal.aborted) return;
    vertexId = null;
    exportStatus = "";
    field = data;
    search = "";
    selection = data ? nearestCell(data, data.player.x, data.player.z) : null;
    if (target !== undefined || (data && (data.area !== draft.area || serverBaseUrl !== draft.server))) {
      draft = { ...draft, changes: [], cursor: 0, saved: 0, modTitle: undefined, area: data?.area, server: serverBaseUrl };
    }
    message = data ? "" : "Open an area with a field-enabled native game and a mounted disc.";
    busy = false;
  }

  $effect(() => {
    const owner = editor;
    untrack(() => void load());
    return () => {
      controller?.abort();
      if (follow) void owner.execCommand("field_camera reset");
    };
  });

  function record(before: FieldEdit, after: FieldEdit, step: number) {
    exportStatus = "";
    draft = {
      ...draft,
      changes: step ? changes : [...changes.slice(0, cursor), { before, after }],
      cursor: cursor + (step || 1),
      saved: !step && draft.saved > cursor ? -1 : draft.saved,
    };
    message = "";
  }

  async function apply(before: FieldEdit, after: FieldEdit, step = 0, world?: MeshVertex) {
    const command = fieldCommand(after, world);
    if (!field || busy || fieldCommand(before) === command) return;
    const owner = controller;
    busy = true;
    const result = await editor.execCommand(command);
    if (owner?.signal.aborted) return;
    busy = false;
    if ("vertex" in after) {
      const updated = movedVertex(result, after.vertex);
      if (!updated) {
        message = "Vertex move rejected. Try a position closer to the model.";
        if (mesh && vertex) mesh = { ...mesh, vertices: mesh.vertices.with(vertex.id, { ...vertex }) };
        return;
      }
      record(before, vertexEdit(after.id, updated), step);
      if (mesh?.id === after.id) mesh = { ...mesh, vertices: mesh.vertices.with(updated.id, updated) };
      selection = field.models.find(m => m.id === after.id) ?? null;
      vertexId = after.vertex;
      return;
    }
    if (!result?.ok) {
      message = "Change rejected. Check the map bounds and height.";
      if (!("vertex" in before)) selection = { ...before };
      return;
    }
    record(before, after, step);
    vertexId = null;
    if ("id" in after) {
      field = { ...field, models: field.models.map(model => model.id === after.id ? after : model) };
    } else {
      const index = after.z * field.width + after.x;
      field = { ...field, cells: field.cells.with(index, after) };
    }
    selection = after;
  }

  function editVertex(point: MeshVertex, key: string, value: number) {
    if (!mesh || !Number.isFinite(value) || point[key as Axis] === value) return;
    const before = vertexEdit(mesh.id, point);
    void apply(before, before, 0, { ...point, [key]: value });
  }

  function resetVertex(point: MeshVertex) {
    if (!mesh) return;
    const before = vertexEdit(mesh.id, point);
    void apply(before, { ...before, local: point.original });
  }

  function edit(item: FieldItem | MeshVertex, key: string, value: number) {
    if (!Number.isFinite(value)) return;
    if ("local" in item) return void editVertex(item, key, value);
    if ("id" in item) {
      void apply(item, { ...item, [key]: value });
    } else {
      const y = Math.round(value * 8) / 8;
      const corners = item.corners.map(h => h + y - item.y) as typeof item.corners;
      void apply(item, { ...item, y, corners });
    }
  }

  async function camera(item: FieldItem | null) {
    const owner = controller;
    const result = await editor.execCommand(item ? `field_camera ${item.x} ${item.z}` : "field_camera reset");
    if (owner?.signal.aborted) return;
    if (!result?.ok) {
      message = "Camera move unavailable. Check the game version.";
      follow = false;
    }
  }

  $effect(() => {
    if (follow && selection) void camera(selection);
  });

  const meshId = $derived(vertexId !== null && selection && "id" in selection ? selection.id : null);
  $effect(() => {
    mesh = null;
    if (meshId === null) return;
    const operation = new AbortController();
    // The host updates projected positions when the camera or playback changes.
    void follow;
    void editing;
    void readGeometry(editor, meshId, operation.signal).then(result => {
      if (operation.signal.aborted) return;
      mesh = result;
      if (!result) {
        vertexId = null;
        message = "This model or game version does not expose editable geometry.";
      }
    });
    return () => operation.abort();
  });

  $effect(() => {
    if (!editing || !selection || (vertexId !== null ? !vertex : !handles)) {
      projection = null;
      return;
    }
    let active = true;
    const origin = vertex ? { ...vertex, id: mesh?.id } : selection;
    void follow;
    void projectField(editor, origin).then(result => { if (active) projection = result; });
    return () => { active = false; };
  });

  export function nudge(axis: Axis, delta: number) {
    if (!selection || busy || (!("id" in selection) && axis !== "y")) return;
    if (vertex) return void editVertex(vertex, axis, vertex[axis] + delta);
    if (vertexId !== null) return;
    edit(selection, axis, Math.round((selection[axis] + delta) * 8) / 8);
  }

  export async function selectVisible(x: number, y: number, width: number) {
    if (!field || busy) return;
    const owner = controller;
    const pick = await pickField(editor, x, y);
    if (owner?.signal.aborted || !field) return;
    if (mesh) {
      const hit = pick && "id" in pick && pick.id === mesh.id ? pick.vertex : undefined;
      let nearest = hit;
      let distance = 12;
      for (const point of mesh.vertices) {
        if (!point.screen) continue;
        const d = width * Math.hypot(point.screen[0] - x, (point.screen[1] - y) * 9 / 16);
        if (d < distance) {
          nearest = point.id;
          distance = d;
        }
      }
      if (nearest !== undefined && mesh.vertices[nearest]) vertexId = nearest;
      message = nearest === undefined ? "Choose a point on the mesh or select Done." : "";
      return;
    }
    if (vertexId !== null) return;
    const item = pick && ("id" in pick
      ? field.models.find(m => m.id === pick.id)
      : field.cells[pick.z * field.width + pick.x]);
    if (item) selection = item;
    message = item ? "" : "No model or tile here. Pick another point or use the map.";
  }

  function pointer(event: PointerEvent) {
    if (!map || !view || !field) return null;
    const bounds = map.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * view.width + view.x - 0.5;
    const z = (event.clientY - bounds.top) / bounds.height * view.height + view.z - 0.5;
    return { x, z, tolerance: Math.max(0.35, view.width * 6 / bounds.width) };
  }

  function pick(event: PointerEvent) {
    const point = pointer(event);
    if (!map || !point || !field || !event.isPrimary || event.button !== 0 || busy) return;
    const { x, z, tolerance } = point;
    const hit = field.models.filter(m => Math.hypot(m.x - x, m.z - z) < tolerance);
    const current = selection;
    const model = current && "id" in current && hit.includes(current) ? current : hit[0];
    if (model) {
      drag = { item: model, x: model.x, z: model.z };
      map.setPointerCapture(event.pointerId);
    } else selection = nearestCell(field, x, z);
  }

  function move(event: PointerEvent) {
    if (!drag || !field || !event.isPrimary) return;
    const point = pointer(event);
    if (!point) return;
    const snap = (n: number, size: number) => Math.max(0, Math.min(size - 1, Math.round(n * 8) / 8));
    drag = { item: drag.item, x: snap(point.x, field.width), z: snap(point.z, field.height) };
  }

  function drop(event: PointerEvent) {
    if (!drag || !event.isPrimary) return;
    const { item, x, z } = drag;
    drag = null;
    selection = item;
    void apply(item, { ...item, x, z });
  }

  function navigate(event: KeyboardEvent) {
    if (!field || !selection || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const x = Math.round(selection.x) + Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const z = Math.round(selection.z) + Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (x >= 0 && x < field.width) selection = field.cells[z * field.width + x] ?? selection;
  }

  $effect(() => {
    const ctx = map?.getContext("2d");
    if (!map || !ctx || !field || !view) return;
    const unit = view.unit;
    map.width = Math.round(view.width * unit);
    map.height = Math.round(view.height * unit);
    ctx.translate(-view.x * unit, -view.z * unit);
    for (const cell of field.cells) {
      if (!cell.grid || cell.x < view.x || cell.z < view.z || cell.x >= view.x + view.width || cell.z >= view.z + view.height) continue;
      const shade = Math.min(68, Math.max(12, 36 + cell.y * 3));
      ctx.fillStyle = `hsl(0 0% ${shade}%)`;
      ctx.fillRect(cell.x * unit, cell.z * unit, zoomed ? unit - 1 : Math.ceil(unit), zoomed ? unit - 1 : Math.ceil(unit));
    }
    function marker(item: { x: number; z: number }, radius: number, color: string) {
      ctx!.beginPath();
      ctx!.arc((item.x + 0.5) * unit, (item.z + 0.5) * unit, radius, 0, Math.PI * 2);
      ctx!.strokeStyle = color;
      ctx!.lineWidth = 3;
      ctx!.stroke();
    }
    for (const model of field.models) marker(model, 5, "#e5e5e5");
    marker(field.player, 8, "#94d5aa");
    const selected = drag ?? selection;
    if (selected) marker(selected, Math.max(10, unit / 2), "#ff997b");
  });
</script>

{#snippet followButton()}
  <Button size="sm" aria-pressed={follow} variant={follow ? "default" : "outline"}
    onclick={() => { follow = !follow; if (!follow) void camera(null); }}>
    {follow ? "Camera locked to selection" : "Follow selection"}
  </Button>
{/snippet}

{#snippet numberField(item: FieldItem | MeshVertex, key: string, label: string, value: number, min?: number, max?: number, step: number | "any" = "any")}
  <label class="grid min-w-0 gap-1">
    <span class="flex items-center gap-1">
      {#if key === "x" || key === "y" || key === "z"}
        <span aria-hidden="true" class="size-2 rounded-full" style:background={`var(--axis-${key})`}></span>
      {/if}
      {label}
    </span>
    <input type="number" {value} {min} {max} {step} required
      class="w-full rounded border bg-background px-2 py-1.5 tabular-nums"
      onchange={(e) => {
        if (e.currentTarget.checkValidity()) edit(item, key, e.currentTarget.valueAsNumber);
        else e.currentTarget.value = String(value);
      }} />
  </label>
{/snippet}

<fieldset disabled={busy} class="min-w-0 space-y-2 disabled:opacity-70 max-sm:[&_button]:min-h-11 max-sm:[&_input]:min-h-11">
  {#if message}<p role="status">{message}</p>{/if}
  {#if vertexId !== null && selection && "id" in selection}
    <div class="flex items-center justify-between">
      <h2 class="font-semibold">{selection.name} · mesh</h2>
      <Button size="sm" variant="outline" onclick={() => { vertexId = null; message = ""; }}>Done</Button>
    </div>
    {#if mesh && vertex}
      <p class="text-muted-foreground">{mesh.vertices.length} points · {mesh.triangles.length} triangles</p>
      <p>{editing ? "Pick a point on the model or use its number. Positions are in world tiles." : "Use the paused GPU view to pick points."}</p>
      {#if editing && (!vertex.screen || vertex.screen.some(n => n < 0 || n > 1))}
        <p role="status">This point is outside the camera view.</p>
      {/if}
      <div class="flex flex-wrap items-center gap-2">
        <label class="flex items-center gap-2">
          Vertex
          <input type="number" min="1" max={mesh.vertices.length} step="1" required value={vertex.id + 1}
            class="w-24 rounded border bg-background px-2 py-1.5 tabular-nums"
            onchange={(e) => {
              if (e.currentTarget.checkValidity()) vertexId = e.currentTarget.valueAsNumber - 1;
              else e.currentTarget.value = String(vertex.id + 1);
            }} />
        </label>
        {@render followButton()}
      </div>
      {#key vertex}
        <div class="grid grid-cols-3 gap-2">
          {@render numberField(vertex, "x", "X", vertex.x)}
          {@render numberField(vertex, "y", "Y · height", vertex.y)}
          {@render numberField(vertex, "z", "Z", vertex.z)}
        </div>
        <Button size="sm" variant="outline" disabled={vertex.local.every((n, i) => n === vertex.original[i])}
          onclick={() => resetVertex(vertex)}>Reset vertex</Button>
      {/key}
    {:else}
      <p role="status">Reading mesh…</p>
    {/if}
  {:else}
    <form class="flex flex-wrap items-center gap-2" onsubmit={(e) => { e.preventDefault(); if (area !== undefined) void load(area); }}>
      <input type="search" aria-label="Find a location" list="studio-locations" placeholder="Find area…" bind:value={search}
        class="min-w-24 flex-1 rounded border bg-background px-2 py-2" />
      <datalist id="studio-locations">
        {#each locations as location (location.id)}<option value={location.label}></option>{/each}
      </datalist>
      <Button size="sm" type="submit" variant="outline" disabled={area === undefined || field?.area === area}>Open</Button>
      {#if field}
        <Button size="sm" variant="ghost" onclick={() => void load(field?.area)}>Reset</Button>
      {/if}
    </form>
    {#if field}
      <div class="flex flex-wrap items-center justify-between gap-1">
        <div>
          <h2 class="font-semibold">{title}</h2>
          <p class="text-muted-foreground">{field.width} × {field.height} · {field.models.length} models</p>
        </div>
        <Button size="sm" variant="outline" aria-pressed={zoomed} onclick={() => zoomed = !zoomed}>
          {zoomed ? "Whole map" : "Zoom in"}
        </Button>
      </div>
      <button type="button" class="block w-full rounded border bg-neutral-950" onkeydown={navigate}
        aria-label="Field map. Select a tile or a model. Arrow keys move between tiles.">
        <canvas bind:this={map} class="mx-auto max-h-60 max-w-full cursor-crosshair touch-none"
          onpointerdown={pick} onpointermove={move} onpointerup={drop} onpointercancel={() => drag = null}></canvas>
      </button>
      {#if suggestedArea !== undefined && suggestedArea !== field.area}
        <Button size="sm" onclick={() => void load(suggestedArea)}>Open comparison area {suggestedArea}</Button>
      {/if}
      <p class="text-muted-foreground">Pick in the game view or drag a white ring on the map. Green marks the player.</p>
      {@render followButton()}
      {#if field.models.length}
        <select aria-label="Selected model" class="w-full rounded border bg-background p-1.5"
          value={selection && "id" in selection ? selection.id : ""}
          onchange={(e) => {
            if (!field) return;
            const id = e.currentTarget.value;
            selection = field.models.find(m => String(m.id) === id) ?? nearestCell(field, selection?.x ?? 0, selection?.z ?? 0);
          }}>
          <option value="">Terrain</option>
          {#each field.models as model (model.id)}
            <option value={model.id}>{model.name.startsWith("Panel ") ? `Model ${model.id + 1}` : model.name} · height {model.y}</option>
          {/each}
        </select>
      {/if}
      {#if handles && !projection}<p class="text-muted-foreground">Select a visible tile or model to show handles.</p>{/if}
      {#if selection}
        {#key selection}
          {#if "id" in selection}
            <div class="grid grid-cols-3 gap-2">
              {@render numberField(selection, "x", "X", selection.x, -0.5, field.width - 0.5, 0.125)}
              {@render numberField(selection, "y", "Y · height", selection.y, -128, 127, 0.125)}
              {@render numberField(selection, "z", "Z", selection.z, -0.5, field.height - 0.5, 0.125)}
              {@render numberField(selection, "yaw", "Turn (°)", selection.yaw, -360, 360, 1)}
              {@render numberField(selection, "scale", "Scale", selection.scale, 0.125, 8, 0.125)}
            </div>
            <details class="space-y-2 text-muted-foreground">
              <summary class="cursor-pointer">Model details</summary>
              {#if selection.modelIndex !== undefined}
                <p>Model {selection.modelIndex} · {selection.conditions ?? 0} conditions · {selection.scriptBytes ?? 0} script bytes</p>
              {/if}
              <Button size="sm" variant="outline" onclick={() => { message = ""; vertexId = 0; handles = true; }}>Edit mesh</Button>
            </details>
          {:else}
            <div class="grid grid-cols-2 items-end gap-2">
              <span>Tile {selection.x}, {selection.z}</span>
              {@render numberField(selection, "y", "Height", selection.y, -16, 15.875, 0.125)}
            </div>
          {/if}
        {/key}
      {/if}
    {/if}
  {/if}
  {#if field}
    <div class="flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" aria-keyshortcuts={editKeys("undo")} disabled={!cursor}
        onclick={() => { const c = changes[cursor - 1]; if (c) void apply(c.after, c.before, -1); }}>Undo</Button>
      <Button size="sm" variant="outline" aria-keyshortcuts={editKeys("redo")} disabled={cursor >= changes.length}
        onclick={() => { const c = changes[cursor]; if (c) void apply(c.before, c.after, 1); }}>Redo</Button>
      <input type="file" accept=".json" class="hidden" bind:this={patchInput} onchange={(e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (file) void importEdits(file);
      }} />
      <Button size="sm" variant="outline" onclick={() => patchInput?.click()}>Import edits</Button>
      {#if patch}
        <a onclick={() => draft = { ...draft, saved: cursor }} aria-keyshortcuts={editKeys("save")} download={`area-${field.area}.json`} class="p-2 underline"
          href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(patch, null, 2))}`}>Export edits ({cursor})</a>
      {/if}
    </div>
    {#if patch}
      <details class="space-y-2 rounded border p-2">
        <summary class="cursor-pointer font-medium">Create OpenBOF mod</summary>
        <form class="flex flex-wrap items-end gap-2" onsubmit={event => { event.preventDefault(); void downloadMod(); }}>
          <label class="grid min-w-32 flex-1 gap-1">
            Mod name
            <input type="text" required class="min-w-0 rounded border bg-background px-2 py-1.5" value={modTitle}
              oninput={event => { draft = { ...draft, modTitle: event.currentTarget.value }; exportStatus = ""; }} />
          </label>
          <Button size="sm" type="submit" disabled={!modTitle.trim()}>Download ZIP</Button>
          <label class="flex w-full items-center gap-2">
            <input type="checkbox" bind:checked={includeScript} autocomplete="off" disabled={!draft.script.trim()}
              onchange={() => exportStatus = ""} />
            Include current Luau script in this download
          </label>
        </form>
        <p class="text-muted-foreground">By default the ZIP contains only the manifest and field edits. An included script can run when the mod loads.</p>
        {#if exportStatus}<p role="status" class="break-all">{exportStatus}</p>{/if}
      </details>
    {/if}
    {#if cursor !== draft.saved}<p class="text-muted-foreground">Export to keep your edits before opening another area.</p>{/if}
  {/if}
</fieldset>
