<script lang="ts">
  import AlertCircleIcon from "@lucide/svelte/icons/alert-circle";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import DiscIcon from "@lucide/svelte/icons/disc";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import PlayIcon from "@lucide/svelte/icons/play";
  import SquareIcon from "@lucide/svelte/icons/square";
  import { DEFAULT_MOD_CATALOG_URL, loadLocalModState, MOD_STATE_CHANGED, previewPacks } from "$lib/studio/modCatalog.ts";
  import { untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { toast } from "svelte-sonner";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import {
    clearAllPersistedDiscCaches,
    extractDroppedItems,
    pickAndPersistDataFolder,
    pickAndPersistDiscFiles,
    saveDirectoryHandle,
    saveFileHandles,
    saveOpfsDiscCache,
    selectCacheableFolderFiles,
    toOpfsCacheMeta,
  } from "$lib/studio/folderStore.ts";
  import {
    canDispatchRuntimeScene,
    canMountRuntimeInputs,
    isAllowedRuntimeOrigin,
    postLaunchSceneIfReady,
    postMountInputsIfReady,
    reduceLiveRuntimeMessage,
    resolveLiveRuntimeUrl,
    trustedRuntimeOrigin,
    isTrustedStudioOrigin,
    describePreviewReply,
    parsePreviewScript,
    PREVIEW_EXAMPLES,
    resolveStudioEmbedUrl,
  } from "$lib/studio/protocol.ts";
  import {
    applyLocalFolderScan,
    attachDiscFiles,
    ByteRangeStreamHost,
    formatBytesCompact,
    formatStreamTelemetry,
    scanLocalFolderFiles,
  } from "$lib/studio/streamHost.ts";
  import {
    type Bof3InboundRuntimeMessage,
    type Bof3LiveMessage,
    type Bof3PreviewStep,
    type Bof3PreviewMessage,
    type Bof3PreviewReply,
    DEFAULT_REPLAY_FRAMES,
    type Bof3ReadRangeRequest,
    type Bof3StageScenePayload,
    INITIAL_LIVE_RUNTIME_STATE,
    type LiveRuntimeProtocolState,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studio/types.ts";

  interface Props {
    inputs: StudioInputsState;
    poster?: string;
    stageScene: Bof3StageScenePayload;
    onTelemetry: (t: StreamTelemetry) => void;
    onChangeInputs?: (next: StudioInputsState) => void;
    onOpenInputs: () => void;
    onExitLive: () => void;
  }

  let { inputs, poster, stageScene, onTelemetry, onChangeInputs, onOpenInputs, onExitLive }: Props = $props();

  let iframeEl = $state<HTMLIFrameElement | null>(null);
  let dragOver = $state(false);
  let runtimeState = $state<LiveRuntimeProtocolState>({ ...INITIAL_LIVE_RUNTIME_STATE });
  let localTelemetry = $state<StreamTelemetry>({
    streamedBytes: 0,
    totalDiscBytes: 0,
    rangeRequests: 0,
    cacheHits: 0,
    cacheHitPct: 0,
  });

  const runtimeUrl = $derived(resolveLiveRuntimeUrl(inputs));
  // Enhanced needs a disc for direct playback. OpenBOF3 can preview a scene without one.
  const needsDisc = $derived.by(() => {
    const server = inputs.studioServer;
    if (server.kind !== "connected" || inputs.disc.kind !== "none" ||
        server.hasDisc || server.discUrl || server.hasSlices) return false;
    const engine = server.engines?.find(e => e.url === runtimeUrl ||
      (e.latest && runtimeUrl?.endsWith("/engines/latest/")));
    return engine?.id === "bof3-enhanced";
  });
  const iframeSrc = $derived(needsDisc ? undefined : resolveStudioEmbedUrl(runtimeUrl));
  const targetOrigin = $derived(trustedRuntimeOrigin(inputs));
  const replayFrames = $derived(stageScene.vblank ?? DEFAULT_REPLAY_FRAMES);
  const player = $derived(runtimeState.player);
  let replaySeq = 0;
  let controlSeq = 0;
  let pendingPreview = $state.raw<Bof3PreviewMessage | null>(null);
  let previewStatus = $state("");
  let pendingControl = $state("");
  let expectedMount: "standard" | "image" | "live" | "blocked" = "standard";
  let scriptOpen = $state(false);
  let scriptPreset = $state("scene");
  let scriptAspect = $state("scene");
  const examples = Object.entries(PREVIEW_EXAMPLES).map(([name, steps]) => ({ name, text: JSON.stringify(steps, null, 2) }));
  let scriptText = $state(JSON.stringify(PREVIEW_EXAMPLES.Field, null, 2));
  const selectedExample = $derived(examples.find(example => example.text === scriptText)?.name ?? "");
  const script = $derived(parsePreviewScript(scriptText));

  function clearPreview() {
    pendingPreview = null;
    previewStatus = "";
  }

  $effect(() => {
    if (!pendingPreview) return;
    const timeout = setTimeout(() => {
      pendingPreview = null;
      previewStatus = "Preview timed out. Reload the runtime to try again.";
    }, 60_000);
    return () => clearTimeout(timeout);
  });

  function controlPlayer(action: Bof3LiveMessage["action"]) {
    if (!runtimeState.liveMounted || pendingControl) return;
    pendingControl = `control-${++controlSeq}`;
    postToRuntime({ type: "bof3:live", action, requestId: pendingControl });
  }

  $effect(() => {
    if (!pendingControl) return;
    const timeout = setTimeout(() => {
      pendingControl = "";
      toast.error("Player did not respond.");
    }, 30_000);
    return () => clearTimeout(timeout);
  });

  const selection = new SvelteMap<string, boolean>();
  let available = $state.raw<Awaited<ReturnType<typeof previewPacks>>>({ packs: [], movie: undefined, errors: [] });
  let refresh = $state(0);
  let loading = $state(true);
  $effect(() => {
    function reload() {
      selection.clear();
      refresh++;
    }
    window.addEventListener(MOD_STATE_CHANGED, reload);
    return () => window.removeEventListener(MOD_STATE_CHANGED, reload);
  });
  const studio = $derived(inputs.studioServer.kind === "connected" &&
    URL.canParse(inputs.studioServer.url || "/", location.href) &&
    new URL(inputs.studioServer.url || "/", location.href).origin === location.origin &&
    targetOrigin === location.origin && !location.hostname.endsWith(".github.io"));

  $effect(() => {
    void refresh;
    const catalog = new URL(DEFAULT_MOD_CATALOG_URL, document.baseURI);
    let current = true;
    loading = true;
    void previewPacks(catalog.href, inputs.mods, studio, loadLocalModState()).then(result => {
      if (!current) return;
      available = result;
      loading = false;
    });
    return () => { current = false; };
  });

  const active = $derived(available.packs.filter(pack => selection.get(pack.id) ?? pack.enabled));
  const mountedInputs = $derived({ ...inputs, mods: active.map(pack => pack.file) });
  const scene = $derived.by(() => {
    if (scriptPreset === "scene") return stageScene;
    const videoSettings = { ...stageScene.videoSettings };
    delete videoSettings.scene_preset;
    return { ...stageScene, preset: scriptPreset, videoSettings };
  });

  // Single persistent ByteRangeStreamHost preserves the 32 MiB LRU cache across inputs updates.
  const streamHost = new ByteRangeStreamHost(untrack(() => mountedInputs));
  let readChannel: MessageChannel | null = null;
  let mountSeq = 0;
  let lastLaunchKey = "";
  let lastMountedInputsKey = "";

  const inputsMountKey = $derived.by(() => {
    const discKey =
      inputs.disc.kind === "local"
        ? `local:${inputs.disc.primaryName}:${inputs.disc.totalBytes}:${inputs.disc.opfsCache?.entryPath ?? ""}`
        : inputs.disc.kind === "url"
          ? `url:${inputs.disc.url}:${inputs.disc.totalBytes}`
          : "none";
    const modsKey = mountedInputs.mods.map((m) => m.id).join(",");
    const savesKey = inputs.saves.map((s) => `${s.name}:${s.size}`).join(",");
    const srvKey =
      inputs.studioServer.kind === "connected"
        ? `${inputs.studioServer.url}:${Boolean(inputs.studioServer.hasSlices)}`
        : "none";
    return `${discKey}|${modsKey}|${savesKey}|${srvKey}`;
  });

  $effect(() => {
    streamHost.updateState(mountedInputs);
    localTelemetry = streamHost.getTelemetry();
  });

  // Reset handshake state whenever the embedded iframe target changes so cached OPFS/IDB
  // inputs are NEVER pushed into a booting iframe before its own bof3:ready signal.
  $effect(() => {
    void iframeSrc;
    clearPreview();
    pendingControl = "";
    expectedMount = "standard";
    void targetOrigin;
    closeReadChannel();
    runtimeState = { ...INITIAL_LIVE_RUNTIME_STATE };
    lastLaunchKey = "";
    lastMountedInputsKey = "";
  });

  function postToRuntime(message: unknown, transfer?: Transferable[]) {
    const win = iframeEl?.contentWindow;
    if (!win || !targetOrigin) return;
    if (transfer && transfer.length > 0) {
      win.postMessage(message, targetOrigin, transfer);
    } else {
      win.postMessage($state.snapshot(message), targetOrigin);
    }
  }

  async function handleReadRangeMessage(
    req: Bof3ReadRangeRequest,
    reply: (msg: unknown, transfer?: Transferable[]) => void,
  ) {
    const res = await streamHost.handleReadRange(req).catch(() => null);
    if (!res) {
      reply({ type: "bof3:read-range-result", requestId: req.requestId, ok: false, error: "Input read failed" });
      return;
    }
    localTelemetry = streamHost.getTelemetry();
    onTelemetry(localTelemetry);
    const transfer = res.buffer ? [res.buffer] : undefined;
    reply(res, transfer);
  }

  function closeReadChannel() {
    if (readChannel) {
      readChannel.port1.onmessage = null;
      readChannel.port1.close();
      readChannel = null;
    }
  }

  function mountCurrentInputs(live = false) {
    if (loading || !canMountRuntimeInputs(runtimeState)) return;
    closeReadChannel();
    mountSeq += 1;
    lastLaunchKey = "";
    clearPreview();
    const win = iframeEl?.contentWindow;
    const channel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
    const sent = postMountInputsIfReady(win, targetOrigin, runtimeState, mountedInputs, {
      modIds: active.map(pack => pack.id),
      transfer: channel ? [channel.port2] : undefined, live,
    });
    expectedMount = !sent ? "blocked" : sent.live ? "live" : sent.discImage ? "image" : "standard";
    lastMountedInputsKey = inputsMountKey;
    pendingControl = sent?.live ? "mount" : "";
    runtimeState = { ...runtimeState, inputsMounted: false, liveMounted: false, player: undefined };
    if (!sent) {
      channel?.port1.close();
      channel?.port2.close();
      previewStatus = "Choose one BIN or ISO image to mount.";
      return;
    }
    if (channel) {
      readChannel = channel;
      channel.port1.onmessage = (ev: MessageEvent) => {
        const data = ev.data as Partial<Bof3ReadRangeRequest> | null;
        if (!data || data.type !== "bof3:read-range") return;
        void handleReadRangeMessage(data as Bof3ReadRangeRequest, (res, transfer) => {
          channel.port1.postMessage(res, transfer ?? []);
        });
      };
      channel.port1.start();
    }
  }

  function computeLaunchKey(): string {
    const hasSlices =
      inputs.studioServer.kind === "connected" ? Boolean(inputs.studioServer.hasSlices) : false;
    return [
      mountSeq,
      stageScene.id,
      scene.preset,
      stageScene.aspect ?? "",
      replayFrames,
      JSON.stringify(stageScene.videoSettings),
      hasSlices ? "slices" : "direct",
    ].join("|");
  }

  function dispatchCurrentScene(mode: "auto" | "reload" | "preview" = "auto", steps?: Bof3PreviewStep[]) {
    if (!canDispatchRuntimeScene(runtimeState)) return;
    const win = iframeEl?.contentWindow;
    if (!win || !isTrustedStudioOrigin(targetOrigin)) return;

    const launchKey = computeLaunchKey();
    if (mode === "auto" && launchKey === lastLaunchKey) return;
    if (mode !== "preview" && runtimeState.discImageMounted) {
      clearPreview();
      lastLaunchKey = launchKey;
      return;
    }
    clearPreview();
    const sent = postLaunchSceneIfReady(
      win,
      targetOrigin,
      runtimeState,
      steps && scriptAspect !== "scene" ? { ...scene, aspect: scriptAspect } : scene,
      inputs.studioServer,
      mode === "preview" ? {
        requestId: `replay-${++replaySeq}`,
        steps: steps ?? [{ ticks: replayFrames }, { command: "status" }],
      } : undefined,
    );
    if (sent?.type === "bof3:preview") {
      pendingPreview = sent;
      previewStatus = "Running preview...";
    } else if (mode === "preview") {
      previewStatus = "Preview unavailable. Choose a capture between 1 and 7200 ticks.";
    } else if (sent) {
      lastLaunchKey = launchKey;
    }
  }

  const cachedDiscMeta = $derived(
    inputs.disc.kind === "local" ? inputs.disc.opfsCache ?? null : null,
  );

  async function handleForgetCachedDisc() {
    await clearAllPersistedDiscCaches();
    if (inputs.disc.kind === "local" && onChangeInputs) {
      onChangeInputs({ ...inputs, disc: { kind: "none" } });
    }
    toast.info("Cleared cached disc and remembered handles");
  }

  async function handleQuickPickFolder() {
    if (!onChangeInputs) {
      onOpenInputs();
      return;
    }
    const picked = await pickAndPersistDataFolder();
    if (!picked.supported) {
      onOpenInputs();
      return;
    }
    if (picked.cancelled) return;
    const scan = scanLocalFolderFiles(picked.files, {
      folderName: picked.folderName,
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    const mounted = applyLocalFolderScan(inputs, scan);
    onChangeInputs(mounted);
    toast.success(`Mounted ${picked.folderName}`);
    const toCache = selectCacheableFolderFiles(
      picked.filesWithPaths.map((f) => ({ path: f.path, source: f.file })),
    );
    const manifest = await saveOpfsDiscCache({ name: picked.folderName, kind: "folder", files: toCache });
    if (manifest && mounted.disc.kind === "local") {
      onChangeInputs({ ...mounted, disc: { ...mounted.disc, opfsCache: toOpfsCacheMeta(manifest) } });
    }
  }

  async function handleQuickPickDisc() {
    if (!onChangeInputs) {
      onOpenInputs();
      return;
    }
    const picked = await pickAndPersistDiscFiles();
    if (!picked.supported) {
      onOpenInputs();
      return;
    }
    if (picked.cancelled) return;
    const nextDisc = attachDiscFiles(picked.files);
    onChangeInputs({ ...inputs, disc: nextDisc });
    toast.success(`Attached ${picked.name}`);
    const manifest = await saveOpfsDiscCache({
      name: picked.name,
      kind: "image",
      files: picked.files.map((f) => ({ path: f.name, source: f })),
    });
    if (manifest && nextDisc.kind === "local") {
      onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: toOpfsCacheMeta(manifest) } });
    }
  }

  async function handleViewportDrop(ev: DragEvent) {
    ev.preventDefault();
    dragOver = false;
    if (!ev.dataTransfer || !onChangeInputs) return;
    const dropped = await extractDroppedItems(ev.dataTransfer);
    if (dropped.kind === "folder") {
      await saveDirectoryHandle(dropped.handle);
      const files = dropped.filesWithPaths.map((f) => f.file);
      const scan = scanLocalFolderFiles(files, {
        folderName: dropped.folderName,
        createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
      });
      const mounted = applyLocalFolderScan(inputs, scan);
      onChangeInputs(mounted);
      const manifest = await saveOpfsDiscCache({
        name: dropped.folderName,
        kind: "folder",
        files: selectCacheableFolderFiles(
          dropped.filesWithPaths.map((f) => ({ path: f.path, source: f.file })),
        ),
      });
      if (manifest && mounted.disc.kind === "local") {
        onChangeInputs({ ...mounted, disc: { ...mounted.disc, opfsCache: toOpfsCacheMeta(manifest) } });
      }
      toast.success(`Mounted ${dropped.folderName}`);
    } else if (dropped.kind === "files" && dropped.files.length > 0) {
      if (dropped.handles.length > 0) await saveFileHandles(dropped.handles);
      const nextDisc = attachDiscFiles(dropped.files);
      onChangeInputs({ ...inputs, disc: nextDisc });
      const manifest = await saveOpfsDiscCache({
        name: dropped.files[0]!.name,
        kind: "image",
        files: dropped.files.map((f) => ({ path: f.name, source: f })),
      });
      if (manifest && nextDisc.kind === "local") {
        onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: toOpfsCacheMeta(manifest) } });
      }
      toast.success(`Attached ${dropped.files[0]!.name}`);
    }
  }

  function unloadCurrentState() {
    if (!runtimeState.runtimeReady) return;
    clearPreview();
    if (runtimeState.discImageSupported && inputs.disc.kind === "local") {
      onChangeInputs?.({ ...inputs, disc: { kind: "none" } });
      return;
    }
    postToRuntime({ type: "bof3:unload-state", reason: "stop" });
  }

  // Strict origin-checked postMessage bridge for all bof3:* runtime events
  $effect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (!iframeEl || event.source !== iframeEl.contentWindow) return;
      if (!isAllowedRuntimeOrigin(event.origin, targetOrigin)) return;

      const data = event.data as Partial<Bof3InboundRuntimeMessage> | null;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;

      if (data.type === "bof3:preview") {
        if (!pendingPreview) return;
        const result = describePreviewReply(pendingPreview, data as Bof3PreviewReply);
        if (result !== null) {
          pendingPreview = null;
          previewStatus = result;
        }
        return;
      }
      if (data.type === "bof3:live-state") {
        if (data.requestId === pendingControl || (pendingControl === "mount" && data.ok)) pendingControl = "";
        runtimeState = reduceLiveRuntimeMessage(runtimeState, data as Bof3InboundRuntimeMessage);
        return;
      }
      if (data.type === "bof3:mounted") {
        const kind = data.live ? "live" : data.discImage ? "image" : "standard";
        if (kind !== expectedMount) return;
      }

      if (data.type === "bof3:read-range") {
        await handleReadRangeMessage(data as Bof3ReadRangeRequest, postToRuntime);
        return;
      }

      if (data.type === "bof3:telemetry") {
        const next = streamHost.mergeRuntimeTelemetry(
          data as Extract<Bof3InboundRuntimeMessage, { type: "bof3:telemetry" }>,
        );
        localTelemetry = next;
        onTelemetry(next);
        return;
      }

      if (
        data.type === "bof3:ready" ||
        data.type === "bof3:mounted" ||
        data.type === "bof3:state-loaded" ||
        data.type === "bof3:state-unloaded" ||
        data.type === "bof3:error"
      ) {
        runtimeState = reduceLiveRuntimeMessage(
          runtimeState,
          data as Bof3InboundRuntimeMessage,
        );
        if (data.type === "bof3:error" && pendingControl === "mount") {
          toast.error(runtimeState.errorMessage ?? "Live play unavailable.");
          mountCurrentInputs();
          return;
        }
        if (data.type === "bof3:ready") {
          mountCurrentInputs();
        } else if (data.type === "bof3:mounted") {
          dispatchCurrentScene("reload");
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      closeReadChannel();
    };
  });

  // Re-mount updated OPFS/local inputs ONLY after the embedded runtime signaled bof3:ready
  $effect(() => {
    const nextKey = inputsMountKey;
    if (!loading && canMountRuntimeInputs(runtimeState) && nextKey !== lastMountedInputsKey) {
      mountCurrentInputs();
    }
  });

  // Re-dispatch when active scene changes while runtime is mounted
  $effect(() => {
    void stageScene.id;
    void scene.preset;
    void stageScene.aspect;
    if (canDispatchRuntimeScene(runtimeState)) {
      dispatchCurrentScene();
    }
  });
</script>

<!-- File drags must hit the viewport instead of entering the iframe document. -->
<svelte:window
  ondragenter={(ev) => {
    if (ev.dataTransfer?.types.includes("Files")) dragOver = true;
  }}
  ondragleave={(ev) => {
    if (!ev.relatedTarget) dragOver = false;
  }}
  ondragend={() => (dragOver = false)}
  ondrop={() => (dragOver = false)}
/>

<div
  role="region"
  aria-label="Live engine"
  class="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 sm:p-3"
  ondragover={(ev) => ev.preventDefault()}
  ondrop={(ev) => void handleViewportDrop(ev)}
>
  <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/85 px-3 py-2 text-xs">
    <div class="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="xs" class="gap-1" onclick={onExitLive}>
        <ArrowLeftIcon class="size-3.5" />
        <span>Captured Media</span>
      </Button>
      <span class="font-semibold text-foreground">{stageScene.title}</span>
      <Badge variant="secondary" class="font-mono text-[10px]">
        {needsDisc ? "Disc required" : iframeSrc && targetOrigin ? runtimeState.statusLabel : "Choose a runtime"}
      </Badge>
      {#if cachedDiscMeta}
        <Badge
          variant="secondary"
          data-testid="viewport-cached-badge"
          class="border-emerald-500/40 bg-emerald-500/15 font-mono text-[10px] text-emerald-300"
        >
          Cached · {cachedDiscMeta.name} ({formatBytesCompact(cachedDiscMeta.totalBytes)})
        </Badge>
      {/if}
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      {#if cachedDiscMeta}
        <Button variant="ghost" size="xs" class="px-1.5 text-[11px]" onclick={() => void handleQuickPickDisc()}>
          Change
        </Button>
        <Button
          variant="ghost"
          size="xs"
          class="px-1.5 text-[11px] text-muted-foreground hover:text-destructive"
          onclick={() => void handleForgetCachedDisc()}
        >
          Forget
        </Button>
      {/if}
      {#if runtimeState.liveMounted}
        <Button size="xs" disabled={!!pendingControl} onclick={() => controlPlayer(player?.running ? "pause" : "play")}>
          {player?.running ? "Pause" : "Play"}
        </Button>
        <Button size="xs" variant="outline" disabled={!!pendingControl || player?.running} onclick={() => controlPlayer("step")}>Step</Button>
        <Button size="xs" variant="outline" disabled={!!pendingControl} onclick={() => controlPlayer("reset")}>Reset</Button>
        <Button size="xs" variant="outline" onclick={() => mountCurrentInputs()}>Exit live</Button>
      {:else}
        {#if runtimeState.liveSupported && runtimeState.discImageMounted}
          <Button size="xs" disabled={!runtimeState.inputsMounted || !!pendingPreview} onclick={() => mountCurrentInputs(true)}>Play live</Button>
        {/if}
        {#if runtimeState.previewSupported}
          <Button size="xs" variant="outline" disabled={!runtimeState.inputsMounted || !!pendingPreview} onclick={() => dispatchCurrentScene("preview")}>
            <PlayIcon class="size-3" />Replay {replayFrames} ticks
          </Button>
          <Button size="xs" variant="outline" aria-expanded={scriptOpen} onclick={() => scriptOpen = !scriptOpen}>Preview script</Button>
        {/if}
        {#if !runtimeState.discImageMounted}
          <Button size="xs" variant="outline" disabled={!canDispatchRuntimeScene(runtimeState)} onclick={() => dispatchCurrentScene("reload")}>Reload Scene</Button>
        {/if}
      {/if}
      <Button
        variant="outline"
        size="xs"
        class="gap-1"
        disabled={!runtimeState.runtimeReady}
        onclick={unloadCurrentState}
      >
        <SquareIcon class="size-3" />
        <span>Unload</span>
      </Button>
      <Button variant="ghost" size="xs" class="gap-1" onclick={onOpenInputs}>
        <HardDriveIcon class="size-3.5" />
        <span>Inputs</span>
      </Button>
    </div>
  </div>

  <div class="flex flex-wrap items-start gap-2 text-xs">
    <select aria-label="Preview preset" bind:value={scriptPreset} disabled={runtimeState.liveMounted}
      class="min-h-8 rounded border bg-background px-2 pointer-coarse:min-h-11">
      <option value="scene">Scene · {stageScene.preset}</option>
      <option value="modern-hd">Modern HD</option>
      <option value="diorama">Diorama</option>
      <option value="vanilla">Vanilla</option>
    </select>
    <details class="min-w-0 flex-1 rounded border bg-card px-2">
      <summary class="cursor-pointer py-2 pointer-coarse:min-h-11">
        HQ packs · {loading ? "Checking…" : active.length + " selected"}
        {#if available.errors.length} · Check packs{/if}
      </summary>
      <div class="max-h-40 overflow-auto pb-2">
        <div class="flex flex-wrap gap-x-4">
          {#each available.packs as pack (pack.id)}
            <label class="flex min-h-8 items-center gap-2 break-all pointer-coarse:min-h-11">
              <input type="checkbox" checked={selection.get(pack.id) ?? pack.enabled}
                disabled={loading || runtimeState.liveMounted}
                onchange={e => selection.set(pack.id, e.currentTarget.checked)} />
              {pack.label}
            </label>
          {/each}
        </div>
        {#if available.movie}
          <a class="underline" href={available.movie.url}>Download {available.movie.name}</a>
          and attach in Inputs. Restart to play the opening.
        {/if}
        <button class="min-h-8 px-2 underline pointer-coarse:min-h-11" disabled={loading || runtimeState.liveMounted}
          onclick={() => refresh++}>Refresh packs</button>
        {#each available.errors as error}<p role="alert">{error}</p>{/each}
      </div>
    </details>
  </div>

  {#if previewStatus}<output class="break-words text-xs">{previewStatus}</output>{/if}
  {#if scriptOpen && runtimeState.previewSupported && !runtimeState.liveMounted}
    <div class="space-y-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <select aria-label="Example" value={selectedExample} class="rounded border bg-background p-2"
          onchange={e => scriptText = examples.find(item => item.name === e.currentTarget.value)?.text ?? scriptText}>
          <option value="">Custom</option>
          {#each examples as example}<option value={example.name}>{example.name}</option>{/each}
        </select>
        <select aria-label="Preview aspect" bind:value={scriptAspect} class="rounded border bg-background p-2">
          <option value="scene">Scene aspect</option>
          {#each ["4:3", "16:9", "16:10", "21:9", "32:9"] as aspect}<option>{aspect}</option>{/each}
        </select>
        <Button size="xs" disabled={!script.steps || !!pendingPreview || !runtimeState.inputsMounted}
          onclick={() => dispatchCurrentScene("preview", script.steps)}>Run preview</Button>
        <span>{script.error ?? `${script.ticks} ticks · ${script.commands} commands`}</span>
      </div>
      <textarea class="w-full rounded border bg-background p-2 font-mono" rows="6" aria-label="Preview steps" bind:value={scriptText}></textarea>
    </div>
  {/if}
  {#if runtimeState.errorMessage}
    <Alert.Root variant="destructive">
      <AlertCircleIcon class="size-4" />
      <Alert.Title class="text-xs">Live Runtime Error</Alert.Title>
      <Alert.Description class="text-xs">{runtimeState.errorMessage}</Alert.Description>
    </Alert.Root>
  {/if}

  {#if !iframeSrc || !targetOrigin}
    <Card.Root
      class={`flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center ${dragOver ? "border-primary bg-primary/5" : ""}`}
    >
      {#if poster}
        <button class="relative min-h-0 overflow-hidden rounded-lg" onclick={onExitLive} aria-label="View captured media">
          <img crossorigin="anonymous" src={poster} alt="" class="max-h-[28vh] max-w-full object-contain" />
          <span class="absolute bottom-1 left-1 rounded bg-black/80 px-2 py-1 text-xs text-white">View captured media</span>
        </button>
      {/if}
      <Card.Header class="w-full max-w-md">
        <Card.Title class="text-sm">
          {needsDisc ? "Select a game disc for BOF3 Enhanced" : "No Live Engine Runtime Configured"}
        </Card.Title>
        <Card.Description class="max-w-md text-xs">
          {#if needsDisc}
            Choose your game folder or disc image to start the engine. Use Captured Media to browse without a disc.
          {:else}
            Connect a Studio server or choose a runtime in Studio Inputs.
          {/if}
        </Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-wrap items-center justify-center gap-2">
        <Button variant="default" size="sm" class="gap-1.5" onclick={() => void handleQuickPickFolder()}>
          <FolderOpenIcon class="size-3.5" />
          <span>Open Game Folder</span>
        </Button>
        <Button variant="outline" size="sm" class="gap-1.5" onclick={() => void handleQuickPickDisc()}>
          <DiscIcon class="size-3.5" />
          <span>Pick Disc Image</span>
        </Button>
        <Button variant="ghost" size="sm" class="gap-1.5" onclick={onOpenInputs}>
          <HardDriveIcon class="size-3.5" />
          <span>Studio Inputs</span>
        </Button>
      </Card.Content>
    </Card.Root>
  {:else}
    <div class="relative flex min-h-[360px] flex-1 overflow-hidden rounded-xl border bg-black">
      <iframe
        bind:this={iframeEl}
        src={iframeSrc}
        title="BOF3 Live Engine Viewport"
        class={["size-full border-0", dragOver && "pointer-events-none"]}
        allow="gamepad; fullscreen"
      ></iframe>
    </div>
  {/if}

  <div class="flex items-center justify-between rounded-md border bg-card/70 px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
    <span>{formatStreamTelemetry(localTelemetry)}</span>
    <div class="flex items-center gap-3">
      {#if localTelemetry.frameMs}
        <span>{localTelemetry.frameMs.toFixed(1)} ms</span>
      {/if}
      {#if localTelemetry.fps}
        <span>{localTelemetry.fps.toFixed(1)} FPS</span>
      {/if}
    </div>
  </div>
</div>
