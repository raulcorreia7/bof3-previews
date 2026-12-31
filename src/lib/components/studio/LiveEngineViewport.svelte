<script lang="ts">
  import AlertCircleIcon from "@lucide/svelte/icons/alert-circle";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import DiscIcon from "@lucide/svelte/icons/disc";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import PlayIcon from "@lucide/svelte/icons/play";
  import SquareIcon from "@lucide/svelte/icons/square";
  import { untrack } from "svelte";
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
    resolveRuntimeOrigin,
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
    type Bof3ReadRangeRequest,
    type Bof3StageScenePayload,
    INITIAL_LIVE_RUNTIME_STATE,
    type LiveRuntimeProtocolState,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studio/types.ts";

  interface Props {
    inputs: StudioInputsState;
    stageScene: Bof3StageScenePayload;
    onTelemetry: (t: StreamTelemetry) => void;
    onChangeInputs?: (next: StudioInputsState) => void;
    onOpenInputs: () => void;
    onExitLive: () => void;
  }

  let { inputs, stageScene, onTelemetry, onChangeInputs, onOpenInputs, onExitLive }: Props = $props();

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
  const iframeSrc = $derived(resolveStudioEmbedUrl(runtimeUrl));
  const targetOrigin = $derived(
    resolveRuntimeOrigin(
      runtimeUrl,
      typeof window !== "undefined" ? window.location.href : undefined,
    ),
  );

  // Single persistent ByteRangeStreamHost preserves the 32 MiB LRU cache across inputs updates.
  const streamHost = new ByteRangeStreamHost(untrack(() => inputs));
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
    const modsKey = inputs.mods.map((m) => `${m.name}:${m.size}`).join(",");
    const savesKey = inputs.saves.map((s) => `${s.name}:${s.size}`).join(",");
    const srvKey =
      inputs.studioServer.kind === "connected"
        ? `${inputs.studioServer.url}:${Boolean(inputs.studioServer.hasSlices)}`
        : "none";
    return `${discKey}|${modsKey}|${savesKey}|${srvKey}`;
  });

  $effect(() => {
    streamHost.updateState(inputs);
    localTelemetry = streamHost.getTelemetry();
  });

  // Reset handshake state whenever the embedded iframe target changes so cached OPFS/IDB
  // inputs are NEVER pushed into a booting iframe before its own bof3:ready signal.
  $effect(() => {
    void iframeSrc;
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
    const res = await streamHost.handleReadRange(req);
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

  function mountCurrentInputs() {
    if (!canMountRuntimeInputs(runtimeState)) return;
    closeReadChannel();
    mountSeq += 1;
    lastLaunchKey = "";

    const win = iframeEl?.contentWindow;
    if (typeof MessageChannel !== "undefined") {
      const channel = new MessageChannel();
      channel.port1.onmessage = (ev: MessageEvent) => {
        const data = ev.data as Partial<Bof3ReadRangeRequest> | null;
        if (!data || data.type !== "bof3:read-range") return;
        void handleReadRangeMessage(data as Bof3ReadRangeRequest, (res, transfer) => {
          channel.port1.postMessage(res, transfer ?? []);
        });
      };
      channel.port1.start();
      const sent = postMountInputsIfReady(win, targetOrigin, runtimeState, inputs, {
        transfer: [channel.port2],
      });
      if (sent) {
        readChannel = channel;
        lastMountedInputsKey = inputsMountKey;
      } else {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
      }
      return;
    }
    const sent = postMountInputsIfReady(win, targetOrigin, runtimeState, inputs);
    if (sent) {
      lastMountedInputsKey = inputsMountKey;
    }
  }

  function computeLaunchKey(): string {
    const hasSlices =
      inputs.studioServer.kind === "connected" ? Boolean(inputs.studioServer.hasSlices) : false;
    return [
      mountSeq,
      stageScene.id,
      stageScene.preset,
      stageScene.aspect ?? "",
      JSON.stringify(stageScene.videoSettings),
      hasSlices ? "slices" : "direct",
    ].join("|");
  }

  function dispatchCurrentScene(force = false) {
    if (!canDispatchRuntimeScene(runtimeState)) return;
    const win = iframeEl?.contentWindow;
    if (!win || !targetOrigin) return;

    const launchKey = computeLaunchKey();
    if (!force && launchKey === lastLaunchKey) return;
    const sent = postLaunchSceneIfReady(
      win,
      targetOrigin,
      runtimeState,
      stageScene,
      inputs.studioServer,
    );
    if (sent) {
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
    lastLaunchKey = "";
    postToRuntime({ type: "bof3:unload-state", reason: "stop" });
  }

  // Strict origin-checked postMessage bridge for all bof3:* runtime events
  $effect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (!iframeEl || event.source !== iframeEl.contentWindow) return;
      if (!isAllowedRuntimeOrigin(event.origin, targetOrigin)) return;

      const data = event.data as Partial<Bof3InboundRuntimeMessage> | null;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;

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
        if (data.type === "bof3:ready") {
          mountCurrentInputs();
        } else if (data.type === "bof3:mounted") {
          dispatchCurrentScene(true);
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
    if (canMountRuntimeInputs(runtimeState) && nextKey !== lastMountedInputsKey) {
      mountCurrentInputs();
    }
  });

  // Re-dispatch when active scene changes while runtime is mounted
  $effect(() => {
    void stageScene.id;
    void stageScene.preset;
    void stageScene.aspect;
    if (canDispatchRuntimeScene(runtimeState)) {
      dispatchCurrentScene(false);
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
        {runtimeState.statusLabel}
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

    <div class="flex items-center gap-1.5">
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
      <Button
        variant="outline"
        size="xs"
        class="gap-1"
        disabled={!canDispatchRuntimeScene(runtimeState)}
        onclick={() => dispatchCurrentScene(true)}
      >
        <PlayIcon class="size-3" />
        <span>Reload Scene</span>
      </Button>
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

  {#if runtimeState.errorMessage}
    <Alert.Root variant="destructive">
      <AlertCircleIcon class="size-4" />
      <Alert.Title class="text-xs">Live Runtime Error</Alert.Title>
      <Alert.Description class="text-xs">{runtimeState.errorMessage}</Alert.Description>
    </Alert.Root>
  {/if}

  {#if !iframeSrc || !targetOrigin}
    <Card.Root
      class={`flex flex-1 flex-col items-center justify-center p-8 text-center ${dragOver ? "border-primary bg-primary/5" : ""}`}
    >
      <Card.Header>
        <Card.Title class="text-sm">No Live Engine Runtime Configured</Card.Title>
        <Card.Description class="max-w-md text-xs">
          Connect a local Studio Server, or pick/drop your game folder or disc image once. Cached
          discs persist in shared OPFS (bof3-disc-cache/v1) across reloads and engine runtimes.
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
