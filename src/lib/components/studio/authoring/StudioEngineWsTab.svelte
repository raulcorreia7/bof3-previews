<script lang="ts">
  import CopyIcon from "@lucide/svelte/icons/copy";
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import Redo2Icon from "@lucide/svelte/icons/redo-2";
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
  import { EditorWorkspaceClient } from "$lib/studio/workspaces/editorClient.ts";
  import {
    ENGINE_EDITOR_ABI_VERSION,
    ENGINE_EDITOR_SYMBOLS,
    type EngineEntityRecord,
    type EngineLogEntry,
    type EngineStatusResponse,
    type LuauTemplateKind,
  } from "$lib/studio/workspaces/schema.ts";
  import type { StudioApiClient } from "$lib/studioInputs.ts";

  interface Props {
    client: StudioApiClient;
    serverBaseUrl: string;
    connected: boolean;
  }

  let { client, serverBaseUrl, connected }: Props = $props();

  const editor = $derived(new EditorWorkspaceClient({ baseUrl: serverBaseUrl }));

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let wsStatus = $state<"disconnected" | "connecting" | "live" | "fallback">("disconnected");
  let frameIndex = $state(0);
  let playMode = $state("stopped");
  let lastBytes = $state(0);
  let ws: WebSocket | null = null;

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
  let luauSource = $state("--!strict\nreturn 1 + 1\n");
  let luauStatus = $state("");
  let consoleCmd = $state("help");
  let consoleReply = $state("");
  let logs = $state<EngineLogEntry[]>([]);

  async function refreshEditorState() {
    if (!connected) return;
    const [st, ents, hist, drained] = await Promise.all([
      editor.getEngineStatus(),
      editor.listEntities(),
      editor.getHistory(),
      editor.drainLogs(),
    ]);
    if (st) {
      status = st;
      playMode = st.mode;
      timeScale = st.time_scale;
      frameIndex = st.metrics?.frame_index ?? frameIndex;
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

  async function selectEntity(id: number) {
    selectedEntityId = id;
    const detail = await editor.getEntity(id);
    if (detail) {
      entityJsonDraft = JSON.stringify(detail, null, 2);
      inspectorStatus = `Loaded entity #${id}`;
    }
  }

  async function saveEntityJson() {
    if (selectedEntityId === null) return;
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
    if (tpl) {
      luauSource = tpl.source;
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
    luauStatus = res?.ok ? `Executed: ${JSON.stringify(res.result ?? "ok")}` : "Script execution failed";
    if (res?.logs && res.logs.length > 0) {
      logs = [...res.logs, ...logs].slice(0, 40);
    }
    await refreshEditorState();
  }

  async function handleConsoleExec() {
    const cmd = consoleCmd.trim();
    if (!cmd) return;
    const res = await editor.execCommand(cmd);
    consoleReply = res?.reply ?? "Command failed";
    await refreshEditorState();
  }

  function sendCommand(op: string, extra: Record<string, unknown> = {}) {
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
    if (!connected || typeof WebSocket === "undefined") {
      wsStatus = "disconnected";
      return;
    }
    const url = client.buildEngineWsUrl(320, 180, 30);
    if (!url) return;

    wsStatus = "connecting";
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    ws = socket;

    socket.onopen = () => {
      wsStatus = "live";
    };
    socket.onmessage = (ev) => {
      if (!(ev.data instanceof ArrayBuffer)) return;
      const packet = decodeB3frPacket(ev.data);
      if (!packet || packet.format !== "rgba8" || !canvasEl) return;
      if (canvasEl.width !== packet.width || canvasEl.height !== packet.height) {
        canvasEl.width = packet.width;
        canvasEl.height = packet.height;
      }
      const ctx = canvasEl.getContext("2d");
      if (!ctx) return;
      const pixels = new Uint8ClampedArray(packet.payload.byteLength);
      pixels.set(packet.payload);
      ctx.putImageData(new ImageData(pixels, packet.width, packet.height), 0, 0);
      frameIndex = packet.frameIndex;
      playMode = packet.mode;
      lastBytes = ev.data.byteLength;
    };
    socket.onerror = () => {
      wsStatus = "fallback";
    };
    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (wsStatus === "live") wsStatus = "disconnected";
    };

    return () => {
      socket.close();
      if (ws === socket) ws = null;
    };
  });
</script>

<div class="mx-auto max-w-6xl space-y-3 text-xs">
  <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card/70 px-3 py-2">
    <div class="flex flex-wrap items-center gap-2">
      <Badge variant={wsStatus === "live" ? "default" : "outline"} class="font-mono text-[10px]">
        WS: {wsStatus}
      </Badge>
      <Badge variant="secondary" class="font-mono text-[10px]">
        ABI v{ENGINE_EDITOR_ABI_VERSION} ({ENGINE_EDITOR_SYMBOLS.length} symbols)
      </Badge>
      <span class="font-mono text-[11px] text-muted-foreground">
        mode={playMode} frame=#{frameIndex} entities={status?.metrics.entity_count ?? entities.length} reloads={status?.metrics.hot_reload_count ?? 0} pkt={lastBytes} B
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-1">
      <Button variant="outline" size="xs" title="Play PIE" onclick={() => sendCommand("mode", { action: "play" })}>
        <PlayIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Pause PIE" onclick={() => sendCommand("mode", { action: "pause" })}>
        <PauseIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Step 1 Frame" onclick={() => sendCommand("mode", { action: "step" })}>
        <SkipForwardIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Reset / Stop PIE" onclick={() => sendCommand("mode", { action: "stop" })}>
        <SquareIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Hot Reload" onclick={() => sendCommand("mode", { action: "hot_reload" })}>
        <RefreshCwIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" title="Replay 15 frames over WS" onclick={() => sendCommand("replay", { frames: 15 })}>
        <span>15f</span>
      </Button>
      <div class="mx-1 h-4 w-px bg-border"></div>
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
      <Button variant="outline" size="xs" disabled={undoCount === 0} onclick={() => void handleUndo()}>
        <Undo2Icon class="size-3" />
        <span>{undoCount}</span>
      </Button>
      <Button variant="outline" size="xs" disabled={redoCount === 0} onclick={() => void handleRedo()}>
        <Redo2Icon class="size-3" />
        <span>{redoCount}</span>
      </Button>
    </div>
  </div>

  <div class="flex aspect-video max-h-[340px] w-full items-center justify-center overflow-hidden rounded-lg border bg-black">
    {#if connected}
      <canvas
        bind:this={canvasEl}
        width="320"
        height="180"
        class="h-full w-full object-contain [image-rendering:pixelated]"
      ></canvas>
    {:else}
      <span class="text-muted-foreground">Connect a Rust Studio Server for live B3FR binary WebSocket frames and Engine Editor live-edit controls.</span>
    {/if}
  </div>

  {#if connected}
    <div class="grid gap-3 lg:grid-cols-2">
      <Card.Root>
        <Card.Header class="flex flex-row items-center justify-between p-3 pb-2">
          <div>
            <Card.Title class="text-xs font-semibold">Entities & Live Inspector ({entities.length})</Card.Title>
            <Card.Description class="text-[11px]">
              Inspect, spawn, duplicate, and patch live entities or components over C11 Engine Editor ABI v1.
            </Card.Description>
          </div>
          <div class="flex items-center gap-1">
            <Button variant="secondary" size="xs" class="gap-1" onclick={() => void handleSpawn()}>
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
                <Button variant="secondary" size="xs" onclick={() => void saveEntityJson()}>Save Entity</Button>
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

      <Card.Root>
        <Card.Header class="p-3 pb-2">
          <Card.Title class="text-xs font-semibold">Shader, Luau & DevConsole Live Reload</Card.Title>
          <Card.Description class="text-[11px]">
            Hot-reload assets/shaders, validate --!strict Luau AST, evaluate scripts, and run DevConsole commands.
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
                <Button variant="secondary" size="xs" onclick={() => void handleEvalLuau()}>Eval Live</Button>
              </div>
            </div>
            <textarea
              bind:value={luauSource}
              rows="5"
              class="w-full rounded border bg-background p-2 font-mono text-[10px]"
            ></textarea>
            {#if luauStatus}
              <p class="font-mono text-[10px] text-muted-foreground">{luauStatus}</p>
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
  {/if}
</div>
