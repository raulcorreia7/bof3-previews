<script lang="ts">
  import { editKeys } from "$lib/studio/shortcuts.ts";
  import { DEFAULT_REPLAY_FRAMES, EDITOR_PANELS, type EditorPanel } from "$lib/studio/types.ts";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import Redo2Icon from "@lucide/svelte/icons/redo-2";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import SkipForwardIcon from "@lucide/svelte/icons/skip-forward";
  import SquareIcon from "@lucide/svelte/icons/square";
  import TerminalIcon from "@lucide/svelte/icons/terminal";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import Undo2Icon from "@lucide/svelte/icons/undo-2";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { decodeB3frPacket } from "$lib/studio/b3fr.ts";
  import {
    EDITOR_BUTTONS,
    EditorWorkspaceClient,
    toggleEditorButton,
    type EditorButton, type StudioDraft, type FieldProjection, type Geometry,
    type EditorRenderer,
  } from "$lib/studio/workspaces/editorClient.ts";
  import {
    ENGINE_EDITOR_ABI_VERSION,
    ENGINE_EDITOR_SYMBOLS,
    type EngineEntityRecord,
    type EngineLogEntry,
    type EngineStatusResponse,
    type LuauTemplateKind,
  } from "$lib/studio/workspaces/schema.ts";
  import type { StudioApiClient, StudioCapabilities } from "$lib/studio/discovery.ts";

  import StudioSceneTools from "./StudioSceneTools.svelte";
  import StudioField from "./StudioField.svelte";

  interface Props {
    workspaces: import("svelte").Snippet;
    tracks: import("$lib/model.ts").PreviewTrack[];
    panel: EditorPanel;
    draft: StudioDraft;
    suggestedArea?: number;
    client: StudioApiClient;
    serverBaseUrl: string;
    capabilities: StudioCapabilities;
  }

  let { client, serverBaseUrl, capabilities, workspaces, tracks, draft = $bindable(), panel = $bindable(), suggestedArea }: Props = $props();

  const connected = $derived(capabilities.available);
  const native = $derived(capabilities.engineBackend === "dynamic_ffi");
  const readOnly = $derived(native && capabilities.binaryWs === false);
  const editor = $derived(new EditorWorkspaceClient({ baseUrl: serverBaseUrl }));

  let reference = $state("");
  let split = $state(50);

  let handles = $state(false);
  let projection = $state.raw<FieldProjection | null>(null);
  let mesh = $state.raw<Geometry | null>(null);
  let sceneEditor = $state<ReturnType<typeof StudioField>>();
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let wsStatus = $state<"disconnected" | "connecting" | "live" | "fallback">("disconnected");
  let frameIndex = $state(0);
  let playMode = $state("stopped");
  let lastBytes = $state(0);
  let ws: WebSocket | null = null;
  const directions = ["Up", "Left", "Right", "Down"] as const;
  const actions = ["Confirm", "Cancel", "Menu"] as const;
  const rendererModes = ["software", "gpu"] as const;
  const renderers = { software: "Grid", gpu: "GPU" } as const;
  let padOpen = $state(false);
  let held = $state(0);
  let padBusy = $state(false);
  let padOwner: EditorWorkspaceClient | null = null;
  let padRevision = 0;
  let padError = $state("");
  let renderer = $state<EditorRenderer | null>(null);
  const editing = $derived(panel === "Field" && renderer === "gpu" && playMode !== "playing" && !reference);
  const showHandles = $derived(handles && editing);
  let rendererBusy = $state(false);
  let rendererError = $state("");
  const busy = $derived(padBusy || rendererBusy);
  const heldLabel = $derived(Object.entries(EDITOR_BUTTONS)
    .filter(([, bit]) => held & bit).map(([name]) => name).join(" + ") || "Neutral");

  let status = $state<EngineStatusResponse | null>(null);
  let timeScale = $state(1.0);
  let undoCount = $state(0);
  let redoCount = $state(0);

  let entities = $state<EngineEntityRecord[]>([]);
  let selectedEntityId = $state<number | null>(null);
  let entityJsonDraft = $state("");
  let componentName = $state("Transform");
  let componentJsonDraft = $state('{"position":[0,0,0]}');
  let inspectorStatus = $state("");

  let assetReloadPath = $state("media/materials/render.toml");
  let luauKind = $state<LuauTemplateKind>("render_lighting");
  const luauSource = $derived(draft.script);
  function setScript(source: string, saved = false) {
    draft = { ...draft, script: source, savedScript: saved ? source : draft.savedScript };
  }
  function canReplaceScript() {
    return draft.script === draft.savedScript || window.confirm("Replace your unsaved script?");
  }
  let scriptInput = $state<HTMLInputElement>();
  let luauStatus = $state("");
  let consoleCmd = $state("help");
  let consoleReply = $state("");
  let logs = $state<EngineLogEntry[]>([]);

  async function setHeld(mask: number, owner = editor) {
    const revision = ++padRevision;
    padBusy = true;
    padOwner = mask ? owner : null;
    const result = await owner.execCommand(`editor.input ${mask}`);
    if (revision !== padRevision) return;
    const accepted = result?.ok && result.reply === "ok";
    const reset = !accepted && mask ? await owner.execCommand("editor.input 0") : null;
    if (revision !== padRevision) return;
    padBusy = false;
    if (owner !== editor) return;
    if (accepted) {
      held = mask;
      padError = "";
      return;
    }
    if (reset?.ok && reset.reply === "ok") {
      held = 0;
      padOwner = null;
      padError = "Input rejected. The pad is neutral.";
    } else {
      padOwner = owner;
      padError = "Input unconfirmed. Clear the pad or stop playback.";
    }
  }

  function releasePad() {
    if (padOwner) void setHeld(0, padOwner);
  }

  async function switchRenderer(mode: EditorRenderer) {
    const owner = editor;
    rendererBusy = true;
    const result = await owner.execCommand(`editor.renderer ${mode}`);
    if (owner !== editor) return;
    rendererBusy = false;
    if (result?.ok && result.reply === "ok") {
      renderer = mode;
      rendererError = "";
    } else {
      rendererError = `${renderers[mode]} preview unavailable. ${result?.reply || "Check the editor connection."}`;
    }
  }

  async function refreshEditorState() {
    if (!connected) return;
    const owner = editor;
    const [st, ents, hist, drained] = await Promise.all([
      editor.getEngineStatus(),
      editor.listEntities(),
      editor.getHistory(),
      editor.drainLogs(),
    ]);
    if (owner !== editor) return;
    if (st) {
      status = st;
      timeScale = st.time_scale;
      if (wsStatus !== "live") {
        playMode = st.mode;
        frameIndex = st.metrics?.frame_index ?? frameIndex;
      }
    }
    entities = ents;
    if (hist) {
      undoCount = hist.undo.length;
      redoCount = hist.redo.length;
    }
    if (drained.length > 0) {
      logs = [...drained, ...logs].slice(0, 40);
    }
  }

  let selection = 0;
  async function selectEntity(id: number) {
    const request = ++selection;
    selectedEntityId = id;
    const owner = editor;
    entityJsonDraft = "";
    inspectorStatus = "";
    const detail = await owner.getEntity(id);
    if (request !== selection || selectedEntityId !== id || editor !== owner) return;
    if (detail) {
      entityJsonDraft = JSON.stringify(detail, null, 2);
      inspectorStatus = `Loaded entity #${id}`;
    }
  }

  async function saveEntityJson() {
    if (selectedEntityId === null || !entityJsonDraft) return;
    const res = await editor.setEntity(selectedEntityId, entityJsonDraft);
    inspectorStatus = res ? `Saved entity #${selectedEntityId}` : "Entity update failed";
    await refreshEditorState();
  }

  async function patchComponent() {
    if (selectedEntityId === null || !componentName.trim()) return;
    const res = await editor.setComponent(selectedEntityId, componentName.trim(), componentJsonDraft);
    inspectorStatus = res
      ? `Patched ${componentName.trim()} on #${selectedEntityId}`
      : "Component patch failed";
    await selectEntity(selectedEntityId);
  }

  async function handleSpawn() {
    const res = await editor.spawnEntity({ name: `Entity_${entities.length + 1}`, kind: "actor" });
    if (res?.id !== undefined) {
      await refreshEditorState();
      await selectEntity(res.id);
    }
  }

  async function handleDuplicate(id: number) {
    const res = await editor.duplicateEntity(id);
    if (res?.id !== undefined) {
      await refreshEditorState();
      await selectEntity(res.id);
    }
  }

  async function handleDestroy(id: number) {
    await editor.destroyEntity(id);
    if (selectedEntityId === id) {
      selectedEntityId = null;
      entityJsonDraft = "";
    }
    await refreshEditorState();
  }

  async function handleUndo() {
    await editor.undo();
    await refreshEditorState();
  }

  async function handleRedo() {
    await editor.redo();
    await refreshEditorState();
  }

  async function handleTimeScale(scale: number) {
    timeScale = scale;
    await editor.setTimeScale(scale);
    await refreshEditorState();
  }

  async function handleReloadAsset() {
    const path = assetReloadPath.trim();
    if (!path) return;
    const res = await editor.reloadAsset(path);
    luauStatus = res ? `Reloaded ${path}` : `Reload failed for ${path}`;
    await refreshEditorState();
  }

  async function loadLuauTemplate() {
    const tpl = await editor.getLuauTemplate(luauKind, "studio.live");
    if (tpl && canReplaceScript()) {
      setScript(tpl.source);
      luauStatus = `Loaded ${tpl.filename}`;
    }
  }

  async function handleValidateLuau() {
    const res = await editor.validateLuau(luauSource);
    if (!res) {
      luauStatus = "Validation request failed";
      return;
    }
    luauStatus = res.valid
      ? res.warnings && res.warnings.length > 0
        ? `Valid (${res.warnings.join("; ")})`
        : "Valid --!strict Luau AST"
      : `Syntax error: ${res.error ?? "invalid Luau"}`;
  }

  async function handleEvalLuau() {
    const res = await editor.execScript(luauSource);
    luauStatus = res?.ok ? "Script ran in the live preview." : res?.error ?? "Script execution failed";
    if (res?.logs && res.logs.length > 0) {
      logs = [...res.logs, ...logs].slice(0, 40);
    }
    await refreshEditorState();
  }

  async function handleConsoleExec() {
    const cmd = consoleCmd.trim();
    if (!cmd) return;
    if (padOwner && /^editor\.input\b/.test(cmd)) {
      consoleReply = "Clear held input before sending a manual mask.";
      return;
    }
    const res = await editor.execCommand(cmd);
    consoleReply = res?.reply ?? "Command failed";
    if (res?.ok && /^editor\.renderer\b/.test(cmd)) {
      const current = res.reply === "ok" ? cmd.split(/\s+/)[1] : res.reply;
      if (current === "software" || current === "gpu") {
        renderer = current;
        rendererError = "";
      }
    }
    await refreshEditorState();
  }

  function sendCommand(op: string, extra: Record<string, unknown> = {}) {
    if (readOnly) return;
    if (extra.action === "stop") releasePad();
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ op, ...extra }));
      if (op === "mode") void refreshEditorState();
      return;
    }
    if (op === "mode" && typeof extra.action === "string") {
      void editor
        .setEngineMode(extra.action as "play" | "pause" | "stop" | "step" | "hot_reload")
        .then(() => refreshEditorState());
    }
  }

  $effect(() => {
    void connected;
    void editor;
    if (connected) void refreshEditorState();
  });

  $effect(() => {
    if (!connected || readOnly || typeof WebSocket === "undefined") {
      wsStatus = "disconnected";
      return;
    }
    const url = client.buildEngineWsUrl(native ? 640 : 320, native ? 360 : 180, 30);
    if (native) void switchRenderer("gpu");
    if (!url) return;

    wsStatus = "connecting";
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      wsStatus = "live";
    };
    socket.onmessage = (ev) => {
      if (ws !== socket || !(ev.data instanceof ArrayBuffer)) return;
      const packet = decodeB3frPacket(ev.data);
      if (!packet || packet.format !== "rgba8" || !canvasEl) return;
      if (canvasEl.width !== packet.width || canvasEl.height !== packet.height) {
        canvasEl.width = packet.width;
        canvasEl.height = packet.height;
      }
      const ctx = canvasEl.getContext("2d");
      if (!ctx) return;
      ctx.putImageData(new ImageData(packet.payload, packet.width, packet.height), 0, 0);
      frameIndex = packet.frameIndex;
      playMode = packet.mode;
      lastBytes = ev.data.byteLength;
    };
    socket.onerror = () => {
      if (ws !== socket) return;
      releasePad();
      wsStatus = "fallback";
    };
    socket.onclose = () => {
      if (ws !== socket) return;
      releasePad();
      ws = null;
      if (wsStatus === "live") wsStatus = "disconnected";
    };

    return () => {
      releasePad();
      held = 0;
      reference = "";
      renderer = null;
      rendererBusy = false;
      rendererError = "";
      padError = "";
      socket.close();
      if (ws === socket) ws = null;
    };
  });
</script>

<svelte:window onblur={releasePad} onpagehide={releasePad} />
<svelte:document onvisibilitychange={() => { if (document.hidden) releasePad(); }} />

{#snippet lifecycle()}
      <Button variant="outline" size="xs" title="Stop" onclick={() => sendCommand("mode", { action: "stop" })}>
        <SquareIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Hot Reload" onclick={() => sendCommand("mode", { action: "hot_reload" })}>
        <RefreshCwIcon class="size-3" />
      </Button>
{/snippet}

{#snippet padButton(name: EditorButton)}
  <Button
    size="sm"
    variant={held & EDITOR_BUTTONS[name] ? "default" : "outline"}
    class="min-h-11 min-w-11 sm:min-h-8"
    aria-pressed={Boolean(held & EDITOR_BUTTONS[name])}
    disabled={busy || wsStatus !== "live"}
    onclick={() => void setHeld(toggleEditorButton(held, name))}
  >
    {name}
  </Button>
{/snippet}

<div class="mx-auto max-w-[1500px] space-y-1.5 text-xs sm:space-y-3">
  <div class="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
    <div class="flex flex-wrap items-center gap-2">
      {@render workspaces()}
      <Badge class={wsStatus === "live" ? "max-sm:sr-only" : ""} variant={wsStatus === "live" ? "default" : "outline"}>
        {readOnly ? "Read-only" : wsStatus === "live" ? "Live preview" : wsStatus}
      </Badge>
      {#if playMode === "playing"}<span class="max-sm:sr-only">Playing</span>{/if}
      {#if playMode === "paused"}<span class="max-sm:sr-only">Paused · Frame {frameIndex}</span>{/if}
      {#if draft.saved !== draft.cursor}<span class="max-sm:sr-only">Unexported edits</span>{/if}
      {#if draft.savedScript !== draft.script}<span class="max-sm:sr-only">Unsaved script</span>{/if}
    </div>

    <fieldset disabled={readOnly || busy} aria-label="Playback" class="flex min-w-0 flex-wrap items-center gap-0.5 disabled:opacity-50 sm:gap-1 max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11">
      {#if playMode === "playing"}
        <Button variant="outline" size="xs" title="Pause" onclick={() => sendCommand("mode", { action: "pause" })}>
          <PauseIcon class="size-3" />
        </Button>
      {:else}
        <Button variant="outline" size="xs" title="Play" onclick={() => sendCommand("mode", { action: "play" })}>
          <PlayIcon class="size-3" />
        </Button>
      {/if}
      <Button variant="outline" size="xs" title="Step 1 Frame" onclick={() => sendCommand("mode", { action: "step" })}>
        <SkipForwardIcon class="size-3" />
      </Button>
      <div class={["flex gap-1", native && "max-sm:hidden"]}>{@render lifecycle()}</div>
      <Button variant="outline" size="xs" title={`Replay ${DEFAULT_REPLAY_FRAMES} frames over WS`} onclick={() => sendCommand("replay", { frames: DEFAULT_REPLAY_FRAMES })}>
        <span>{DEFAULT_REPLAY_FRAMES}f</span>
      </Button>
      {#if !native || status?.capabilities.runtime_control.set_time_scale}
      {#each [0.5, 1, 2] as scale (scale)}
        <Button
          variant={Math.abs(timeScale - scale) < 0.01 ? "secondary" : "ghost"}
          size="xs"
          onclick={() => void handleTimeScale(scale)}
        >
          {scale}x
        </Button>
      {/each}
      <div class="mx-1 h-4 w-px bg-border"></div>
      <Button variant="outline" size="xs" aria-keyshortcuts={editKeys("undo")} disabled={undoCount === 0} onclick={() => void handleUndo()}>
        <Undo2Icon class="size-3" />
        <span>{undoCount}</span>
      </Button>
      <Button variant="outline" size="xs" aria-keyshortcuts={editKeys("redo")} disabled={redoCount === 0} onclick={() => void handleRedo()}>
        <Redo2Icon class="size-3" />
        <span>{redoCount}</span>
      </Button>
      {/if}
    </fieldset>
  </div>

  <div class={["grid min-w-0 items-start gap-3", { editing: native && !readOnly }]}>
    <div class="min-w-0 space-y-2 lg:sticky lg:top-0">
  <div class="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border bg-black">
    {#if readOnly}
      <img src={client.buildEngineFrameUrl()} alt="Read-only engine frame" class="h-full w-full object-contain [image-rendering:pixelated]" />
    {:else if connected}
      <canvas
        bind:this={canvasEl}
        width="320"
        height="180"
        class="h-full w-full object-contain [image-rendering:pixelated]"
      ></canvas>
      {#if native && renderer === "gpu" && sceneEditor}
        <button type="button" class="absolute inset-0 w-full cursor-crosshair"
          aria-label="Select a model or tile in the live view"
          onclick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = event.detail ? (event.clientX - rect.left) / rect.width : 0.5;
            const y = event.detail ? (event.clientY - rect.top) / rect.height : 0.5;
            panel = "Field";
            void sceneEditor?.selectVisible(x, y, rect.width);
          }}></button>
      {/if}
      {#if editing && (mesh || projection)}
        <StudioSceneTools {mesh} {projection} {handles} nudge={(axis, delta) => sceneEditor?.nudge(axis, delta)} />
      {/if}
      {#if rendererBusy}
        <div class="absolute inset-0 grid place-items-center bg-background">Loading game view…</div>
      {/if}
      {#if reference}
        <img src={reference} alt="Before editing"
          class="absolute inset-0 size-full object-contain [image-rendering:pixelated]"
          style:clip-path={`inset(0 ${100 - split}% 0 0)`} />
        <span class="absolute inset-y-0 w-px bg-white" style:left={`${split}%`}></span>
      {/if}
    {:else}
      <span class="text-muted-foreground">Connect a Rust Studio Server for live B3FR binary WebSocket frames and Engine Editor live-edit controls.</span>
    {/if}
  </div>

  {#if connected && !readOnly}
    <div class="flex flex-wrap items-center gap-2 max-sm:[&_button]:min-h-11">
      <Button size="sm" variant="outline" disabled={!canvasEl || wsStatus !== "live"}
        onclick={() => { reference = canvasEl?.toDataURL() ?? ""; split = 50; }}>
        {reference ? "Replace reference" : "Pin before"}
      </Button>
      {#if native && !reference}
        <Button size="sm" class="max-sm:capitalize" aria-label={handles ? "Hide handles" : "Show handles"} variant={handles ? "secondary" : "outline"} aria-pressed={handles}
          disabled={renderer !== "gpu" || playMode === "playing"} onclick={() => { panel = "Field"; handles = !handles; }}>
          <span class="max-sm:sr-only">{handles ? "Hide" : "Show"} </span>handles
        </Button>
      {/if}
      {#if native}
        <Button size="sm" variant="outline" aria-expanded={padOpen} class="max-sm:min-h-11"
          onclick={() => { padOpen = !padOpen; if (!padOpen) releasePad(); }}>
          Pad {padOpen ? "−" : "+"}
        </Button>
        {#if padOpen || held}
        <output class="font-medium">{padBusy ? "Sending…" : heldLabel}</output>
        <Button variant="ghost" size="sm" class="max-sm:min-h-11" disabled={!held && !padError && !padBusy} onclick={() => void setHeld(0)}>Clear</Button>
        {/if}
        <details class="ml-auto">
          <summary class="flex min-h-8 min-w-11 cursor-pointer items-center justify-center gap-1 rounded border px-2 max-sm:min-h-11">
            <SettingsIcon class="size-4" /><span class="max-sm:sr-only">Preview settings</span>
          </summary>
      <fieldset aria-label="Renderer" disabled={busy || wsStatus !== "live"} class="flex flex-wrap items-center gap-1 disabled:opacity-50 max-sm:order-last">
        <div class="flex gap-1 sm:hidden">{@render lifecycle()}</div>
        <span>View</span>
        {#each rendererModes as mode}
          <Button size="sm" class="max-sm:min-h-11" variant={renderer === mode ? "default" : "outline"}
            aria-pressed={renderer === mode} onclick={() => void switchRenderer(mode)}>
            {renderers[mode]}
          </Button>
        {/each}
      </fieldset>
        </details>
      {/if}
      {#if reference}
        <label class="flex min-w-32 flex-1 items-center gap-1">
          Before
          <input type="range" min="0" max="100" bind:value={split} aria-label="Before and live comparison"
            class="min-w-0 flex-1 accent-neutral-500" />
          Live
        </label>
        <Button size="sm" variant="ghost" onclick={() => reference = ""}>Clear reference</Button>
      {/if}
    </div>
  {/if}
  {#if native && !readOnly}
    <div class="space-y-2">
      {#if showHandles && projection && !mesh}
        <div role="group" class="flex flex-wrap gap-x-3 text-muted-foreground" aria-label="Outline key">
          {#if projection.bounds}<span class="border-l-4 pl-1">Selection</span>{/if}
          {#if projection.actors?.some(actor => actor.party)}<span class="border-l-4 border-dashed pl-1">Party</span>{/if}
          {#if projection.actors?.some(actor => !actor.party)}<span class="border-l-4 border-dotted pl-1">Other sprites</span>{/if}
        </div>
      {/if}
      {#if padOpen}
        <div class="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 sm:col-span-2 sm:grid-cols-[auto_auto_1fr]">
          <fieldset aria-label="Direction" class="grid grid-cols-3 gap-1 [&>button:first-child]:col-start-2 [&>button:nth-child(2)]:col-start-1 [&>button:nth-child(3)]:col-start-3 [&>button:last-child]:col-start-2">
            {#each directions as name}{@render padButton(name)}{/each}
          </fieldset>
          <fieldset aria-label="Actions" class="flex flex-col gap-1 sm:flex-row">
            {#each actions as name}{@render padButton(name)}{/each}
          </fieldset>
          <p class="col-span-2 text-muted-foreground sm:col-span-1">Select buttons to hold during Play, Step or Replay. Clear releases them.</p>
        </div>
      {/if}
      {#if padError}<p role="alert" class="sm:col-span-2">{padError}</p>{/if}
      {#if rendererError}<p role="alert" class="sm:col-span-2">{rendererError}</p>{/if}
    </div>
  {/if}

    </div>
    {#if connected && !readOnly}
      <div class="min-w-0 space-y-2">
        {#if native}
          <div class="flex flex-wrap gap-1">
            {#each EDITOR_PANELS as name}
              <Button size="sm" class="max-sm:min-h-11" variant={panel === name ? "secondary" : "ghost"}
                aria-pressed={panel === name} onclick={() => panel = name}>{name}</Button>
            {/each}
          </div>
          <div hidden={panel !== "Field"}>
            {#key editor}
              <StudioField bind:this={sceneEditor} {tracks} bind:handles {editing} bind:mesh bind:projection bind:draft {serverBaseUrl} {editor} {suggestedArea} onPreview={() => void refreshEditorState()} />
            {/key}
          </div>
        {/if}
        <div hidden={native && panel !== "Scripts"}>
      <Card.Root>
        <Card.Header class="p-3 pb-2">
          <Card.Title class="text-xs font-semibold">Live scripts</Card.Title>
          <Card.Description class="text-[11px]">
            Validate Luau before running it in the current game.
          </Card.Description>
        </Card.Header>
        <Card.Content class="space-y-2.5 p-3 pt-0">
          <div class="flex gap-1.5">
            <Input bind:value={assetReloadPath} placeholder="Asset or shader path" class="h-7 flex-1 font-mono text-[11px]" />
            <Button variant="secondary" size="xs" onclick={() => void handleReloadAsset()}>Reload Asset</Button>
          </div>

          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-1">
              <div class="flex items-center gap-1">
                <select
                  bind:value={luauKind}
                  class="h-7 rounded border bg-background px-2 font-mono text-[11px]"
                >
                  <option value="render_lighting">render_lighting</option>
                  <option value="hook_override">hook_override</option>
                  <option value="enemy_scaling">enemy_scaling</option>
                  <option value="dev_station">dev_station</option>
                </select>
                <Button variant="outline" size="xs" onclick={() => void loadLuauTemplate()}>Template</Button>
              </div>
              <div class="flex items-center gap-1">
                <Button variant="outline" size="xs" onclick={() => void handleValidateLuau()}>Validate</Button>
                <Button variant="secondary" size="xs" onclick={() => void handleEvalLuau()}>Run live</Button>
              </div>
            </div>
            <textarea
              aria-label="Luau script" spellcheck="false"
              value={luauSource}
              oninput={(e) => { setScript(e.currentTarget.value); luauStatus = ""; }}
              rows="10"
              class="w-full rounded border bg-background p-2 font-mono text-xs"
            ></textarea>
            <input bind:this={scriptInput} type="file" accept=".luau,.lua" class="hidden" onchange={async (e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file && canReplaceScript()) {
                setScript(await file.text(), true);
                luauStatus = "Script loaded. Review it before running.";
              }
            }} />
            <Button variant="outline" size="sm" onclick={() => scriptInput?.click()}>Open script</Button>
            <a aria-keyshortcuts={editKeys("save")} download="scene.luau" onclick={() => setScript(luauSource, true)} class="inline-block py-1 underline" href={`data:text/plain;charset=utf-8,${encodeURIComponent(luauSource)}`}>Save script</a>
            {#if luauStatus}
              <p role="status" class="break-words text-muted-foreground">{luauStatus}</p>
            {/if}
          </div>

          <div class="space-y-1.5 border-t pt-2">
            <div class="flex gap-1.5">
              <Input bind:value={consoleCmd} placeholder="DevConsole command (e.g. help, reload)" class="h-7 flex-1 font-mono text-[11px]" />
              <Button variant="outline" size="xs" class="gap-1" onclick={() => void handleConsoleExec()}>
                <TerminalIcon class="size-3" />
                <span>Run</span>
              </Button>
            </div>
            {#if consoleReply}
              <pre class="max-h-20 overflow-auto rounded bg-muted/60 p-1.5 font-mono text-[10px]">{consoleReply}</pre>
            {/if}
            {#if logs.length > 0}
              <div class="max-h-24 overflow-auto rounded border bg-muted/30 p-1.5 font-mono text-[10px]">
                {#each logs.slice(0, 12) as entry, idx (idx)}
                  <div class="truncate">[{entry.level}] {entry.message}</div>
                {/each}
              </div>
            {/if}
          </div>
        </Card.Content>
      </Card.Root>
        </div>
        <div hidden={native && panel !== "Inspect"}>
          <p class="mb-2 font-mono text-[11px] text-muted-foreground">
            ABI v{ENGINE_EDITOR_ABI_VERSION} · {ENGINE_EDITOR_SYMBOLS.length} symbols · {lastBytes} bytes per frame
          </p>
      <Card.Root>
        <Card.Header class="flex flex-row items-center justify-between p-3 pb-2">
          <div>
            <Card.Title class="text-xs font-semibold">Entities & Live Inspector ({entities.length})</Card.Title>
            <Card.Description class="text-[11px]">
              Inspect, spawn, duplicate, and patch live entities or components over C11 Engine Editor ABI v1.
            </Card.Description>
          </div>
          <div class="flex items-center gap-1">
            <Button variant="secondary" size="xs" disabled={!status?.capabilities.runtime_control.spawn_entity} class="gap-1" onclick={() => void handleSpawn()}>
              <PlusIcon class="size-3" />
              <span>Spawn</span>
            </Button>
            <Button variant="ghost" size="xs" onclick={() => void refreshEditorState()}>
              <RefreshCwIcon class="size-3" />
            </Button>
          </div>
        </Card.Header>
        <Card.Content class="space-y-2 p-3 pt-0">
          <div class="max-h-36 divide-y overflow-y-auto rounded border">
            {#if entities.length === 0}
              <p class="p-2 text-muted-foreground">No entities reported by active host.</p>
            {:else}
              {#each entities as ent (ent.id)}
                <div
                  class={`flex items-center justify-between px-2 py-1 ${selectedEntityId === ent.id ? "bg-accent/70" : ""}`}
                >
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono text-[11px]"
                    onclick={() => void selectEntity(ent.id)}
                  >
                    <Badge variant="outline" class="text-[10px]">#{ent.id}</Badge>
                    <span class="truncate">{ent.name ?? ent.kind ?? "Entity"}</span>
                  </button>
                  <div class="flex items-center gap-1">
                    <Button variant="ghost" size="xs" title="Duplicate" onclick={() => void handleDuplicate(ent.id)}>
                      <CopyIcon class="size-3" />
                    </Button>
                    <Button variant="ghost" size="xs" title="Destroy" onclick={() => void handleDestroy(ent.id)}>
                      <Trash2Icon class="size-3" />
                    </Button>
                  </div>
                </div>
              {/each}
            {/if}
          </div>

          {#if selectedEntityId !== null}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-mono text-[11px] font-medium">Entity #{selectedEntityId} JSON</span>
                <Button variant="secondary" size="xs" disabled={!entityJsonDraft} aria-keyshortcuts={editKeys("save")} onclick={() => void saveEntityJson()}>Save Entity</Button>
              </div>
              <textarea
                bind:value={entityJsonDraft}
                rows="5"
                class="w-full rounded border bg-background p-2 font-mono text-[10px]"
              ></textarea>
              <div class="flex gap-1.5">
                <Input bind:value={componentName} placeholder="Component" class="h-7 w-28 font-mono text-[11px]" />
                <Input bind:value={componentJsonDraft} placeholder="Component JSON" class="h-7 flex-1 font-mono text-[11px]" />
                <Button variant="outline" size="xs" onclick={() => void patchComponent()}>Patch</Button>
              </div>
            </div>
          {/if}
          {#if inspectorStatus}
            <p class="font-mono text-[10px] text-muted-foreground">{inspectorStatus}</p>
          {/if}
        </Card.Content>
      </Card.Root>

        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .editing {
    --axis-x: #ff7777;
    --axis-y: #73df98;
    --axis-z: #79b4ff;
  }
  @media (min-width: 960px) {
    .editing {
      grid-template-columns: minmax(0, 1fr) clamp(17rem, 34%, 23rem);
    }
  }
</style>
