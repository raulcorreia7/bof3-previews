import {
  CheckCircle2,
  Cpu,
  Disc3,
  HardDrive,
  Play,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Square,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import {
  type Bof3ReadRangeRequest,
  type Bof3StageScenePayload,
  type Bof3TelemetryMessage,
  buildMountInputsMessage,
  buildPlaySlicePayload,
  type ByteRangeStreamHost,
  formatStreamTelemetry,
  hasLiveEngineReady,
  isAllowedRuntimeOrigin,
  resolveLiveRuntimeUrl,
  resolveRuntimeOrigin,
  type StreamTelemetry,
  type StudioInputsState,
} from "./studioInputs.ts";

export interface LiveEngineViewportProps {
  inputs: StudioInputsState;
  streamHost: ByteRangeStreamHost;
  telemetry: StreamTelemetry;
  stagePayload: Bof3StageScenePayload | null;
  onTelemetryChange: (next: StreamTelemetry) => void;
  onOpenInputs: () => void;
  onExitLive: () => void;
}

export function LiveEngineViewport(props: LiveEngineViewportProps) {
  const [runtimeReady, setRuntimeReady] = createSignal(false);
  const [statusLabel, setStatusLabel] = createSignal("Waiting for engine handshake...");
  let iframeRef: HTMLIFrameElement | undefined;
  let activeChannel: MessageChannel | null = null;
  let lastSliceId: string | null = null;

  const runtimeUrl = createMemo(() => resolveLiveRuntimeUrl(props.inputs));
  const expectedOrigin = createMemo(() =>
    resolveRuntimeOrigin(
      runtimeUrl(),
      typeof window !== "undefined" ? window.location.href : undefined,
    ),
  );
  const canMountIframe = createMemo(() => Boolean(runtimeUrl() && hasLiveEngineReady(props.inputs)));

  const playSlicePayload = createMemo(() => {
    const stage = props.stagePayload;
    if (!stage) return null;
    return buildPlaySlicePayload(stage, props.inputs.studioServer);
  });

  const sendUnloadState = (reason: "stop" | "switch") => {
    const win = iframeRef?.contentWindow;
    const targetOrigin = expectedOrigin();
    if (!win || !targetOrigin) return;
    win.postMessage({ type: "bof3:unload-state", reason }, targetOrigin);
  };

  const postSceneAndPlaySlice = (isSwitch: boolean) => {
    const win = iframeRef?.contentWindow;
    const targetOrigin = expectedOrigin();
    const stage = props.stagePayload;
    const slice = playSlicePayload();
    if (!win || !targetOrigin || !stage || !slice) return;
    if (isSwitch) {
      sendUnloadState("switch");
    }
    win.postMessage({ type: "bof3:stage-scene", payload: stage }, targetOrigin);
    win.postMessage(
      {
        type: "bof3:apply-settings",
        preset: stage.preset,
        aspect: stage.aspect,
        video: stage.videoSettings,
      },
      targetOrigin,
    );
    win.postMessage({ type: "bof3:play-slice", payload: slice }, targetOrigin);
    lastSliceId = slice.sliceId;
  };

  const stopAndUnload = () => {
    sendUnloadState("stop");
    activeChannel?.port1.close();
    activeChannel = null;
    lastSliceId = null;
    setRuntimeReady(false);
    props.onExitLive();
  };

  const mountInputsToRuntime = () => {
    const win = iframeRef?.contentWindow;
    const targetOrigin = expectedOrigin();
    if (!win || !targetOrigin) return;
    activeChannel?.port1.close();
    const channel = new MessageChannel();
    activeChannel = channel;

    channel.port1.onmessage = async (event: MessageEvent) => {
      const data = event.data as Bof3ReadRangeRequest | undefined;
      if (!data || data.type !== "bof3:read-range") return;
      const result = await props.streamHost.handleReadRange(data);
      props.onTelemetryChange(props.streamHost.getTelemetry());
      if (result.buffer) {
        channel.port1.postMessage(result, [result.buffer]);
      } else {
        channel.port1.postMessage(result);
      }
    };

    const mountMsg = buildMountInputsMessage(props.inputs);
    win.postMessage(mountMsg, targetOrigin, [channel.port2]);
  };

  // Listen for bof3:ready, bof3:read-range, and bof3:telemetry; unload cleanly on unmount
  createEffect(() => {
    if (!canMountIframe()) {
      setRuntimeReady(false);
      return;
    }
    const onMessage = async (event: MessageEvent) => {
      const targetOrigin = expectedOrigin();
      if (!targetOrigin) return;
      if (iframeRef && event.source !== iframeRef.contentWindow) return;
      if (!isAllowedRuntimeOrigin(event.origin, targetOrigin)) return;
      const msg = event.data as
        | { type?: string }
        | Bof3ReadRangeRequest
        | Bof3TelemetryMessage
        | undefined;
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "bof3:ready") {
        setRuntimeReady(true);
        setStatusLabel("Live runtime connected");
        mountInputsToRuntime();
        postSceneAndPlaySlice(false);
      } else if (msg.type === "bof3:read-range") {
        const result = await props.streamHost.handleReadRange(msg as Bof3ReadRangeRequest);
        props.onTelemetryChange(props.streamHost.getTelemetry());
        if (result.buffer) {
          iframeRef?.contentWindow?.postMessage(result, targetOrigin, [result.buffer]);
        } else {
          iframeRef?.contentWindow?.postMessage(result, targetOrigin);
        }
      } else if (msg.type === "bof3:telemetry") {
        const next = props.streamHost.mergeRuntimeTelemetry(msg as Bof3TelemetryMessage);
        props.onTelemetryChange(next);
      }
    };

    window.addEventListener("message", onMessage);
    onCleanup(() => {
      sendUnloadState("stop");
      window.removeEventListener("message", onMessage);
      activeChannel?.port1.close();
      activeChannel = null;
    });
  });

  // Clean unload -> play-slice lifecycle whenever switching Track, Scene, Matrix, or Spell
  createEffect(() => {
    const slice = playSlicePayload();
    if (runtimeReady() && slice && slice.sliceId !== lastSliceId) {
      postSceneAndPlaySlice(Boolean(lastSliceId));
    }
  });

  return (
    <section
      aria-label="Live realtime engine viewport"
      class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas"
    >
      {/* Top Bar inside Live Viewport */}
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/85 px-3 py-1.5 sm:px-4">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn-icon border-rose-500/45 bg-rose-500/12 px-2 py-0.5 text-xs font-medium text-rose-300"
            onClick={stopAndUnload}
            title="Stop engine session and unload game state cleanly"
          >
            <Square class="size-3 fill-current" />
            <span>Stop & Unload</span>
          </button>

          <span class="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <Play class="size-2.5 fill-current" />
            <span>Live Studio</span>
          </span>

          <Show when={props.stagePayload}>
            {(pl) => <span class="truncate text-xs font-semibold text-ink">{pl().title}</span>}
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-mute tabular-nums">
            {formatStreamTelemetry(props.telemetry)}
          </span>
          <Show when={runtimeReady()}>
            <button
              type="button"
              class="btn-icon px-2 py-0.5 text-xs"
              onClick={() => postSceneAndPlaySlice(true)}
              title="Unload current state and reload this slice"
            >
              <RefreshCw class="size-3" />
              <span class="max-sm:hidden">Reload Slice</span>
            </button>
          </Show>
          <button
            type="button"
            class="btn-icon px-2 py-0.5 text-xs text-accent"
            onClick={props.onOpenInputs}
          >
            <HardDrive class="size-3.5" />
            <span>Inputs</span>
          </button>
        </div>
      </div>

      {/* Main Canvas Area or Calm Onboarding Strip */}
      <div class="flex min-h-0 flex-1 flex-col items-center justify-center p-4">
        <Show
          when={canMountIframe() && runtimeUrl()}
          fallback={
            <div class="w-full max-w-2xl rounded-xl border border-line bg-panel p-5 shadow-lg sm:p-6">
              <div class="space-y-1">
                <h3 class="text-base font-bold text-ink">Play Live in Studio</h3>
                <p class="text-xs leading-relaxed text-mute sm:text-sm">
                  Attach your engine build + disc/assets (or connect a local bof3-studio-server)
                  to play this slice live, or stay in instant HD Video/Still Compare.
                </p>
              </div>

              {/* Input Readiness Checklist */}
              <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div
                  class="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
                  classList={{
                    "border-emerald-500/35 bg-emerald-500/10 text-emerald-300":
                      props.inputs.studioServer.kind === "connected",
                    "border-line bg-bg text-mute": props.inputs.studioServer.kind === "none",
                  }}
                >
                  <Show
                    when={props.inputs.studioServer.kind === "connected"}
                    fallback={<Server class="size-4 shrink-0" />}
                  >
                    <CheckCircle2 class="size-4 shrink-0" />
                  </Show>
                  <div class="min-w-0">
                    <div class="font-semibold text-ink">Studio Server</div>
                    <div class="truncate text-[11px]">
                      {props.inputs.studioServer.kind === "connected"
                        ? props.inputs.studioServer.label
                        : "Standalone fallback"}
                    </div>
                  </div>
                </div>

                <div
                  class="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
                  classList={{
                    "border-emerald-500/35 bg-emerald-500/10 text-emerald-300":
                      props.inputs.engine.kind !== "none",
                    "border-line bg-bg text-mute": props.inputs.engine.kind === "none",
                  }}
                >
                  <Show
                    when={props.inputs.engine.kind !== "none"}
                    fallback={<Cpu class="size-4 shrink-0" />}
                  >
                    <CheckCircle2 class="size-4 shrink-0" />
                  </Show>
                  <div class="min-w-0">
                    <div class="font-semibold text-ink">Engine Runtime</div>
                    <div class="truncate text-[11px]">
                      {props.inputs.engine.kind === "url" || props.inputs.engine.kind === "local"
                        ? props.inputs.engine.label
                        : "Not attached yet"}
                    </div>
                  </div>
                </div>

                <div
                  class="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
                  classList={{
                    "border-emerald-500/35 bg-emerald-500/10 text-emerald-300":
                      props.inputs.disc.kind !== "none",
                    "border-line bg-bg text-mute": props.inputs.disc.kind === "none",
                  }}
                >
                  <Show
                    when={props.inputs.disc.kind !== "none"}
                    fallback={<Disc3 class="size-4 shrink-0" />}
                  >
                    <CheckCircle2 class="size-4 shrink-0" />
                  </Show>
                  <div class="min-w-0">
                    <div class="font-semibold text-ink">Disc (Zero-Copy)</div>
                    <div class="truncate text-[11px]">
                      {props.inputs.disc.kind === "local"
                        ? props.inputs.disc.primaryName
                        : props.inputs.disc.kind === "url"
                          ? props.inputs.disc.label
                          : "Not attached yet"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Queued Slice Preview */}
              <Show when={playSlicePayload()}>
                {(slice) => (
                  <div class="mt-4 rounded-lg border border-line bg-bg p-3 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span class="font-semibold text-ink">Queued Play Slice</span>
                      <span class="font-mono text-accent">
                        {slice().sliceId} | preset={slice().preset}
                      </span>
                    </div>
                    <pre class="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-mute">
                      <code>{slice().cli}</code>
                    </pre>
                  </div>
                )}
              </Show>

              <div class="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  class="btn border-accent/70 bg-accent/15 text-xs text-accent"
                  onClick={props.onOpenInputs}
                >
                  <HardDrive class="size-3.5" />
                  <span>Open Studio Inputs</span>
                </button>
                <button
                  type="button"
                  class="btn text-xs"
                  onClick={stopAndUnload}
                >
                  <SlidersHorizontal class="size-3.5" />
                  <span>Stay in HD Compare</span>
                </button>
              </div>
            </div>
          }
        >
          {(src) => (
            <div class="relative flex h-[74vh] w-full flex-col overflow-hidden rounded-lg border border-line bg-[#05070b]">
              <iframe
                ref={iframeRef}
                src={src()}
                title="Live BOF3 Engine Runtime"
                sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                allow="autoplay; gamepad; fullscreen"
                class="h-full w-full border-0"
              />
              <Show when={!runtimeReady()}>
                <div class="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/82 px-3 py-1 text-[11px] text-white">
                  {statusLabel()}
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </section>
  );
}
