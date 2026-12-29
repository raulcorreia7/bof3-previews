import {
  Clock,
  Columns2,
  Diff,
  Film,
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
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { clampSplit, formatTimestamp } from "./urlState.ts";

export type CompareStageView = "wipe" | "side" | "after" | "before" | "diff";
export type CompareMediaFormat = "video" | "gif" | "stills";

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;
const DIFF_GAINS = [1, 4, 8] as const;

export interface CompareStageProps {
  title: string;
  // Stills
  beforeImgSrc?: string;
  afterImgSrc?: string;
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
  onExpand?: (currentTime: number, currentView?: CompareStageView) => void;
  onCopyTimestamp?: (currentTime: number) => void;
}

/**
 * Deep unified comparison stage: handles both high-res stills AND lockstep dual-video / GIF
 * playback in the classic uncluttered comparison style.
 */
export function CompareStage(props: CompareStageProps) {
  const hasStills = createMemo(() => Boolean(props.beforeImgSrc && props.afterImgSrc));
  const hasPairedVideos = createMemo(() => Boolean(props.beforeVideoSrc && props.afterVideoSrc));
  const hasVideo = createMemo(() => hasPairedVideos() || Boolean(props.videoSrc));
  const hasGif = createMemo(() => Boolean(props.gifSrc));

  const availableFormats = createMemo<CompareMediaFormat[]>(() => {
    const out: CompareMediaFormat[] = [];
    if (hasVideo()) out.push("video");
    if (hasGif()) out.push("gif");
    if (hasStills()) out.push("stills");
    return out;
  });

  const [format, setFormat] = createSignal<CompareMediaFormat>(
    props.initialFormat ?? (hasVideo() ? "video" : hasStills() ? "stills" : "gif"),
  );
  const [view, setView] = createSignal<CompareStageView>(
    props.initialView ?? (hasPairedVideos() ? "side" : "wipe"),
  );
  const [split, setSplit] = createSignal(50);
  const [dragging, setDragging] = createSignal(false);
  const [hoverScrub, setHoverScrub] = createSignal(false);
  const [diffGain, setDiffGain] = createSignal<number>(4);

  // Video transport state
  const [playing, setPlaying] = createSignal(false);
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

  const beforeLabel = () => props.beforeLabel ?? "Before";
  const afterLabel = () => props.afterLabel ?? "After";
  const isVideoFormat = () => format() === "video" && hasVideo();
  const isDualVideo = () => isVideoFormat() && hasPairedVideos();

  const activeVideos = () => {
    const list: HTMLVideoElement[] = [];
    if (!isVideoFormat()) return list;
    if (beforeVideoRef && (view() === "side" || view() === "wipe" || view() === "before")) {
      list.push(beforeVideoRef);
    }
    if (afterVideoRef && (view() === "side" || view() === "wipe" || view() === "after" || !hasPairedVideos())) {
      list.push(afterVideoRef);
    }
    return list;
  };

  // Sync playbackRate, loop, mute/volume (before always muted to avoid echo)
  createEffect(() => {
    const rate = speed();
    const lp = looping();
    const m = muted();
    const vol = volume();
    if (beforeVideoRef) {
      beforeVideoRef.playbackRate = rate;
      beforeVideoRef.loop = lp;
      beforeVideoRef.muted = true;
    }
    if (afterVideoRef) {
      afterVideoRef.playbackRate = rate;
      afterVideoRef.loop = lp;
      afterVideoRef.muted = m;
      afterVideoRef.volume = vol;
    }
  });

  // Drift-correction rAF loop (< 0.04s tolerance)
  createEffect(() => {
    if (!isDualVideo()) return;
    let rafId = 0;
    const tick = () => {
      const b = beforeVideoRef;
      const a = afterVideoRef;
      if (b && a && (view() === "side" || view() === "wipe")) {
        if (!b.paused && a.paused) void a.play()?.catch(() => {});
        else if (b.paused && !a.paused) a.pause();
        if (Math.abs(a.currentTime - b.currentTime) > 0.04 && Number.isFinite(b.currentTime)) {
          try {
            a.currentTime = b.currentTime;
          } catch {
            /* ignore seek before metadata */
          }
        }
        setCurrentTime(b.currentTime);
      } else {
        const primary = view() === "before" ? b : a;
        if (primary) setCurrentTime(primary.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    onCleanup(() => window.cancelAnimationFrame(rafId));
  });

  // IntersectionObserver autoplay when in view
  createEffect(() => {
    const auto = props.autoplayInView;
    const el = rootRef;
    const vFmt = isVideoFormat();
    if (!el || !vFmt) return;
    if (!auto) {
      for (const v of activeVideos()) v.pause();
      setPlaying(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        const vids = activeVideos();
        if (visible) {
          for (const v of vids) void v.play()?.catch(() => {});
          setPlaying(true);
        } else {
          for (const v of vids) v.pause();
          setPlaying(false);
        }
      },
      { threshold: 0.25 },
    );
    obs.observe(el);
    onCleanup(() => obs.disconnect());
  });

  const playAll = () => {
    const vids = activeVideos();
    if (vids.length === 0) return;
    const syncTime = vids[0]!.currentTime;
    for (const v of vids) {
      if (Math.abs(v.currentTime - syncTime) > 0.04) {
        try {
          v.currentTime = syncTime;
        } catch {
          /* ignore */
        }
      }
      void v.play()?.catch(() => {});
    }
    setPlaying(true);
  };

  const pauseAll = () => {
    for (const v of activeVideos()) v.pause();
    setPlaying(false);
  };

  const togglePlay = () => {
    if (!isVideoFormat()) return;
    const vids = activeVideos();
    if (vids.length === 0) return;
    if (vids.every((v) => v.paused)) playAll();
    else pauseAll();
  };

  const seekAll = (sec: number) => {
    const d = duration() || 1;
    const clamped = Math.min(Math.max(0, sec), d);
    setCurrentTime(clamped);
    for (const v of [beforeVideoRef, afterVideoRef]) {
      if (v) {
        try {
          v.currentTime = clamped;
        } catch {
          /* ignore */
        }
      }
    }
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

  const canCompare = () => (isVideoFormat() && hasPairedVideos()) || (format() === "stills" && hasStills());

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
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === " " && isVideoFormat()) {
          e.preventDefault();
          togglePlay();
        } else if (e.key === "," && isVideoFormat()) {
          e.preventDefault();
          stepFrame(-1);
        } else if (e.key === "." && isVideoFormat()) {
          e.preventDefault();
          stepFrame(1);
        } else if ((e.key === "h" || e.key === "H") && view() === "wipe") {
          e.preventDefault();
          setHoverScrub((v) => !v);
        }
      }}
      class="flex flex-col gap-2.5 outline-none"
    >
      {/* Clickable Active Scene Title Bar */}
      <div class="flex min-w-0 items-center justify-between gap-2">
        <Show
          when={props.onExpand}
          fallback={
            <h3 class="truncate text-sm font-semibold text-ink sm:text-base">{props.title}</h3>
          }
        >
          <button
            type="button"
            onClick={() => props.onExpand?.(currentTime(), view())}
            class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 text-left text-sm font-semibold text-ink transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-accent sm:text-base"
            title="Open in Fullscreen Lightbox"
          >
            <span class="truncate">{props.title}</span>
            <Maximize2 class="size-3.5 shrink-0 text-mute transition-colors group-hover:text-accent" />
          </button>
        </Show>
      </div>

      {/* Clean Mode & Format Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          {/* Format switcher (only if multiple formats exist) */}
          <Show when={availableFormats().length > 1}>
            <div
              class="inline-flex items-center gap-0.5 rounded-lg border border-line bg-bg/85 p-0.5"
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

          {/* Comparison mode pills: Wipe | Side-by-Side | After | Before | Diff */}
          <Show when={canCompare()}>
            <div
              class="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-bg/85 p-0.5"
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
                aria-pressed={view() === "after"}
                onClick={() => setView("after")}
              >
                <span>After</span>
              </button>
              <button
                type="button"
                class="btn-icon rounded-md border-0 px-2 py-0.5 text-xs"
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
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <Show when={canCompare() && view() === "wipe"}>
            <button
              type="button"
              class="btn-icon text-xs"
              aria-pressed={hoverScrub()}
              onClick={() => setHoverScrub((v) => !v)}
              title="Hover-Scrub without clicking (H)"
            >
              <MousePointer2 class="size-3.5" />
              <span class="max-sm:hidden">Hover</span>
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
          <Show when={isVideoFormat() && props.hasAudio}>
            <button
              type="button"
              class="btn-icon text-xs"
              classList={{ "border-accent/70 bg-accent/16 text-accent": !muted() }}
              aria-pressed={!muted()}
              onClick={toggleSound}
              title={props.audioNote ?? "Original procedural ambient audio; no retail game audio"}
            >
              <Show when={muted()} fallback={<Volume2 class="size-3.5" />}>
                <VolumeX class="size-3.5" />
              </Show>
              <span class="eq-bars" classList={{ "eq-bars-muted": muted() }} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span class="max-sm:hidden">{muted() ? "Audio" : "On"}</span>
            </button>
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
              title="Fullscreen inspection"
              aria-label={`Expand ${props.title}`}
            >
              <Maximize2 class="size-3.5" />
              <span class="max-sm:hidden">Fullscreen</span>
            </button>
          </Show>
        </div>
      </div>

      {/* MEDIA VIEWPORT */}
      <Show when={format() === "gif" && props.gifSrc}>
        <div
          onPointerDown={onStaticMediaPointerDown}
          onPointerUp={onStaticMediaPointerUp}
          class="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-[#06090f] select-none"
          classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
        >
          <For each={[gifReplayKey()]}>
            {() => (
              <img
                src={props.gifSrc}
                alt={`${props.title} animated GIF`}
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
            title="Replay GIF"
          >
            <RotateCcw class="size-3.5" />
            <span>Replay</span>
          </button>
        </div>
      </Show>

      {/* VIDEO FORMAT */}
      <Show when={isVideoFormat()}>
        <Show
          when={hasPairedVideos() && view() === "wipe"}
          fallback={
            <div
              class="grid gap-2.5"
              classList={{
                "grid-cols-1 md:grid-cols-2": hasPairedVideos() && view() === "side",
                "grid-cols-1": !hasPairedVideos() || view() !== "side",
              }}
            >
              <Show when={hasPairedVideos() && (view() === "side" || view() === "before")}>
                <div class="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-[#06090f]">
                  <video
                    ref={beforeVideoRef}
                    src={props.beforeVideoSrc}
                    poster={props.posterSrc}
                    loop={looping()}
                    muted={true}
                    playsinline
                    preload="metadata"
                    class="block h-full w-full cursor-pointer object-contain"
                    onClick={togglePlay}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onLoadedMetadata={(e) => {
                      if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                        setDuration(e.currentTarget.duration);
                      }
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
                  <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                    {beforeLabel()}
                  </span>
                </div>
              </Show>

              <Show when={!hasPairedVideos() || view() === "side" || view() === "after"}>
                <div class="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-[#06090f]">
                  <video
                    ref={afterVideoRef}
                    src={props.afterVideoSrc ?? props.videoSrc}
                    poster={props.posterSrc}
                    loop={looping()}
                    muted={muted()}
                    playsinline
                    preload="metadata"
                    class="block h-full w-full cursor-pointer object-contain"
                    onClick={togglePlay}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onVolumeChange={(e) => {
                      setMuted(e.currentTarget.muted);
                      setVolume(e.currentTarget.volume);
                    }}
                    onLoadedMetadata={(e) => {
                      if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                        setDuration(e.currentTarget.duration);
                      }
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
                  <Show when={hasPairedVideos()}>
                    <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent backdrop-blur-xs">
                      {afterLabel()}
                    </span>
                  </Show>
                </div>
              </Show>
            </div>
          }
        >
          {/* Live Video Split Wipe */}
          <div
            ref={wipeRef}
            role="slider"
            tabIndex={0}
            aria-label={`Live wipe ${props.title}: ${beforeLabel()} versus ${afterLabel()}`}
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
            class="bof3-wipe-stage relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-[#06090f]"
          >
            <video
              ref={beforeVideoRef}
              src={props.beforeVideoSrc}
              poster={props.posterSrc}
              loop={looping()}
              muted={true}
              playsinline
              preload="metadata"
              class="pointer-events-none block h-full w-full object-contain"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                  setDuration(e.currentTarget.duration);
                }
                e.currentTarget.playbackRate = speed();
              }}
            />
            <video
              ref={afterVideoRef}
              src={props.afterVideoSrc}
              poster={props.posterSrc}
              loop={looping()}
              muted={muted()}
              playsinline
              preload="metadata"
              class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
              style={{ "clip-path": `inset(0 0 0 ${split()}%)` }}
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed();
                e.currentTarget.volume = volume();
              }}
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

        {/* Shared Video Transport Bar (single clean bar, no competing native controls) */}
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/80 bg-bg/75 px-2.5 py-1.5 text-xs">
          <div class="flex min-w-0 flex-1 items-center gap-1.5">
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
              title="Step -1 frame (,)"
            >
              <SkipBack class="size-3.5" />
            </button>
            <button
              type="button"
              class="btn-icon px-1.5"
              onClick={() => stepFrame(1)}
              aria-label="Next frame"
              title="Step +1 frame (.)"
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

            <div
              ref={scrubberRef}
              role="slider"
              aria-label={`Timeline for ${props.title}`}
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
                if (e.buttons === 1 || el.hasPointerCapture?.(e.pointerId)) seekFromScrubX(e.clientX);
              }}
              onPointerUp={(e) => {
                const el = e.currentTarget as HTMLDivElement;
                if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
              }}
              class="relative mx-1 flex h-7 min-w-[5rem] flex-1 cursor-pointer touch-none items-center select-none"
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

          <div class="flex flex-wrap items-center gap-1">
            <button
              type="button"
              class="btn-icon px-1.5 py-0.5 text-[11px]"
              aria-pressed={looping()}
              onClick={() => setLooping((v) => !v)}
              title="Toggle loop"
            >
              <Repeat class="size-3" />
              <span class="max-sm:hidden">{looping() ? "Loop" : "Once"}</span>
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

      {/* STILLS FORMAT */}
      <Show when={format() === "stills" && hasStills()}>
        <Show when={view() === "wipe"}>
          <div
            ref={wipeRef}
            role="slider"
            tabIndex={0}
            aria-label={`Compare ${props.title}: ${beforeLabel()} versus ${afterLabel()}`}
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
            class="bof3-wipe-stage relative w-full overflow-hidden rounded-xl border border-line bg-[#06090f]"
          >
            <img
              src={props.beforeImgSrc}
              alt={`${props.title} (${beforeLabel()})`}
              class="pointer-events-none block h-auto w-full object-contain"
              classList={{ "pixel-crisp": Boolean(props.pixel) }}
              draggable={false}
            />
            <img
              src={props.afterImgSrc}
              alt={`${props.title} (${afterLabel()})`}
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
            <div class="relative overflow-hidden rounded-xl border border-line bg-[#06090f]">
              <img
                src={props.beforeImgSrc}
                alt={`${props.title} (${beforeLabel()})`}
                class="block h-auto w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white">
                {beforeLabel()}
              </span>
            </div>
            <div class="relative overflow-hidden rounded-xl border border-line bg-[#06090f]">
              <img
                src={props.afterImgSrc}
                alt={`${props.title} (${afterLabel()})`}
                class="block h-auto w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent">
                {afterLabel()}
              </span>
            </div>
          </div>
        </Show>

        <Show when={view() === "before" || view() === "after"}>
          <div
            onPointerDown={onStaticMediaPointerDown}
            onPointerUp={onStaticMediaPointerUp}
            class="relative overflow-hidden rounded-xl border border-line bg-[#06090f] select-none"
            classList={{ "cursor-zoom-in": Boolean(props.onExpand) }}
          >
            <img
              src={view() === "before" ? props.beforeImgSrc : props.afterImgSrc}
              alt={`${props.title} (${view() === "before" ? beforeLabel() : afterLabel()})`}
              class="block h-auto w-full object-contain"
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
            class="relative overflow-hidden rounded-xl border border-rose-500/40 bg-[#06090f] select-none"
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
                alt={`${props.title} (${beforeLabel()})`}
                class="block h-auto w-full object-contain"
                classList={{ "pixel-crisp": Boolean(props.pixel) }}
                draggable={false}
              />
              <img
                src={props.afterImgSrc}
                alt={`${props.title} (${afterLabel()})`}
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
