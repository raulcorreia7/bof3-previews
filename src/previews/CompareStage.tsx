import {
  Clock,
  Columns2,
  Copy,
  Diff,
  Film,
  FlipHorizontal2,
  Image as ImageIcon,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { ABVideoSyncController, type ActiveSyncMode } from "./abVideoSync.ts";
import { buildCanonicalMediaUrl } from "./share.ts";
import { copyToClipboard } from "./toast.tsx";
import { clampSplit, formatTimestamp } from "./urlState.ts";
import { cleanDisplayTitle, isVideoUrl } from "./workbench.ts";

export type CompareStageView = "wipe" | "side" | "blink" | "after" | "before" | "diff";
export type CompareMediaFormat = "video" | "gif" | "stills";

export interface StageMediaInfo {
  width: number;
  height: number;
  duration?: number;
}

const PLAYBACK_SPEEDS = [0.5, 1, 2] as const;
const DIFF_GAINS = [1, 4, 8] as const;

export interface CompareStageProps {
  title: string;
  // Stills (paired or single board)
  beforeImgSrc?: string;
  afterImgSrc?: string;
  stillImgSrc?: string;
  // Video & GIF
  beforeVideoSrc?: string;
  afterVideoSrc?: string;
  videoSrc?: string;
  posterSrc?: string;
  gifSrc?: string;
  beforeLabel?: string;
  afterLabel?: string;
  duration?: number;
  hasAudio?: boolean;
  audioNote?: string;
  pixel?: boolean;
  autoplayInView?: boolean;
  initialTime?: number | null;
  initialFormat?: CompareMediaFormat;
  initialView?: CompareStageView;
  view?: CompareStageView;
  onViewChange?: (view: CompareStageView) => void;
  onMediaInfo?: (info: StageMediaInfo) => void;
  onExpand?: (currentTime: number, currentView?: CompareStageView) => void;
  onCopyTimestamp?: (currentTime: number) => void;
}

/**
 * Unified Studio comparison stage: handles paired stills, single high-res boards,
 * and lockstep dual-video / GIF playback with Wipe, Side-by-Side, instant Blink (Space/J),
 * Before/After, and Pixel Diff modes.
 */
export function CompareStage(props: CompareStageProps) {
  const effectiveVideoSrc = createMemo(() =>
    isVideoUrl(props.videoSrc) ? props.videoSrc : undefined,
  );
  const effectiveSingleStill = createMemo(() => {
    if (props.stillImgSrc) return props.stillImgSrc;
    if (props.videoSrc && !isVideoUrl(props.videoSrc)) return props.videoSrc;
    return undefined;
  });

  const hasPairedStills = createMemo(() => Boolean(props.beforeImgSrc && props.afterImgSrc));
  const hasSingleStill = createMemo(() => !hasPairedStills() && Boolean(effectiveSingleStill()));
  const hasStills = createMemo(() => hasPairedStills() || hasSingleStill());
  const hasPairedVideos = createMemo(() => Boolean(props.beforeVideoSrc && props.afterVideoSrc));
  const hasVideo = createMemo(() => hasPairedVideos() || Boolean(effectiveVideoSrc()));
  const hasGif = createMemo(() => Boolean(props.gifSrc));

  const availableFormats = createMemo<CompareMediaFormat[]>(() => {
    const out: CompareMediaFormat[] = [];
    if (hasVideo()) out.push("video");
    if (hasGif()) out.push("gif");
    if (hasStills()) out.push("stills");
    return out;
  });

  const defaultFormat = (): CompareMediaFormat => {
    const avail = availableFormats();
    if (props.initialFormat && avail.includes(props.initialFormat)) return props.initialFormat;
    return avail[0] ?? "stills";
  };

  const defaultView = (): CompareStageView => {
    if (props.initialView) return props.initialView;
    return hasPairedVideos() ? "side" : "wipe";
  };

  const [format, setFormat] = createSignal<CompareMediaFormat>(defaultFormat());
  const [internalView, setInternalView] = createSignal<CompareStageView>(defaultView());
  const [blinkBefore, setBlinkBefore] = createSignal(false);
  const [split, setSplit] = createSignal(50);
  const [dragging, setDragging] = createSignal(false);
  const [hoverScrub, setHoverScrub] = createSignal(false);
  const [diffGain, setDiffGain] = createSignal<number>(4);

  // Video transport state
  const [playing, setPlaying] = createSignal(false);
  const [showBuffering, setShowBuffering] = createSignal(false);
  const [looping, setLooping] = createSignal(true);
  const [muted, setMuted] = createSignal(true);
  const [volume, setVolume] = createSignal(0.65);
  const [speed, setSpeed] = createSignal<number>(1);
  const [currentTime, setCurrentTime] = createSignal(props.initialTime ?? 0);
  const [duration, setDuration] = createSignal(props.duration ?? 5);
  const [gifReplayKey, setGifReplayKey] = createSignal(0);

  let rootRef: HTMLDivElement | undefined;
  let wipeRef: HTMLDivElement | undefined;
  let beforeVideoRef: HTMLVideoElement | undefined;
  let afterVideoRef: HTMLVideoElement | undefined;
  let scrubberRef: HTMLDivElement | undefined;
  let downX = 0;
  let downY = 0;

  const syncController = new ABVideoSyncController({
    onStateChange: (state) => {
      setPlaying(state.wantPlaying);
      setShowBuffering(state.showBuffering);
    },
  });

  const view = () => props.view ?? internalView();
  const setView = (next: CompareStageView) => {
    setInternalView(next);
    props.onViewChange?.(next);
  };

  // A new capture owns a fresh timeline. Changing its layout keeps the same media elements.
  const mediaKey = createMemo(() => JSON.stringify([
    props.beforeImgSrc, props.afterImgSrc, effectiveSingleStill(),
    props.beforeVideoSrc, props.afterVideoSrc, effectiveVideoSrc(), props.gifSrc,
  ]));
  createEffect(on(mediaKey, () => {
    const next = defaultFormat();
    setFormat(next);
    setBlinkBefore(false);
    setCurrentTime(props.initialTime ?? 0);
    setDuration(props.duration ?? 5);
    syncController.resetForSourceChange();
    if (!props.view) setInternalView(defaultView());
    else if (next === "video" && props.view === "diff") {
      setView(hasPairedVideos() ? "side" : "after");
    }
  }));

  const displayTitle = () => cleanDisplayTitle(props.title);
  const beforeLabel = () => props.beforeLabel ?? "Before";
  const afterLabel = () => props.afterLabel ?? "After";
  const isVideoFormat = () => format() === "video" && hasVideo();
  const isDualVideo = () => isVideoFormat() && hasPairedVideos();
  const canCompare = () =>
    (isVideoFormat() && hasPairedVideos()) || (format() === "stills" && hasPairedStills());

  const reportImageDims = (img: HTMLImageElement) => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      props.onMediaInfo?.({ width: img.naturalWidth, height: img.naturalHeight });
    }
  };

  const reportVideoDims = (video: HTMLVideoElement) => {
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const dur =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : props.duration;
      props.onMediaInfo?.({
        width: video.videoWidth,
        height: video.videoHeight,
        duration: dur,
      });
    }
  };

  const activeSyncMode = createMemo<ActiveSyncMode>(() => {
    if (!hasPairedVideos()) return "after";
    const v = view();
    if (v === "before") return "before";
    if (v === "after") return "after";
    return "dual";
  });

  // Sync playbackRate, loop, mute/volume (before always muted to avoid echo)
  createEffect(() => {
    const rate = speed();
    const lp = looping();
    const m = muted();
    const vol = volume();
    const v = view();
    const hideAfter = hasPairedVideos() && v === "before";
    syncController.setBaseRate(rate);
    if (beforeVideoRef) {
      beforeVideoRef.loop = lp;
      beforeVideoRef.muted = true;
    }
    if (afterVideoRef) {
      afterVideoRef.loop = lp;
      afterVideoRef.muted = hideAfter ? true : m;
      afterVideoRef.volume = vol;
    }
  });

  // Keep sync mode updated without tearing down the rAF loop on view switches
  createEffect(() => {
    if (!isVideoFormat()) return;
    syncController.setMode(activeSyncMode());
  });

  // Attach persistent video elements & coordinate dual-stream sync in rAF
  createEffect(() => {
    if (!isVideoFormat()) {
      syncController.requestPause();
      syncController.attach(null, null);
      return;
    }
    const paired = hasPairedVideos();
    syncController.attach(paired ? (beforeVideoRef ?? null) : null, afterVideoRef ?? null);

    let rafId = 0;
    const tick = () => {
      syncController.attach(paired ? (beforeVideoRef ?? null) : null, afterVideoRef ?? null);
      syncController.step();
      setCurrentTime(syncController.getCurrentTime());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    onCleanup(() => {
      window.cancelAnimationFrame(rafId);
      syncController.requestPause();
    });
  });

  // Detached players must release pending range requests, including on slow connections.
  onCleanup(() => {
    syncController.requestPause();
    syncController.attach(null, null);
    for (const clip of [beforeVideoRef, afterVideoRef]) {
      if (!clip) continue;
      clip.removeAttribute("src");
      clip.load();
    }
  });

  // IntersectionObserver autoplay when in view
  createEffect(() => {
    const auto = props.autoplayInView;
    const el = rootRef;
    const vFmt = isVideoFormat();
    if (!el || !vFmt) return;
    if (!auto) {
      syncController.requestPause();
      return;
    }
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible) {
          syncController.requestPlay();
        } else {
          syncController.requestPause();
        }
      },
      { threshold: 0.25 },
    );
    obs.observe(el);
    onCleanup(() => obs.disconnect());
  });

  const playAll = () => {
    if (!isVideoFormat()) return;
    syncController.requestPlay();
  };

  const pauseAll = () => {
    syncController.requestPause();
  };

  const togglePlay = () => {
    if (!isVideoFormat()) return;
    if (syncController.getState().wantPlaying) pauseAll();
    else playAll();
  };

  const triggerBlink = () => {
    if (!canCompare()) return;
    if (view() !== "blink") {
      setView("blink");
      setBlinkBefore(true);
    } else {
      setBlinkBefore((b) => !b);
    }
  };

  const seekAll = (sec: number) => {
    const d = duration() || 1;
    const clamped = Math.min(Math.max(0, sec), d);
    setCurrentTime(clamped);
    syncController.seek(clamped);
  };

  const stepFrame = (delta: number) => {
    pauseAll();
    seekAll(currentTime() + delta / 30);
  };

  const replayAll = () => {
    if (format() === "gif") {
      setGifReplayKey((k) => k + 1);
      return;
    }
    seekAll(0);
    playAll();
  };

  const toggleSound = () => {
    const next = !muted();
    setMuted(next);
    if (afterVideoRef) {
      afterVideoRef.muted = next;
      afterVideoRef.volume = volume();
      if (!next && afterVideoRef.paused) playAll();
    }
  };

  // Global Space/J instant Blink + frame stepping when viewport is active and no dialog/input owns focus
  onMount(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target instanceof Element ? e.target : null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if ((e.key === "j" || e.key === "J") && canCompare()) {
        e.preventDefault();
        triggerBlink();
      } else if (e.key === " " && tag !== "button" && tag !== "a") {
        if (format() === "stills" && hasPairedStills()) {
          e.preventDefault();
          triggerBlink();
        } else if (isVideoFormat()) {
          e.preventDefault();
          togglePlay();
        }
      } else if (e.key === "," && isVideoFormat()) {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === "." && isVideoFormat()) {
        e.preventDefault();
        stepFrame(1);
      } else if ((e.key === "h" || e.key === "H") && canCompare() && view() === "wipe") {
        e.preventDefault();
        setHoverScrub((v) => !v);
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onGlobalKeyDown));
  });

  // Pointer-captured wipe drag
  const updateSplitFromClientX = (clientX: number) => {
    const el = wipeRef;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(clampSplit(Math.round(pct * 10) / 10));
  };

  const onWipePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    downX = e.clientX;
    downY = e.clientY;
    setDragging(true);
    updateSplitFromClientX(e.clientX);
  };

  const onWipePointerMove = (e: PointerEvent) => {
    if (dragging()) {
      updateSplitFromClientX(e.clientX);
    } else if (hoverScrub() && e.pointerType === "mouse") {
      updateSplitFromClientX(e.clientX);
    }
  };

  const onWipePointerUp = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLDivElement;
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 5) {
      updateSplitFromClientX(e.clientX);
    }
    setDragging(false);
  };

  // Pointer-captured timeline scrubber
  const seekFromScrubX = (clientX: number) => {
    const el = scrubberRef;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    seekAll(frac * (duration() || 1));
  };

  const progressPct = () => {
    const d = duration();
    return d > 0 ? Math.min(100, Math.max(0, (currentTime() / d) * 100)) : 0;
  };

  const onStaticMediaPointerDown = (e: PointerEvent) => {
    if (!props.onExpand) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    downX = e.clientX;
    downY = e.clientY;
  };

  const onStaticMediaPointerUp = (e: PointerEvent) => {
    if (!props.onExpand) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 5) {
      props.onExpand(currentTime(), view());
    }
  };

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      data-sync-compare={isDualVideo() ? "true" : undefined}
      class="flex min-w-0 flex-col gap-2 outline-none"
    >
      {/* Compact Studio Viewport Control Strip: Clickable Scene Title + Mode & Format Controls */}
      <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <Show
            when={props.onExpand}
            fallback={
              <h3 class="truncate text-sm font-semibold text-ink">{displayTitle()}</h3>
            }
          >
            <button
              type="button"
              onClick={() => props.onExpand?.(currentTime(), view())}
              class="group inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 text-left text-sm font-semibold text-ink transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              title="Open fullscreen lightbox"
            >
              <span class="truncate">{displayTitle()}</span>
              <Maximize2 class="size-3.5 shrink-0 text-mute transition-colors group-hover:text-accent" />
            </button>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          {/* Format switcher (only if multiple formats exist) */}
          <Show when={availableFormats().length > 1}>
            <div
              class="inline-flex items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5"
              role="tablist"
              aria-label="Media format"
            >
              <Show when={hasVideo()}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={format() === "video"}
                  onClick={() => setFormat("video")}
                  class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                  classList={{ "bg-accent/18 text-accent font-semibold": format() === "video" }}
                >
                  <Film class="size-3.5" />
                  <span>Video</span>
                </button>
              </Show>
              <Show when={hasGif()}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={format() === "gif"}
                  onClick={() => setFormat("gif")}
                  class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                  classList={{ "bg-accent/18 text-accent font-semibold": format() === "gif" }}
                >
                  <Sparkles class="size-3.5" />
                  <span>GIF</span>
                </button>
              </Show>
              <Show when={hasStills()}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={format() === "stills"}
                  onClick={() => setFormat("stills")}
                  class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                  classList={{ "bg-accent/18 text-accent font-semibold": format() === "stills" }}
                >
                  <ImageIcon class="size-3.5" />
                  <span>Stills</span>
                </button>
              </Show>
            </div>
          </Show>

          {/* Comparison mode pills: Wipe | Side-by-Side | Blink | After | Before | Diff */}
          <Show when={canCompare()}>
            <div
              class="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5"
              role="group"
              aria-label="Comparison view"
            >
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                aria-pressed={view() === "wipe"}
                onClick={() => setView("wipe")}
              >
                <SlidersHorizontal class="size-3.5" />
                <span>Wipe</span>
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                aria-pressed={view() === "side"}
                onClick={() => setView("side")}
              >
                <Columns2 class="size-3.5" />
                <span>Side-by-Side</span>
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                aria-pressed={view() === "blink"}
                onClick={triggerBlink}
                title="Instant Before/After Blink (Space / J)"
              >
                <FlipHorizontal2 class="size-3.5" />
                <span>Blink</span>
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs max-sm:hidden"
                aria-pressed={view() === "after"}
                onClick={() => setView("after")}
              >
                <span>After</span>
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs max-sm:hidden"
                aria-pressed={view() === "before"}
                onClick={() => setView("before")}
              >
                <span>Before</span>
              </button>
              <Show when={format() === "stills"}>
                <button
                  type="button"
                  class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
                  aria-pressed={view() === "diff"}
                  onClick={() => setView("diff")}
                >
                  <Diff class="size-3.5" />
                  <span>Diff</span>
                </button>
              </Show>
            </div>
          </Show>

          <Show when={canCompare() && view() === "wipe"}>
            <button
              type="button"
              class="btn-icon text-xs"
              aria-pressed={hoverScrub()}
              onClick={() => setHoverScrub((v) => !v)}
              title="Move cursor to scrub (H)"
            >
              <MousePointer2 class="size-3.5" />
              <span class="max-md:hidden">Hover</span>
            </button>
          </Show>

          <Show when={format() === "stills" && view() === "diff"}>
            <For each={DIFF_GAINS}>
              {(g) => (
                <button
                  type="button"
                  class="btn-icon px-1.5 py-0.5 text-[11px] tabular-nums"
                  aria-pressed={diffGain() === g}
                  onClick={() => setDiffGain(g)}
                >
                  {g}x
                </button>
              )}
            </For>
          </Show>

          <Show when={isVideoFormat()}>
            <div
              class="hidden items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5 sm:inline-flex"
              role="group"
              aria-label="Frame step and speed"
            >
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-1.5 py-0.5 text-xs"
                onClick={() => stepFrame(-1)}
                aria-label="Previous frame"
                title="Previous frame (,)"
              >
                <SkipBack class="size-3.5" />
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-1.5 py-0.5 text-xs"
                onClick={() => stepFrame(1)}
                aria-label="Next frame"
                title="Next frame (.)"
              >
                <SkipForward class="size-3.5" />
              </button>
              <For each={PLAYBACK_SPEEDS}>
                {(rate) => (
                  <button
                    type="button"
                    class="btn-icon rounded-md border-0 px-1.5 py-0.5 text-[11px] tabular-nums"
                    aria-pressed={speed() === rate}
                    onClick={() => setSpeed(rate)}
                    title={`Playback speed ${rate}x`}
                  >
                    {rate}x
                  </button>
                )}
              </For>
            </div>
          </Show>

          <Show when={isVideoFormat() && props.hasAudio === true}>
            <button
              type="button"
              class="btn-icon text-xs"
              classList={{ "border-accent/70 bg-accent/16 text-accent": !muted() }}
              aria-pressed={!muted()}
              onClick={toggleSound}
              title={muted() ? "Unmute engine audio" : "Mute engine audio"}
            >
              <Show when={muted()} fallback={<Volume2 class="size-3.5" />}>
                <VolumeX class="size-3.5" />
              </Show>
              <span class="eq-bars" classList={{ "eq-bars-muted": muted() }} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span class="max-sm:hidden">{muted() ? "Engine audio" : "On"}</span>
            </button>
          </Show>

          {/* 1-click Discord-playable direct media copy */}
          <Show when={isVideoFormat() && (props.afterVideoSrc ?? effectiveVideoSrc())}>
            {(src) => (
              <button
                type="button"
                class="btn-icon text-xs"
                onClick={() =>
                  void copyToClipboard(
                    buildCanonicalMediaUrl(src()),
                    "Video URL (.mp4) copied for Discord",
                  )
                }
                title="Copy Video URL (.mp4, plays in Discord)"
              >
                <Copy class="size-3.5" />
                <span class="max-md:hidden">.mp4</span>
              </button>
            )}
          </Show>

          <Show when={props.gifSrc}>
            {(gif) => (
              <button
                type="button"
                class="btn-icon text-xs"
                onClick={() =>
                  void copyToClipboard(
                    buildCanonicalMediaUrl(gif()),
                    "GIF URL (.gif) copied for Discord",
                  )
                }
                title="Copy GIF URL (.gif, auto-plays in Discord)"
              >
                <Sparkles class="size-3.5" />
                <span class="max-md:hidden">.gif</span>
              </button>
            )}
          </Show>

          <Show when={format() === "stills" && (props.afterImgSrc ?? effectiveSingleStill())}>
            {(img) => (
              <button
                type="button"
                class="btn-icon text-xs"
                onClick={() =>
                  void copyToClipboard(
                    buildCanonicalMediaUrl(img()),
                    "Image URL (.webp) copied",
                  )
                }
                title="Copy Image URL (.webp)"
              >
                <Copy class="size-3.5" />
                <span class="max-md:hidden">.webp</span>
              </button>
            )}
          </Show>

          <Show when={props.onCopyTimestamp && isVideoFormat()}>
            <button
              type="button"
              class="btn-icon text-xs"
              onClick={() => props.onCopyTimestamp?.(currentTime())}
              title={`Copy link at ${formatTimestamp(currentTime())}`}
            >
              <Clock class="size-3.5" />
              <span class="tabular-nums max-sm:hidden">{formatTimestamp(currentTime())}</span>
            </button>
          </Show>

          <Show when={props.onExpand}>
            <button
              type="button"
              class="btn-icon text-xs"
              onClick={() => props.onExpand?.(currentTime(), view())}
              title="Open fullscreen lightbox"
              aria-label={`Expand ${displayTitle()}`}
            >
              <Maximize2 class="size-3.5" />
              <span class="max-sm:hidden">Lightbox</span>
            </button>
          </Show>
        </div>
      </div>

      {/* GIF FORMAT */}
      <Show when={format() === "gif" && props.gifSrc}>
        <div
          onPointerDown={onStaticMediaPointerDown}
          onPointerUp={onStaticMediaPointerUp}
          class="relative aspect-video w-full overflow-hidden rounded-lg border border-line bg-[#05070b] select-none"
          classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
        >
          <For each={[gifReplayKey()]}>
            {() => (
              <img
                src={props.gifSrc}
                alt={`${displayTitle()} animated GIF`}
                onLoad={(e) => reportImageDims(e.currentTarget)}
                class="block h-full w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
            )}
          </For>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              replayAll();
            }}
            class="btn-icon absolute right-2.5 bottom-2.5 bg-black/75 text-white"
            title="Restart GIF"
          >
            <RotateCcw class="size-3.5" />
            <span>Replay</span>
          </button>
        </div>
      </Show>

      {/* VIDEO FORMAT: Persistent <video> elements across side / wipe / blink / before / after */}
      <Show when={isVideoFormat()}>
        {(() => {
          const isWipe = () => hasPairedVideos() && view() === "wipe";
          const isBlink = () => hasPairedVideos() && view() === "blink";
          const isSide = () => hasPairedVideos() && view() === "side";
          const isStackedOverlay = () => isWipe() || isBlink();
          const hideBeforePane = () => hasPairedVideos() && view() === "after";
          const hideAfterPane = () => hasPairedVideos() && view() === "before";

          return (
            <div
              ref={wipeRef}
              role={isWipe() ? "slider" : undefined}
              tabIndex={isWipe() ? 0 : undefined}
              aria-label={
                isWipe()
                  ? `Live wipe ${displayTitle()}: ${beforeLabel()} versus ${afterLabel()}`
                  : undefined
              }
              aria-valuemin={isWipe() ? 0 : undefined}
              aria-valuemax={isWipe() ? 100 : undefined}
              aria-valuenow={isWipe() ? Math.round(split()) : undefined}
              data-dragging={isWipe() ? (dragging() ? "true" : "false") : undefined}
              data-split={isWipe() ? Math.round(split()) : undefined}
              title={isBlink() ? "Click or press J to blink Before/After" : undefined}
              onPointerDown={(e) => {
                if (isWipe()) onWipePointerDown(e);
              }}
              onPointerMove={(e) => {
                if (isWipe()) onWipePointerMove(e);
              }}
              onPointerUp={(e) => {
                if (isWipe()) onWipePointerUp(e);
              }}
              onPointerCancel={(e) => {
                if (isWipe()) onWipePointerUp(e);
              }}
              onClick={() => {
                if (isBlink()) setBlinkBefore((b) => !b);
              }}
              onDblClick={() => {
                if (isWipe()) setSplit(50);
                else if (isBlink()) props.onExpand?.(currentTime(), "blink");
              }}
              onKeyDown={(e) => {
                if (!isWipe()) return;
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setSplit((v) => clampSplit(v - 5));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setSplit((v) => clampSplit(v + 5));
                }
              }}
              class="relative w-full"
              classList={{
                "grid gap-2 grid-cols-1 md:grid-cols-2": isSide(),
                "grid grid-cols-1": !isSide() && !isStackedOverlay(),
                "bof3-wipe-stage aspect-video overflow-hidden rounded-lg border border-line bg-[#05070b]":
                  isWipe(),
                "aspect-video cursor-pointer overflow-hidden rounded-lg border border-line bg-[#05070b] select-none":
                  isBlink(),
              }}
            >
              {/* Persistent (A) Before Video Pane */}
              <Show when={hasPairedVideos()}>
                <div
                  classList={{
                    hidden: hideBeforePane(),
                    "relative aspect-video w-full overflow-hidden rounded-lg border border-line bg-[#05070b]":
                      !isStackedOverlay() && !hideBeforePane(),
                    "pointer-events-none absolute inset-0 h-full w-full": isStackedOverlay(),
                    "opacity-0": isBlink() && !blinkBefore(),
                  }}
                >
                  <video
                    ref={beforeVideoRef}
                    src={props.beforeVideoSrc}
                    poster={props.posterSrc}
                    loop={looping()}
                    muted={true}
                    playsinline
                    preload={props.autoplayInView === false ? "none" : "auto"}
                    class="block h-full w-full object-contain"
                    classList={{
                      "cursor-pointer": !isStackedOverlay(),
                      "pointer-events-none": isStackedOverlay(),
                    }}
                    onClick={() => {
                      if (!isStackedOverlay()) togglePlay();
                    }}
                    onWaiting={() => syncController.handleMediaEvent("before", "waiting")}
                    onStalled={() => syncController.handleMediaEvent("before", "stalled")}
                    onCanPlay={() => syncController.handleMediaEvent("before", "canplay")}
                    onCanPlayThrough={() =>
                      syncController.handleMediaEvent("before", "canplaythrough")
                    }
                    onPlaying={() => syncController.handleMediaEvent("before", "playing")}
                    onEnded={() => {
                      if (!looping()) syncController.requestPause();
                    }}
                    onLoadedMetadata={(e) => {
                      if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                        setDuration(e.currentTarget.duration);
                      }
                      reportVideoDims(e.currentTarget);
                      e.currentTarget.playbackRate = speed();
                      if (currentTime() > 0) {
                        try {
                          e.currentTarget.currentTime = currentTime();
                        } catch {
                          /* ignore */
                        }
                      }
                    }}
                  />
                  <Show when={!isStackedOverlay()}>
                    <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                      {beforeLabel()}
                    </span>
                  </Show>
                </div>
              </Show>

              {/* Persistent (B) After / Primary Video Pane */}
              <div
                classList={{
                  hidden: hideAfterPane(),
                  "relative aspect-video w-full overflow-hidden rounded-lg border border-line bg-[#05070b]":
                    !isStackedOverlay() && !hideAfterPane(),
                  "pointer-events-none absolute inset-0 h-full w-full": isStackedOverlay(),
                  "opacity-0": isBlink() && blinkBefore(),
                }}
                style={isWipe() ? { "clip-path": `inset(0 0 0 ${split()}%)` } : undefined}
              >
                <video
                  ref={afterVideoRef}
                  src={props.afterVideoSrc ?? effectiveVideoSrc()}
                  poster={props.posterSrc}
                  loop={looping()}
                  muted={muted()}
                  playsinline
                  preload={props.autoplayInView === false ? "none" : "auto"}
                  class="block h-full w-full object-contain"
                  classList={{
                    "cursor-pointer": !isStackedOverlay(),
                    "pointer-events-none": isStackedOverlay(),
                  }}
                  onClick={() => {
                    if (!isStackedOverlay()) togglePlay();
                  }}
                  onWaiting={() => syncController.handleMediaEvent("after", "waiting")}
                  onStalled={() => syncController.handleMediaEvent("after", "stalled")}
                  onCanPlay={() => syncController.handleMediaEvent("after", "canplay")}
                  onCanPlayThrough={() =>
                    syncController.handleMediaEvent("after", "canplaythrough")
                  }
                  onPlaying={() => syncController.handleMediaEvent("after", "playing")}
                  onEnded={() => {
                    if (!looping()) syncController.requestPause();
                  }}
                  onVolumeChange={(e) => {
                    if (!(hasPairedVideos() && view() === "before")) {
                      setMuted(e.currentTarget.muted);
                      setVolume(e.currentTarget.volume);
                    }
                  }}
                  onLoadedMetadata={(e) => {
                    if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                      setDuration(e.currentTarget.duration);
                    }
                    reportVideoDims(e.currentTarget);
                    e.currentTarget.playbackRate = speed();
                    e.currentTarget.volume = volume();
                    if (currentTime() > 0) {
                      try {
                        e.currentTarget.currentTime = currentTime();
                      } catch {
                        /* ignore */
                      }
                    }
                  }}
                  onTimeUpdate={(e) => {
                    if (!hasPairedVideos()) setCurrentTime(e.currentTarget.currentTime);
                  }}
                />
                <Show when={hasPairedVideos() && !isStackedOverlay()}>
                  <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent backdrop-blur-xs">
                    {afterLabel()}
                  </span>
                </Show>
              </div>

              {/* Wipe Overlay Chrome */}
              <Show when={isWipe()}>
                <div class="bof3-wipe-line z-10" style={{ left: `${split()}%` }} />
                <div
                  class="bof3-handle pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${split()}%` }}
                  aria-hidden="true"
                >
                  <MoveHorizontal class="size-4" />
                </div>
                <span
                  class="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white transition-opacity duration-150"
                  classList={{ "opacity-25": dragging() }}
                >
                  {beforeLabel()}
                </span>
                <span
                  class="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent transition-opacity duration-150"
                  classList={{ "opacity-25": dragging() }}
                >
                  {afterLabel()}
                </span>
              </Show>

              {/* Blink Overlay Badge */}
              <Show when={isBlink()}>
                <span class="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {blinkBefore() ? beforeLabel() : afterLabel()} (Click or J to blink)
                </span>
              </Show>

              {/* Calm Buffering Indicator (only shown when dual-stream barrier waits > 250ms) */}
              <Show when={showBuffering()}>
                <div
                  role="status"
                  aria-live="polite"
                  class="pointer-events-none absolute right-2.5 bottom-2.5 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-xs"
                >
                  <span class="size-2 animate-pulse rounded-full bg-accent" />
                  <span>Buffering...</span>
                </div>
              </Show>
            </div>
          );
        })()}

        {/* Shared Video Transport Bar (2 clean rows on phones, 1 crisp row on desktop) */}
        <div class="flex flex-col gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 text-xs sm:flex-row sm:items-center sm:justify-between sm:py-1.5">
          <div class="flex min-w-0 flex-wrap items-center gap-1.5 sm:flex-1 sm:flex-nowrap">
            <div class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                class="btn-icon px-2"
                onClick={togglePlay}
                aria-label={playing() ? "Pause" : "Play"}
                title="Play / Pause (Space)"
              >
                <Show when={playing()} fallback={<Play class="size-3.5" />}>
                  <Pause class="size-3.5" />
                </Show>
              </button>
              <button
                type="button"
                class="btn-icon px-1.5"
                onClick={() => stepFrame(-1)}
                aria-label="Previous frame"
                title="Previous frame (,)"
              >
                <SkipBack class="size-3.5" />
              </button>
              <button
                type="button"
                class="btn-icon px-1.5"
                onClick={() => stepFrame(1)}
                aria-label="Next frame"
                title="Next frame (.)"
              >
                <SkipForward class="size-3.5" />
              </button>
              <button
                type="button"
                class="btn-icon px-1.5"
                onClick={replayAll}
                aria-label="Replay"
                title="Replay"
              >
                <RotateCcw class="size-3.5" />
              </button>
            </div>

            <div class="flex w-full min-w-0 items-center gap-2 sm:flex-1">
              <div
                ref={scrubberRef}
                role="slider"
                aria-label={`Timeline for ${displayTitle()}`}
                aria-valuemin={0}
                aria-valuemax={Number(duration().toFixed(2))}
                aria-valuenow={Number(currentTime().toFixed(2))}
                onPointerDown={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
                  seekFromScrubX(e.clientX);
                }}
                onPointerMove={(e) => {
                  const el = e.currentTarget as HTMLDivElement;
                  if (e.buttons === 1 || el.hasPointerCapture?.(e.pointerId)) {
                    seekFromScrubX(e.clientX);
                  }
                }}
                onPointerUp={(e) => {
                  const el = e.currentTarget as HTMLDivElement;
                  if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
                }}
                class="relative mx-1 flex h-8 min-w-[4rem] flex-1 cursor-pointer touch-none items-center select-none sm:h-7"
              >
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-track">
                  <div class="h-full rounded-full bg-accent" style={{ width: `${progressPct()}%` }} />
                </div>
                <div
                  class="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-accent shadow-md"
                  style={{ left: `${progressPct()}%` }}
                />
              </div>

              <span class="shrink-0 font-mono text-[11px] text-mute tabular-nums">
                {formatTimestamp(currentTime())} / {formatTimestamp(duration())}
              </span>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-1 sm:shrink-0 sm:justify-end">
            <button
              type="button"
              class="btn-icon px-1.5 py-0.5 text-[11px]"
              aria-pressed={looping()}
              onClick={() => setLooping((v) => !v)}
              title="Toggle loop"
            >
              <Repeat class="size-3" />
              <span>{looping() ? "Loop" : "Once"}</span>
            </button>
            <div class="flex items-center gap-0.5" role="group" aria-label="Speed">
              <For each={PLAYBACK_SPEEDS}>
                {(rate) => (
                  <button
                    type="button"
                    class="btn-icon px-1.5 py-0.5 text-[11px] tabular-nums"
                    aria-pressed={speed() === rate}
                    onClick={() => setSpeed(rate)}
                  >
                    {rate}x
                  </button>
                )}
              </For>
            </div>
          </div>
        </div>
      </Show>

      {/* SINGLE STILL BOARD FORMAT (e.g. comparison.webp overview or single still capture) */}
      <Show when={format() === "stills" && hasSingleStill() && effectiveSingleStill()}>
        {(src) => (
          <div
            onPointerDown={onStaticMediaPointerDown}
            onPointerUp={onStaticMediaPointerUp}
            class="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-[#05070b] select-none"
            classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
          >
            <img
              src={src()}
              alt={displayTitle()}
              onLoad={(e) => reportImageDims(e.currentTarget)}
              class="block max-h-[70vh] w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              draggable={false}
            />
          </div>
        )}
      </Show>

      {/* PAIRED STILLS FORMAT */}
      <Show when={format() === "stills" && hasPairedStills()}>
        <Show when={view() === "wipe"}>
          <div
            ref={wipeRef}
            role="slider"
            tabIndex={0}
            aria-label={`Compare ${displayTitle()}: ${beforeLabel()} versus ${afterLabel()}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(split())}
            data-dragging={dragging() ? "true" : "false"}
            data-split={Math.round(split())}
            onPointerDown={onWipePointerDown}
            onPointerMove={onWipePointerMove}
            onPointerUp={onWipePointerUp}
            onPointerCancel={onWipePointerUp}
            onDblClick={() => setSplit(50)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setSplit((v) => clampSplit(v - 5));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setSplit((v) => clampSplit(v + 5));
              }
            }}
            class="bof3-wipe-stage relative w-full overflow-hidden rounded-lg border border-line bg-[#05070b]"
          >
            <img
              src={props.beforeImgSrc}
              alt={`${displayTitle()} (${beforeLabel()})`}
              onLoad={(e) => reportImageDims(e.currentTarget)}
              class="pointer-events-none block max-h-[70vh] w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              draggable={false}
            />
            <img
              src={props.afterImgSrc}
              alt={`${displayTitle()} (${afterLabel()})`}
              class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              style={{ "clip-path": `inset(0 0 0 ${split()}%)` }}
              draggable={false}
            />
            <div class="bof3-wipe-line z-10" style={{ left: `${split()}%` }} />
            <div
              class="bof3-handle pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${split()}%` }}
              aria-hidden="true"
            >
              <MoveHorizontal class="size-4" />
            </div>
            <span
              class="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white transition-opacity duration-150"
              classList={{ "opacity-25": dragging() }}
            >
              {beforeLabel()}
            </span>
            <span
              class="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent transition-opacity duration-150"
              classList={{ "opacity-25": dragging() }}
            >
              {afterLabel()}
            </span>
          </div>
        </Show>

        <Show when={view() === "side"}>
          <div
            onPointerDown={onStaticMediaPointerDown}
            onPointerUp={onStaticMediaPointerUp}
            class="grid grid-cols-1 gap-2 select-none md:grid-cols-2"
            classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
          >
            <div class="relative overflow-hidden rounded-lg border border-line bg-[#05070b]">
              <img
                src={props.beforeImgSrc}
                alt={`${displayTitle()} (${beforeLabel()})`}
                onLoad={(e) => reportImageDims(e.currentTarget)}
                class="block max-h-[68vh] w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white">
                {beforeLabel()}
              </span>
            </div>
            <div class="relative overflow-hidden rounded-lg border border-line bg-[#05070b]">
              <img
                src={props.afterImgSrc}
                alt={`${displayTitle()} (${afterLabel()})`}
                class="block max-h-[68vh] w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent">
                {afterLabel()}
              </span>
            </div>
          </div>
        </Show>

        <Show when={view() === "blink"}>
          <div
            onClick={() => setBlinkBefore((b) => !b)}
            onDblClick={() => props.onExpand?.(currentTime(), "blink")}
            class="relative cursor-pointer overflow-hidden rounded-lg border border-line bg-[#05070b] select-none"
            title="Click or press Space / J to blink Before/After"
          >
            <img
              src={blinkBefore() ? props.beforeImgSrc : props.afterImgSrc}
              alt={`${displayTitle()} (${blinkBefore() ? beforeLabel() : afterLabel()})`}
              onLoad={(e) => reportImageDims(e.currentTarget)}
              class="block max-h-[70vh] w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              draggable={false}
            />
            <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-semibold text-white">
              {blinkBefore() ? beforeLabel() : afterLabel()} (Space / J / Click)
            </span>
          </div>
        </Show>

        <Show when={view() === "before" || view() === "after"}>
          <div
            onPointerDown={onStaticMediaPointerDown}
            onPointerUp={onStaticMediaPointerUp}
            class="relative overflow-hidden rounded-lg border border-line bg-[#05070b] select-none"
            classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
          >
            <img
              src={view() === "before" ? props.beforeImgSrc : props.afterImgSrc}
              alt={`${displayTitle()} (${view() === "before" ? beforeLabel() : afterLabel()})`}
              onLoad={(e) => reportImageDims(e.currentTarget)}
              class="block max-h-[70vh] w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              draggable={false}
            />
            <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white">
              {view() === "before" ? beforeLabel() : afterLabel()}
            </span>
          </div>
        </Show>

        <Show when={view() === "diff"}>
          <div
            onPointerDown={onStaticMediaPointerDown}
            onPointerUp={onStaticMediaPointerUp}
            class="relative overflow-hidden rounded-lg border border-rose-500/40 bg-[#05070b] select-none"
            classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
          >
            <div
              class="relative w-full"
              style={{
                filter:
                  diffGain() > 1
                    ? `brightness(${diffGain()}) contrast(${1 + (diffGain() - 1) * 0.25})`
                    : undefined,
              }}
            >
              <img
                src={props.beforeImgSrc}
                alt={`${displayTitle()} (${beforeLabel()})`}
                onLoad={(e) => reportImageDims(e.currentTarget)}
                class="block max-h-[70vh] w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <img
                src={props.afterImgSrc}
                alt={`${displayTitle()} (${afterLabel()})`}
                class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                style={{ "mix-blend-mode": "difference" }}
                draggable={false}
              />
            </div>
            <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-rose-600/90 px-2.5 py-0.5 text-xs font-semibold text-white">
              Pixel Diff ({diffGain()}x)
            </span>
          </div>
        </Show>
      </Show>
    </div>
  );
}
