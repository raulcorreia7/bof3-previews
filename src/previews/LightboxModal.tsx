import { Dialog } from "@kobalte/core/dialog";
import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import "img-comparison-slider";
import type { HTMLImgComparisonSliderElement } from "img-comparison-slider";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Copy,
  Diff,
  ExternalLink,
  FlipHorizontal2,
  Grid2x2,
  Layers,
  MoveHorizontal,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { isVideoSrc } from "./ClipPlayer.tsx";
import type { PreviewEntry, PreviewTrack } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { clampSplit, formatTimestamp, type ViewMode } from "./urlState.ts";

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;
const DIFF_GAINS = [1, 4, 8] as const;

export interface LightboxProps {
  track: PreviewTrack;
  entry: PreviewEntry;
  renderIndex?: number;
  mode: ViewMode;
  pairId: string | null;
  split: number;
  pixel: boolean;
  initialTime: number | null;
  onClose: () => void;
  onNavigate: (nextEntry: PreviewEntry, nextRenderIndex?: number) => void;
  onChangeMode: (mode: ViewMode) => void;
  onChangePair: (pairId: string | null) => void;
  onChangeSplit: (split: number) => void;
  onTogglePixel: () => void;
  onCopyExactLink: (overrideTime?: number | null) => void;
  onCopyRawUrl: (assetSrc: string) => void;
}

export function LightboxModal(props: LightboxProps) {
  const [showBefore, setShowBefore] = createSignal(false);
  const [onionOpacity, setOnionOpacity] = createSignal(50);
  const [diffGain, setDiffGain] = createSignal<number>(4);
  const [zoomScale, setZoomScale] = createSignal(1);
  const [videoSpeed, setVideoSpeed] = createSignal<number>(1);
  const [videoTime, setVideoTime] = createSignal(0);
  const [videoMuted, setVideoMuted] = createSignal(true);
  const [vpSize, setVpSize] = createSignal({ w: 960, h: 540 });

  let viewportRef: HTMLDivElement | undefined;
  let stageRef: HTMLDivElement | undefined;
  let sideLeftRef: HTMLImageElement | undefined;
  let sideRightRef: HTMLImageElement | undefined;
  let sliderRef: HTMLImgComparisonSliderElement | undefined;
  let videoRef: HTMLVideoElement | undefined;
  let panzoomInstance: PanzoomObject | null = null;

  const isCompare = () => props.entry.kind === "compare" && props.entry.pairs.length > 0;
  const isClip = () => props.entry.kind === "clip";
  const isViewerRender = () =>
    props.entry.kind === "viewer" && props.entry.renders.length > 0;

  const activeRenderIdx = createMemo(() => {
    if (!isViewerRender()) return 0;
    const raw = props.renderIndex ?? 0;
    return Math.min(Math.max(0, raw), props.entry.renders.length - 1);
  });

  const activeRender = createMemo(() =>
    isViewerRender() ? props.entry.renders[activeRenderIdx()] : undefined,
  );

  const activePair = createMemo(() => {
    if (!isCompare()) return undefined;
    if (props.pairId) {
      const found = props.entry.pairs.find((p) => p.id === props.pairId);
      if (found) return found;
    }
    return props.entry.pairs[0];
  });

  const hasZoomCrop = createMemo(() => Boolean(props.entry.zoom));

  const effectiveMode = createMemo<ViewMode>(() => {
    if (!isCompare()) return "slider";
    if (props.mode === "zoom" && !hasZoomCrop()) return "slider";
    return props.mode;
  });

  const clipIsVideo = createMemo(() => isClip() && isVideoSrc(props.entry.clipSrc ?? ""));

  // Measure exact available inner pixels of viewportRef via ResizeObserver
  createEffect(() => {
    const el = viewportRef;
    if (!el) return;
    const measure = () => {
      const styles = window.getComputedStyle(el);
      const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
      const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
      const w = Math.max(120, Math.floor(el.clientWidth - padX));
      const h = Math.max(120, Math.floor(el.clientHeight - padY));
      setVpSize({ w, h });
      if (panzoomInstance && panzoomInstance.getScale() <= 1.01) {
        panzoomInstance.pan(0, 0, { force: true });
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    } else {
      window.addEventListener("resize", measure);
      onCleanup(() => window.removeEventListener("resize", measure));
    }
  });

  const mediaBoxStyle = createMemo(() => {
    const { w, h } = vpSize();
    return {
      "max-width": `${w}px`,
      "max-height": `${h}px`,
    };
  });

  const sideMediaBoxStyle = createMemo(() => {
    const { w, h } = vpSize();
    const isRow = w >= 768;
    const cellW = isRow ? Math.max(100, Math.floor((w - 12) / 2) - 2) : w - 2;
    const cellH = isRow ? h - 2 : Math.max(100, Math.floor((h - 12) / 2) - 2);
    return {
      "max-width": `${cellW}px`,
      "max-height": `${cellH}px`,
    };
  });

  const navInfo = createMemo(() => {
    if (isViewerRender()) {
      const total = props.entry.renders.length;
      const idx = activeRenderIdx();
      return {
        index: idx,
        total,
        hasPrev: idx > 0,
        hasNext: idx < total - 1,
        goPrev: () => {
          if (idx > 0) props.onNavigate(props.entry, idx - 1);
        },
        goNext: () => {
          if (idx < total - 1) props.onNavigate(props.entry, idx + 1);
        },
      };
    }
    const entries = props.track.entries;
    const idx = entries.findIndex((e) => e.id === props.entry.id);
    return {
      index: idx >= 0 ? idx : 0,
      total: entries.length,
      hasPrev: idx > 0,
      hasNext: idx >= 0 && idx < entries.length - 1,
      goPrev: () => {
        const prev = entries[idx - 1];
        if (prev) props.onNavigate(prev, prev.kind === "viewer" ? 0 : undefined);
      },
      goNext: () => {
        const next = entries[idx + 1];
        if (next) props.onNavigate(next, next.kind === "viewer" ? 0 : undefined);
      },
    };
  });

  // Sync slider element value
  createEffect(() => {
    const el = sliderRef;
    const s = props.split;
    if (el && Number(el.value) !== s) {
      el.value = s;
    }
  });

  // Video playback rate & mute sync
  createEffect(() => {
    const v = videoRef;
    if (v) {
      v.playbackRate = videoSpeed();
      v.muted = videoMuted();
    }
  });

  // Initialize @panzoom/panzoom without contain:"outside" clipping bug
  createEffect(() => {
    const mode = effectiveMode();
    const entryId = props.entry.id;
    const rIdx = activeRenderIdx();
    const video = clipIsVideo();
    void entryId;
    void rIdx;

    panzoomInstance?.destroy();
    panzoomInstance = null;
    setZoomScale(1);

    if (video) return;

    const target = mode === "side" && isCompare() ? sideLeftRef : stageRef;
    const viewport = viewportRef;
    if (!target || !viewport) return;

    const pz = Panzoom(target, {
      minScale: 1,
      maxScale: 8,
      step: 0.35,
      excludeClass: "no-panzoom",
      disablePan: mode === "slider" && isCompare(),
    });
    panzoomInstance = pz;
    pz.reset({ animate: false });

    const onZoom = (event: Event) => {
      const detail = (event as CustomEvent<{ scale: number }>).detail;
      const nextScale = detail?.scale ?? pz.getScale();
      setZoomScale(nextScale);
      if (nextScale <= 1.01) {
        pz.pan(0, 0, { force: true });
      }
      if (mode === "slider" && isCompare()) {
        pz.setOptions({ disablePan: nextScale <= 1.02 });
      }
    };

    const onChange = () => {
      if (mode === "side" && sideRightRef && sideLeftRef) {
        sideRightRef.style.transform = sideLeftRef.style.transform;
        sideRightRef.style.transformOrigin = sideLeftRef.style.transformOrigin;
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      pz.zoomWithWheel(event);
    };

    target.addEventListener("panzoomzoom", onZoom);
    target.addEventListener("panzoomchange", onChange);
    viewport.addEventListener("wheel", onWheel, { passive: false });

    onCleanup(() => {
      target.removeEventListener("panzoomzoom", onZoom);
      target.removeEventListener("panzoomchange", onChange);
      viewport.removeEventListener("wheel", onWheel);
      if (sideRightRef) {
        sideRightRef.style.transform = "";
      }
      pz.destroy();
      if (panzoomInstance === pz) panzoomInstance = null;
    });
  });

  // Global keyboard shortcuts inside Lightbox
  createEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";
      const inSlider = tag === "img-comparison-slider";

      if (inInput) return;

      if (event.key === "ArrowLeft" && !inSlider) {
        event.preventDefault();
        navInfo().goPrev();
        return;
      }
      if (event.key === "ArrowRight" && !inSlider) {
        event.preventDefault();
        navInfo().goNext();
        return;
      }
      if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        props.onTogglePixel();
        return;
      }
      if (event.key === "z" || event.key === "Z") {
        event.preventDefault();
        if (hasZoomCrop() && isCompare()) {
          props.onChangeMode(effectiveMode() === "zoom" ? "slider" : "zoom");
        } else if (panzoomInstance) {
          if (zoomScale() > 1.2) {
            panzoomInstance.reset();
            setZoomScale(1);
          } else {
            panzoomInstance.zoom(2);
            setZoomScale(2);
          }
        }
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        panzoomInstance?.reset();
        setZoomScale(1);
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        panzoomInstance?.zoomIn();
        return;
      }
      if (event.key === "-") {
        event.preventDefault();
        panzoomInstance?.zoomOut();
        return;
      }

      if (!isCompare()) return;

      if (event.key === "d" || event.key === "D") {
        event.preventDefault();
        props.onChangeMode(effectiveMode() === "diff" ? "slider" : "diff");
        return;
      }
      if (event.key === " ") {
        event.preventDefault();
        if (effectiveMode() !== "toggle") {
          props.onChangeMode("toggle");
          setShowBefore(true);
        } else {
          setShowBefore((v) => !v);
        }
        return;
      }
      if (event.key === "1") {
        event.preventDefault();
        props.onChangeMode("slider");
      } else if (event.key === "2") {
        event.preventDefault();
        props.onChangeMode("side");
      } else if (event.key === "3") {
        event.preventDefault();
        props.onChangeMode("toggle");
      } else if (event.key === "4") {
        event.preventDefault();
        props.onChangeMode("onion");
      } else if (event.key === "5") {
        event.preventDefault();
        props.onChangeMode("diff");
      } else if (event.key === "6" && hasZoomCrop()) {
        event.preventDefault();
        props.onChangeMode("zoom");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const activeRawAssetSrc = createMemo(() => {
    if (isViewerRender()) return activeRender()?.src ?? "";
    if (isClip()) return props.entry.clipSrc ?? "";
    if (effectiveMode() === "zoom" && props.entry.zoom?.kind === "image" && props.entry.zoom.src) {
      return props.entry.zoom.src;
    }
    const pair = activePair();
    if (!pair) return "";
    if (effectiveMode() === "toggle" && showBefore()) return pair.beforeSrc;
    return pair.afterSrc;
  });

  const zoomRegionStyle = createMemo(() => {
    const z = props.entry.zoom;
    if (!z || z.kind !== "region") return undefined;
    return {
      transform: `scale(${z.scale})`,
      "transform-origin": `${(z.x * 100).toFixed(1)}% ${(z.y * 100).toFixed(1)}%`,
    };
  });

  const handleSlide = (event: Event & { currentTarget: HTMLImgComparisonSliderElement }) => {
    const next = clampSplit(Number(event.currentTarget.value));
    if (next !== props.split) props.onChangeSplit(next);
  };

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs" />
        <Dialog.Content
          aria-label={`Inspect ${props.entry.title}`}
          class="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] max-h-[100dvh] max-w-[100dvw] flex-col overflow-hidden bg-bg/96 backdrop-blur-md outline-none"
        >
          {/* Top toolbar - compact non-wrapping rows on 360px phones */}
          <div class="shrink-0 flex flex-col gap-1.5 border-b border-line bg-card/92 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:px-4 sm:py-2.5">
            <div class="flex min-w-0 items-center justify-between gap-1.5 sm:flex-1 sm:justify-start sm:gap-2">
              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  class="btn-icon px-1.5"
                  disabled={!navInfo().hasPrev}
                  classList={{ "opacity-40 pointer-events-none": !navInfo().hasPrev }}
                  onClick={() => navInfo().goPrev()}
                  title="Previous (Left Arrow)"
                  aria-label="Previous item"
                >
                  <ChevronLeft class="size-4" />
                </button>
                <span class="px-0.5 text-xs text-mute tabular-nums">
                  {navInfo().index + 1}/{navInfo().total}
                </span>
                <button
                  type="button"
                  class="btn-icon px-1.5"
                  disabled={!navInfo().hasNext}
                  classList={{ "opacity-40 pointer-events-none": !navInfo().hasNext }}
                  onClick={() => navInfo().goNext()}
                  title="Next (Right Arrow)"
                  aria-label="Next item"
                >
                  <ChevronRight class="size-4" />
                </button>
              </div>

              <div class="min-w-0 flex-1">
                <Dialog.Title class="truncate text-sm font-semibold text-ink sm:text-base">
                  {isViewerRender()
                    ? `${props.entry.title} - ${activeRender()?.title ?? ""}`
                    : props.entry.title}
                </Dialog.Title>
                <div class="hidden flex-wrap items-center gap-1.5 text-xs text-mute sm:flex">
                  <span class="truncate">{props.track.title}</span>
                  <Show when={props.entry.scene}>
                    {(scene) => <code class="rounded bg-track px-1.5 py-0.25">{scene()}</code>}
                  </Show>
                  <Show when={props.entry.preset}>
                    {(preset) => <code class="rounded bg-track px-1.5 py-0.25">{preset()}</code>}
                  </Show>
                </div>
              </div>

              <Dialog.CloseButton
                class="btn-icon shrink-0 px-2 sm:hidden"
                title="Close (Esc)"
                aria-label="Close Lightbox"
              >
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>

            {/* Mode, Zoom, Share, Close */}
            <div class="strip-scroll items-center gap-1">
              <Show when={isCompare()}>
                <div class="flex shrink-0 flex-nowrap items-center gap-1" role="group" aria-label="Inspection mode">
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={effectiveMode() === "slider"}
                    onClick={() => props.onChangeMode("slider")}
                    title="Slider (1)"
                  >
                    <SlidersHorizontal class="size-3.5" />
                    <span class="max-md:hidden">Slider</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={effectiveMode() === "side"}
                    onClick={() => props.onChangeMode("side")}
                    title="Side-by-Side (2)"
                  >
                    <Columns2 class="size-3.5" />
                    <span class="max-md:hidden">Side</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={effectiveMode() === "toggle"}
                    onClick={() => props.onChangeMode("toggle")}
                    title="Before/After Toggle (3, Space)"
                  >
                    <FlipHorizontal2 class="size-3.5" />
                    <span class="max-md:hidden">Blink</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={effectiveMode() === "onion"}
                    onClick={() => props.onChangeMode("onion")}
                    title="Onion Skin (4)"
                  >
                    <Layers class="size-3.5" />
                    <span class="max-md:hidden">Onion</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={effectiveMode() === "diff"}
                    onClick={() => props.onChangeMode("diff")}
                    title="Pixel-Diff Bug-Hunting Mode (D / 5)"
                  >
                    <Diff class="size-3.5" />
                    <span class="max-md:hidden">Diff</span>
                  </button>
                  <Show when={hasZoomCrop()}>
                    <button
                      type="button"
                      class="btn-icon"
                      aria-pressed={effectiveMode() === "zoom"}
                      onClick={() => props.onChangeMode("zoom")}
                      title="2x Zoom Crop (6)"
                    >
                      <ZoomIn class="size-3.5" />
                      <span class="max-md:hidden">2x</span>
                    </button>
                  </Show>
                </div>
              </Show>

              <Show when={!clipIsVideo()}>
                <div class="hidden items-center gap-1 border-l border-line pl-1.5 sm:flex">
                  <button
                    type="button"
                    class="btn-icon px-1.5"
                    onClick={() => panzoomInstance?.zoomOut()}
                    title="Zoom out (-)"
                    aria-label="Zoom out"
                  >
                    <ZoomOut class="size-3.5" />
                  </button>
                  <span class="min-w-[2.6rem] text-center text-xs text-ink tabular-nums">
                    {zoomScale().toFixed(1)}x
                  </span>
                  <button
                    type="button"
                    class="btn-icon px-1.5"
                    onClick={() => panzoomInstance?.zoomIn()}
                    title="Zoom in (+)"
                    aria-label="Zoom in"
                  >
                    <ZoomIn class="size-3.5" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon px-1.5"
                    onClick={() => {
                      panzoomInstance?.reset();
                      setZoomScale(1);
                    }}
                    title="Reset zoom (0)"
                    aria-label="Reset zoom"
                  >
                    <RotateCcw class="size-3.5" />
                  </button>
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={props.pixel}
                    onClick={() => props.onTogglePixel()}
                    title="Toggle nearest-neighbor crisp pixels (P)"
                  >
                    <Grid2x2 class="size-3.5" />
                    <span class="max-lg:hidden">Pixel</span>
                  </button>
                </div>
              </Show>

              <ShareMenu
                compact={true}
                accent={true}
                payload={{
                  title: props.entry.title,
                  pr: props.track.pr,
                  domain: props.track.category,
                  trackId: props.track.id,
                  pairLabel: activePair()?.label,
                  preset: props.entry.preset,
                  mp4Path: clipIsVideo() ? props.entry.clipSrc : undefined,
                  gifPath: props.entry.gifSrc,
                  imagePath: !clipIsVideo() ? activeRawAssetSrc() : undefined,
                }}
              />

              <Dialog.CloseButton
                class="btn-icon hidden shrink-0 px-2 sm:inline-flex"
                title="Close (Esc)"
                aria-label="Close Lightbox"
              >
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>
          </div>

          {/* Sub-bar for pair selection, toggle control, onion opacity, diff gain, or video controls */}
          <Show
            when={
              (isCompare() &&
                (props.entry.pairs.length > 1 ||
                  effectiveMode() === "toggle" ||
                  effectiveMode() === "onion" ||
                  effectiveMode() === "diff")) ||
              clipIsVideo()
            }
          >
            <div class="shrink-0 flex flex-wrap items-center justify-center gap-2 border-b border-line bg-bg/85 px-3 py-1.5 text-xs sm:px-4">
              <Show when={isCompare() && props.entry.pairs.length > 1}>
                <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Baseline pair">
                  <span class="text-mute">Pair:</span>
                  <For each={props.entry.pairs}>
                    {(pair) => (
                      <button
                        type="button"
                        class="btn-icon px-2 py-0.5 text-xs"
                        aria-pressed={activePair()?.id === pair.id}
                        onClick={() => props.onChangePair(pair.id === "default" ? null : pair.id)}
                      >
                        {pair.label}
                      </button>
                    )}
                  </For>
                </div>
              </Show>

              <Show when={isCompare() && effectiveMode() === "toggle" && activePair()}>
                {(pair) => (
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class="btn-icon"
                      aria-pressed={showBefore()}
                      onClick={() => setShowBefore(true)}
                    >
                      {pair().beforeLabel}
                    </button>
                    <button
                      type="button"
                      class="btn-icon"
                      aria-pressed={!showBefore()}
                      onClick={() => setShowBefore(false)}
                    >
                      {pair().afterLabel}
                    </button>
                    <span class="hidden text-mute sm:inline">Press Space to flicker</span>
                  </div>
                )}
              </Show>

              <Show when={isCompare() && effectiveMode() === "onion" && activePair()}>
                {(pair) => (
                  <label class="flex items-center gap-2 text-mute">
                    <span>{pair().beforeLabel}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={onionOpacity()}
                      onInput={(e) => setOnionOpacity(Number(e.currentTarget.value))}
                      class="w-32 sm:w-40 accent-[var(--accent)]"
                      aria-label="Onion skin blend opacity"
                    />
                    <span>
                      {pair().afterLabel} ({onionOpacity()}%)
                    </span>
                  </label>
                )}
              </Show>

              <Show when={isCompare() && effectiveMode() === "diff"}>
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-rose-300 font-medium">Diff Boost:</span>
                  <For each={DIFF_GAINS}>
                    {(gain) => (
                      <button
                        type="button"
                        class="btn-icon px-2 py-0.5 text-xs tabular-nums"
                        aria-pressed={diffGain() === gain}
                        onClick={() => setDiffGain(gain)}
                      >
                        {gain}x
                      </button>
                    )}
                  </For>
                  <span class="hidden text-mute sm:inline">Pure black = identical (0 LSB)</span>
                </div>
              </Show>

              <Show when={clipIsVideo()}>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-mute">Speed:</span>
                  <For each={PLAYBACK_SPEEDS}>
                    {(rate) => (
                      <button
                        type="button"
                        class="btn-icon px-1.5 py-0.5 text-[11px] tabular-nums"
                        aria-pressed={videoSpeed() === rate}
                        onClick={() => setVideoSpeed(rate)}
                      >
                        {rate}x
                      </button>
                    )}
                  </For>
                  <Show when={props.entry.hasAudio}>
                    <button
                      type="button"
                      class="btn-icon"
                      classList={{ "border-accent/70 bg-accent/16 text-accent": !videoMuted() }}
                      aria-pressed={!videoMuted()}
                      onClick={() => setVideoMuted((v) => !v)}
                    >
                      <Show when={videoMuted()} fallback={<Volume2 class="size-3.5" />}>
                        <VolumeX class="size-3.5" />
                      </Show>
                      <span>{videoMuted() ? "Unmute" : "Sound On"}</span>
                    </button>
                  </Show>
                  <button
                    type="button"
                    class="btn-icon"
                    onClick={() => props.onCopyExactLink(videoTime())}
                  >
                    <Clock class="size-3.5" />
                    <span class="tabular-nums">At {formatTimestamp(videoTime())}</span>
                  </button>
                </div>
              </Show>
            </div>
          </Show>

          {/* Main inspection viewport — strictly constrained to measured inner pixels */}
          <div
            ref={viewportRef}
            class="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-black/92 p-3 select-none sm:p-4"
          >
            {/* COMPARE MODES */}
            <Show when={isCompare() && activePair()}>
              {(pair) => (
                <>
                  {/* Slider */}
                  <Show when={effectiveMode() === "slider"}>
                    <div
                      ref={stageRef}
                      class="relative flex max-h-full max-w-full items-center justify-center overflow-hidden"
                      style={mediaBoxStyle()}
                    >
                      <img-comparison-slider
                        ref={sliderRef}
                        class="bof3-slider"
                        style={{ width: "auto", height: "auto", ...mediaBoxStyle() }}
                        value={props.split}
                        on:slide={handleSlide}
                        aria-label={`Compare ${props.entry.title}: ${pair().beforeLabel} versus ${pair().afterLabel}`}
                      >
                        <img
                          slot="first"
                          src={pair().beforeSrc}
                          alt={`${props.entry.title} (${pair().beforeLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={mediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <img
                          slot="second"
                          src={pair().afterSrc}
                          alt={`${props.entry.title} (${pair().afterLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={mediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <div slot="handle" class="bof3-handle no-panzoom" aria-hidden="true">
                          <MoveHorizontal class="size-4" />
                        </div>
                      </img-comparison-slider>
                      <span class="pointer-events-none absolute top-2 left-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2 py-0.5 text-[11px] font-medium text-white sm:px-2.5 sm:text-xs">
                        {pair().beforeLabel}
                      </span>
                      <span class="pointer-events-none absolute top-2 right-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2 py-0.5 text-[11px] font-medium text-white sm:px-2.5 sm:text-xs">
                        {pair().afterLabel}
                      </span>
                    </div>
                  </Show>

                  {/* Side-by-Side (synchronized pan & zoom) */}
                  <Show when={effectiveMode() === "side"}>
                    <div
                      class="grid max-h-full max-w-full grid-cols-1 gap-3 md:grid-cols-2"
                      style={mediaBoxStyle()}
                    >
                      <div class="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-black">
                        <img
                          ref={sideLeftRef}
                          src={pair().beforeSrc}
                          alt={`${props.entry.title} (${pair().beforeLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={sideMediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-xs font-medium text-white">
                          {pair().beforeLabel}
                        </span>
                      </div>
                      <div class="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-black">
                        <img
                          ref={sideRightRef}
                          src={pair().afterSrc}
                          alt={`${props.entry.title} (${pair().afterLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={sideMediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-xs font-medium text-white">
                          {pair().afterLabel}
                        </span>
                      </div>
                    </div>
                  </Show>

                  {/* Before/After Toggle */}
                  <Show when={effectiveMode() === "toggle"}>
                    <div
                      ref={stageRef}
                      class="relative flex cursor-pointer items-center justify-center overflow-hidden"
                      style={mediaBoxStyle()}
                      onClick={() => setShowBefore((v) => !v)}
                    >
                      <img
                        src={showBefore() ? pair().beforeSrc : pair().afterSrc}
                        alt={`${props.entry.title} (${showBefore() ? pair().beforeLabel : pair().afterLabel})`}
                        class="block h-auto w-auto object-contain"
                        style={mediaBoxStyle()}
                        classList={{ "pixel-crisp": props.pixel }}
                        draggable={false}
                      />
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/82 px-2.5 py-1 text-xs font-semibold text-white">
                        {showBefore() ? pair().beforeLabel : pair().afterLabel} (Space / Click)
                      </span>
                    </div>
                  </Show>

                  {/* Onion Skin */}
                  <Show when={effectiveMode() === "onion"}>
                    <div
                      ref={stageRef}
                      class="relative flex items-center justify-center overflow-hidden"
                      style={mediaBoxStyle()}
                    >
                      <img
                        src={pair().beforeSrc}
                        alt={`${props.entry.title} (${pair().beforeLabel})`}
                        class="block h-auto w-auto object-contain"
                        style={mediaBoxStyle()}
                        classList={{ "pixel-crisp": props.pixel }}
                        draggable={false}
                      />
                      <img
                        src={pair().afterSrc}
                        alt={`${props.entry.title} (${pair().afterLabel})`}
                        class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
                        classList={{ "pixel-crisp": props.pixel }}
                        style={{ opacity: onionOpacity() / 100 }}
                        draggable={false}
                      />
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-medium text-white">
                        Onion: {onionOpacity()}% {pair().afterLabel}
                      </span>
                    </div>
                  </Show>

                  {/* Pixel-Diff Bug-Hunting Mode */}
                  <Show when={effectiveMode() === "diff"}>
                    <div
                      ref={stageRef}
                      class="relative flex items-center justify-center overflow-hidden rounded-lg border border-rose-500/40 bg-black"
                      style={mediaBoxStyle()}
                    >
                      <div
                        class="relative flex items-center justify-center"
                        style={{
                          filter:
                            diffGain() > 1
                              ? `brightness(${diffGain()}) contrast(${1 + (diffGain() - 1) * 0.25})`
                              : undefined,
                        }}
                      >
                        <img
                          src={pair().beforeSrc}
                          alt={`${props.entry.title} (${pair().beforeLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={mediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <img
                          src={pair().afterSrc}
                          alt={`${props.entry.title} (${pair().afterLabel})`}
                          class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
                          classList={{ "pixel-crisp": props.pixel }}
                          style={{ "mix-blend-mode": "difference" }}
                          draggable={false}
                        />
                      </div>
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-rose-600/90 px-2.5 py-0.5 text-xs font-semibold text-white">
                        Pixel Diff ({diffGain()}x)
                      </span>
                    </div>
                  </Show>

                  {/* 2x Zoom Crop */}
                  <Show when={effectiveMode() === "zoom"}>
                    <div
                      ref={stageRef}
                      class="relative flex items-center justify-center overflow-hidden"
                      style={mediaBoxStyle()}
                    >
                      <Show
                        when={props.entry.zoom?.kind === "image" && props.entry.zoom.src}
                        fallback={
                          <img
                            src={pair().afterSrc}
                            alt={`${props.entry.title} zoom`}
                            class="block h-auto w-auto object-contain"
                            style={{ ...mediaBoxStyle(), ...zoomRegionStyle() }}
                            classList={{ "pixel-crisp": props.pixel }}
                            draggable={false}
                          />
                        }
                      >
                        <img
                          src={props.entry.zoom?.src}
                          alt={`${props.entry.title} 2x zoom crop`}
                          class="block h-auto w-auto object-contain"
                          style={mediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                      </Show>
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-medium text-white">
                        {props.entry.zoom?.label ?? "2x zoom crop"}
                      </span>
                    </div>
                  </Show>
                </>
              )}
            </Show>

            {/* CLIP MODE */}
            <Show when={isClip()}>
              <Show
                when={clipIsVideo()}
                fallback={
                  <div
                    ref={stageRef}
                    class="relative flex items-center justify-center overflow-hidden"
                    style={mediaBoxStyle()}
                  >
                    <img
                      src={props.entry.clipSrc}
                      alt={props.entry.title}
                      class="block h-auto w-auto object-contain"
                      style={mediaBoxStyle()}
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                  </div>
                }
              >
                <video
                  ref={videoRef}
                  src={props.entry.clipSrc}
                  poster={props.entry.posterSrc}
                  controls
                  autoplay
                  loop
                  muted={videoMuted()}
                  playsinline
                  class="rounded-lg border border-line bg-black object-contain"
                  style={mediaBoxStyle()}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.playbackRate = videoSpeed();
                    if (props.initialTime && props.initialTime > 0) {
                      e.currentTarget.currentTime = props.initialTime;
                      setVideoTime(props.initialTime);
                    }
                  }}
                  onVolumeChange={(e) => setVideoMuted(e.currentTarget.muted)}
                  onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                />
              </Show>
            </Show>

            {/* VIEWER RENDER BOARD MODE */}
            <Show when={isViewerRender() && activeRender()}>
              {(render) => (
                <div
                  ref={stageRef}
                  class="relative flex items-center justify-center overflow-hidden"
                  style={mediaBoxStyle()}
                >
                  <img
                    src={render().src}
                    alt={render().title}
                    class="block h-auto w-auto object-contain"
                    style={mediaBoxStyle()}
                    classList={{ "pixel-crisp": props.pixel }}
                    draggable={false}
                  />
                </div>
              )}
            </Show>
          </div>

          {/* Bottom metrics, shortcuts & raw asset actions - compact single row on mobile */}
          <div class="shrink-0 flex items-center justify-between gap-2 border-t border-line bg-card/95 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xs sm:flex-wrap sm:px-4">
            <div class="strip-scroll min-w-0 flex-1 items-center gap-1.5">
              <For each={props.entry.metrics.slice(0, 4)}>
                {(metric) => (
                  <span class="inline-flex shrink-0 items-baseline gap-1 rounded-full border border-line bg-bg px-2.5 py-1 whitespace-nowrap tabular-nums">
                    <span class="text-mute">{metric.label}:</span>
                    <strong class="font-medium text-ink">{metric.value}</strong>
                  </span>
                )}
              </For>
              <Show when={props.entry.metrics.length === 0 && props.entry.settings.length > 0}>
                <For each={props.entry.settings.slice(0, 4)}>
                  {(item) => (
                    <span class="shrink-0 whitespace-nowrap rounded-full border border-line bg-bg px-2.5 py-1 text-mute">
                      {item.label}: <code class="text-ink">{item.value}</code>
                    </span>
                  )}
                </For>
              </Show>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <span class="hidden text-[11px] text-mute xl:inline">
                Keys: ←/→ nav · 1-6 modes · D diff · Space blink · Z zoom · P pixel · Esc close
              </span>
              <Show when={activeRawAssetSrc()}>
                {(rawSrc) => (
                  <>
                    <button
                      type="button"
                      class="btn-icon"
                      onClick={() => props.onCopyRawUrl(rawSrc())}
                      aria-label="Copy raw asset URL"
                    >
                      <Copy class="size-3.5" />
                      <span class="max-sm:hidden">Raw URL</span>
                    </button>
                    <a
                      href={rawSrc()}
                      target="_blank"
                      rel="noreferrer"
                      class="btn-icon"
                      title="Open raw asset in new tab"
                      aria-label="Open raw asset in new tab"
                    >
                      <ExternalLink class="size-3.5" />
                    </a>
                  </>
                )}
              </Show>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
