<script lang="ts">
  import AlertCircleIcon from "@lucide/svelte/icons/alert-circle";
  import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import PlayIcon from "@lucide/svelte/icons/play";
  import SquareIcon from "@lucide/svelte/icons/square";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import {
    type Bof3InboundRuntimeMessage,
    type Bof3ReadRangeRequest,
    type Bof3StageScenePayload,
    buildMountInputsMessage,
    buildPlaySlicePayload,
    ByteRangeStreamHost,
    formatStreamTelemetry,
    INITIAL_LIVE_RUNTIME_STATE,
    isAllowedRuntimeOrigin,
    type LiveRuntimeProtocolState,
    postLoadStateMessage,
    reduceLiveRuntimeMessage,
    resolveLiveRuntimeUrl,
    resolveRuntimeOrigin,
    resolveStudioEmbedUrl,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studioInputs.ts";

  interface Props {
    inputs: StudioInputsState;
    stageScene: Bof3StageScenePayload;
    onTelemetry: (t: StreamTelemetry) => void;
    onOpenInputs: () => void;
    onExitLive: () => void;
  }

  let { inputs, stageScene, onTelemetry, onOpenInputs, onExitLive }: Props = $props();

  let iframeEl = $state<HTMLIFrameElement | null>(null);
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

  let streamHost: ByteRangeStreamHost | null = null;

  $effect(() => {
    streamHost = new ByteRangeStreamHost(inputs);
  });

  function postToRuntime(message: unknown, transfer?: Transferable[]) {
    const win = iframeEl?.contentWindow;
    if (!win || !targetOrigin) return;
    if (transfer && transfer.length > 0) {
      win.postMessage(message, targetOrigin, transfer);
    } else {
      win.postMessage(message, targetOrigin);
    }
  }

  function dispatchCurrentScene() {
    const win = iframeEl?.contentWindow;
    if (!win || !targetOrigin) return;

    postToRuntime({ type: "bof3:stage-scene", payload: stageScene });
    postToRuntime({
      type: "bof3:apply-settings",
      preset: stageScene.preset,
      aspect: stageScene.aspect,
      video: stageScene.videoSettings,
    });

    const slice = buildPlaySlicePayload(stageScene, inputs.studioServer);
    postToRuntime({ type: "bof3:play-slice", payload: slice });
    postLoadStateMessage(win, targetOrigin, {
      sliceId: slice.sliceId,
      stateUrl: slice.stateUrl,
      preset: slice.preset,
      aspect: slice.aspect,
      settings: slice.settings,
    });
  }

  function unloadCurrentState() {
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
        if (!streamHost) return;
        const res = await streamHost.handleReadRange(data as Bof3ReadRangeRequest);
        localTelemetry = streamHost.getTelemetry();
        onTelemetry(localTelemetry);
        const transfer = res.buffer ? [res.buffer] : undefined;
        postToRuntime(res, transfer);
        return;
      }

      if (data.type === "bof3:telemetry") {
        const next: StreamTelemetry = {
          ...localTelemetry,
          fps: data.fps ?? localTelemetry.fps,
          frameMs: data.frameMs ?? localTelemetry.frameMs,
          gpuName: data.gpuName ?? localTelemetry.gpuName,
        };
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
          postToRuntime(buildMountInputsMessage(inputs));
        } else if (data.type === "bof3:mounted") {
          dispatchCurrentScene();
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  // Re-dispatch when active scene changes while runtime is mounted
  $effect(() => {
    void stageScene.id;
    if (runtimeState.inputsMounted) {
      dispatchCurrentScene();
    }
  });
</script>

<div class="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 sm:p-3">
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
    </div>

    <div class="flex items-center gap-1.5">
      <Button variant="outline" size="xs" class="gap-1" onclick={dispatchCurrentScene}>
        <PlayIcon class="size-3" />
        <span>Reload Scene</span>
      </Button>
      <Button variant="outline" size="xs" class="gap-1" onclick={unloadCurrentState}>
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
    <Card.Root class="flex flex-1 flex-col items-center justify-center p-8 text-center">
      <Card.Header>
        <Card.Title class="text-sm">No Live Engine Runtime Configured</Card.Title>
        <Card.Description class="max-w-md text-xs">
          Connect a local Studio Server or attach your local game folder and WASM engine runtime
          in Studio Inputs to play this scene live.
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <Button variant="default" size="sm" class="gap-1.5" onclick={onOpenInputs}>
          <HardDriveIcon class="size-3.5" />
          <span>Configure Studio Inputs</span>
        </Button>
      </Card.Content>
    </Card.Root>
  {:else}
    <div class="relative flex min-h-[360px] flex-1 overflow-hidden rounded-xl border bg-black">
      <iframe
        bind:this={iframeEl}
        src={iframeSrc}
        title="BOF3 Live Engine Viewport"
        class="size-full border-0"
        allow="gamepad; autoplay; fullscreen"
      ></iframe>
    </div>
  {/if}

  <div class="flex items-center justify-between rounded-md border bg-card/70 px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
    <span>{formatStreamTelemetry(localTelemetry)}</span>
    {#if localTelemetry.fps}
      <span>{localTelemetry.fps.toFixed(1)} FPS</span>
    {/if}
  </div>
</div>
