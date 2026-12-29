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
  ExternalLink,
  FlipHorizontal2,
  Grid2x2,
  Layers,
  Link2,
  MoveHorizontal,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { isVideoSrc } from "./ClipPlayer.tsx";
import type { PreviewEntry, PreviewTrack } from "./model.ts";
import { clampSplit, formatTimestamp, type ViewMode } from "./urlState.ts";

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;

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
  const [zoomScale, setZoomScale] = createSignal(1);
  const [videoSpeed, setVideoSpeed] = createSignal<number>(1);
  const [videoTime, setVideoTime] = createSignal(0);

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

  // Navigation items (either render boards for viewer, or entries in track)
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

  // Video playback rate & initial timestamp
  createEffect(() => {
    const v = videoRef;
    if (v) v.playbackRate = videoSpeed();
  });

  // Initialize @panzoom/panzoom whenever stage / mode / entry changes
  createEffect(() => {
    // Track reactive dependencies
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
      contain: "outside",
      excludeClass: "no-panzoom",
      disablePan: mode === "slider" && isCompare(),
    });
    panzoomInstance = pz;

    const onZoom = (event: Event) => {
      const detail = (event as CustomEvent<{ scale: number }>).detail;
      const nextScale = detail?.scale ?? pz.getScale();
      setZoomScale(nextScale);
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
      } else if (event.key === "5" && hasZoomCrop()) {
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
        <Dialog.Overlay class="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs" />
        <Dialog.Content
          aria-label={`Inspect ${props.entry.title}`}
          class="fixed inset-0 z-40 flex flex-col bg-bg/96 backdrop-blur-md outline-none"
        >
          {/* Top toolbar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-card/90 px-4 py-2.5">
        <div class="flex min-w-0 items-center gap-2.5">
          <div class="flex items-center gap-1">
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
            <span class="px-1 text-xs text-mute tabular-nums">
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

          <div class="min-w-0">
            <Dialog.Title class="truncate text-sm font-semibold text-ink sm:text-base">
              {isViewerRender() ? `${props.entry.title} - ${activeRender()?.title ?? ""}` : props.entry.title}
            </Dialog.Title>
            <div class="flex flex-wrap items-center gap-1.5 text-xs text-mute">
              <span>{props.track.title}</span>
              <Show when={props.entry.scene}>
                {(scene) => <code class="rounded bg-track px-1.5 py-0.25">{scene()}</code>}
              </Show>
              <Show when={props.entry.preset}>
                {(preset) => <code class="rounded bg-track px-1.5 py-0.25">{preset()}</code>}
              </Show>
            </div>
          </div>
        </div>

        {/* Mode, Zoom, Share, Close */}
        <div class="flex flex-wrap items-center gap-1.5">
          <Show when={isCompare()}>
            <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Inspection mode">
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
                <span class="max-md:hidden">Toggle</span>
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
              <Show when={hasZoomCrop()}>
                <button
                  type="button"
                  class="btn-icon"
                  aria-pressed={effectiveMode() === "zoom"}
                  onClick={() => props.onChangeMode("zoom")}
                  title="2x Zoom Crop (5)"
                >
                  <ZoomIn class="size-3.5" />
                  <span class="max-md:hidden">2x Crop</span>
                </button>
              </Show>
            </div>
          </Show>

          <Show when={!clipIsVideo()}>
            <div class="flex items-center gap-1 border-l border-line pl-1.5">
              <button
                type="button"
                class="btn-icon px-1.5"
                onClick={() => panzoomInstance?.zoomOut()}
                title="Zoom out (-)"
                aria-label="Zoom out"
              >
                <ZoomOut class="size-3.5" />
              </button>
              <span class="min-w-[2.8rem] text-center text-xs text-ink tabular-nums">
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
                <span class="max-sm:hidden">Pixel</span>
              </button>
            </div>
          </Show>

          <button
            type="button"
            class="btn-icon border-accent/60 text-accent"
            onClick={() => props.onCopyExactLink(clipIsVideo() ? videoTime() : null)}
            title="Copy exact shareable view link"
          >
            <Link2 class="size-3.5" />
            <span class="max-sm:hidden">Copy link</span>
          </button>

          <Dialog.CloseButton
            class="btn-icon px-2"
            title="Close (Esc)"
            aria-label="Close Lightbox"
          >
            <X class="size-4" />
          </Dialog.CloseButton>
        </div>
      </div>

      {/* Sub-bar for pair selection, toggle control, onion opacity, or video controls */}
      <Show
        when={
          (isCompare() &&
            (props.entry.pairs.length > 1 ||
              effectiveMode() === "toggle" ||
              effectiveMode() === "onion")) ||
          clipIsVideo()
        }
      >
        <div class="flex flex-wrap items-center justify-center gap-3 border-b border-line bg-bg/80 px-4 py-1.5 text-xs">
          <Show when={isCompare() && props.entry.pairs.length > 1}>
            <div class="flex items-center gap-1" role="group" aria-label="Baseline pair">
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
                <span class="text-mute">Press Space to flicker</span>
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
                  class="w-40 accent-[var(--accent)]"
                  aria-label="Onion skin blend opacity"
                />
                <span>
                  {pair().afterLabel} ({onionOpacity()}%)
                </span>
              </label>
            )}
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
              <button
                type="button"
                class="btn-icon"
                onClick={() => props.onCopyExactLink(videoTime())}
              >
                <Clock class="size-3.5" />
                <span class="tabular-nums">Copy link at {formatTimestamp(videoTime())}</span>
              </button>
            </div>
          </Show>
        </div>
      </Show>

      {/* Main inspection viewport */}
      <div
        ref={viewportRef}
        class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/90 p-3 select-none"
      >
        {/* COMPARE MODES */}
        <Show when={isCompare() && activePair()}>
          {(pair) => (
            <>
              {/* Slider */}
              <Show when={effectiveMode() === "slider"}>
                <div ref={stageRef} class="relative inline-block max-h-full max-w-full">
                  <img-comparison-slider
                    ref={sliderRef}
                    class="bof3-slider"
                    value={props.split}
                    on:slide={handleSlide}
                    aria-label={`Compare ${props.entry.title}: ${pair().beforeLabel} versus ${pair().afterLabel}`}
                  >
                    <img
                      slot="first"
                      src={pair().beforeSrc}
                      alt={`${props.entry.title} (${pair().beforeLabel})`}
                      class="block max-h-[72vh] w-auto max-w-full object-contain"
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                    <img
                      slot="second"
                      src={pair().afterSrc}
                      alt={`${props.entry.title} (${pair().afterLabel})`}
                      class="block max-h-[72vh] w-auto max-w-full object-contain"
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                    <div slot="handle" class="bof3-handle no-panzoom" aria-hidden="true">
                      <MoveHorizontal class="size-4" />
                    </div>
                  </img-comparison-slider>
                  <span class="pointer-events-none absolute top-2 left-2 z-10 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white">
                    {pair().beforeLabel}
                  </span>
                  <span class="pointer-events-none absolute top-2 right-2 z-10 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white">
                    {pair().afterLabel}
                  </span>
                </div>
              </Show>

              {/* Side-by-Side (synchronized pan & zoom) */}
              <Show when={effectiveMode() === "side"}>
                <div class="grid h-full w-full max-w-7xl grid-cols-1 gap-3 md:grid-cols-2">
                  <div class="relative flex items-center justify-center overflow-hidden rounded-md border border-line bg-black">
                    <img
                      ref={sideLeftRef}
                      src={pair().beforeSrc}
                      alt={`${props.entry.title} (${pair().beforeLabel})`}
                      class="block max-h-[72vh] max-w-full object-contain"
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                    <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white">
                      {pair().beforeLabel}
                    </span>
                  </div>
                  <div class="relative flex items-center justify-center overflow-hidden rounded-md border border-line bg-black">
                    <img
                      ref={sideRightRef}
                      src={pair().afterSrc}
                      alt={`${props.entry.title} (${pair().afterLabel})`}
                      class="block max-h-[72vh] max-w-full object-contain"
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                    <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white">
                      {pair().afterLabel}
                    </span>
                  </div>
                </div>
              </Show>

              {/* Before/After Toggle */}
              <Show when={effectiveMode() === "toggle"}>
                <div
                  ref={stageRef}
                  class="relative inline-block max-h-full max-w-full cursor-pointer"
                  onClick={() => setShowBefore((v) => !v)}
                >
                  <img
                    src={showBefore() ? pair().beforeSrc : pair().afterSrc}
                    alt={`${props.entry.title} (${showBefore() ? pair().beforeLabel : pair().afterLabel})`}
                    class="block max-h-[72vh] w-auto max-w-full object-contain"
                    classList={{ "pixel-crisp": props.pixel }}
                    draggable={false}
                  />
                  <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/80 px-2.5 py-1 text-xs font-semibold text-white">
                    {showBefore() ? pair().beforeLabel : pair().afterLabel} (Space / Click to flip)
                  </span>
                </div>
              </Show>

              {/* Onion Skin */}
              <Show when={effectiveMode() === "onion"}>
                <div ref={stageRef} class="relative inline-block max-h-full max-w-full">
                  <img
                    src={pair().beforeSrc}
                    alt={`${props.entry.title} (${pair().beforeLabel})`}
                    class="block max-h-[72vh] w-auto max-w-full object-contain"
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
                  <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/80 px-2 py-0.5 text-xs font-medium text-white">
                    Onion: {onionOpacity()}% {pair().afterLabel}
                  </span>
                </div>
              </Show>

              {/* 2x Zoom Crop */}
              <Show when={effectiveMode() === "zoom"}>
                <div ref={stageRef} class="relative inline-block max-h-full max-w-full">
                  <Show
                    when={props.entry.zoom?.kind === "image" && props.entry.zoom.src}
                    fallback={
                      <img
                        src={pair().afterSrc}
                        alt={`${props.entry.title} zoom`}
                        class="block max-h-[72vh] w-auto max-w-full object-contain"
                        classList={{ "pixel-crisp": props.pixel }}
                        style={zoomRegionStyle()}
                        draggable={false}
                      />
                    }
                  >
                    <img
                      src={props.entry.zoom?.src}
                      alt={`${props.entry.title} 2x zoom crop`}
                      class="block max-h-[72vh] w-auto max-w-full object-contain"
                      classList={{ "pixel-crisp": props.pixel }}
                      draggable={false}
                    />
                  </Show>
                  <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/80 px-2 py-0.5 text-xs font-medium text-white">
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
              <div ref={stageRef} class="relative inline-block max-h-full max-w-full">
                <img
                  src={props.entry.clipSrc}
                  alt={props.entry.title}
                  class="block max-h-[72vh] w-auto max-w-full object-contain"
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
              muted
              playsinline
              class="max-h-[72vh] max-w-full rounded border border-line bg-black"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = videoSpeed();
                if (props.initialTime && props.initialTime > 0) {
                  e.currentTarget.currentTime = props.initialTime;
                  setVideoTime(props.initialTime);
                }
              }}
              onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
            />
          </Show>
        </Show>

        {/* VIEWER RENDER BOARD MODE */}
        <Show when={isViewerRender() && activeRender()}>
          {(render) => (
            <div ref={stageRef} class="relative inline-block max-h-full max-w-full">
              <img
                src={render().src}
                alt={render().title}
                class="block max-h-[72vh] w-auto max-w-full object-contain"
                classList={{ "pixel-crisp": props.pixel }}
                draggable={false}
              />
            </div>
          )}
        </Show>
      </div>

      {/* Bottom metrics, shortcuts & raw asset actions */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-card/95 px-4 py-2 text-xs">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <For each={props.entry.metrics}>
            {(metric) => (
              <span class="inline-flex items-baseline gap-1 rounded border border-line bg-bg px-2 py-0.5 tabular-nums">
                <span class="text-mute">{metric.label}:</span>
                <strong class="font-medium text-ink">{metric.value}</strong>
              </span>
            )}
          </For>
          <Show when={props.entry.metrics.length === 0 && props.entry.settings.length > 0}>
            <For each={props.entry.settings.slice(0, 6)}>
              {(item) => (
                <span class="text-mute">
                  {item.label}: <code class="text-ink">{item.value}</code>
                </span>
              )}
            </For>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="hidden text-[11px] text-mute xl:inline">
            Shortcuts: ←/→ nav · 1-5 modes · Space toggle · Z zoom · P pixel · Wheel zoom · Esc close
          </span>
          <Show when={activeRawAssetSrc()}>
            {(rawSrc) => (
              <>
                <button
                  type="button"
                  class="btn-icon"
                  onClick={() => props.onCopyRawUrl(rawSrc())}
                >
                  <Copy class="size-3.5" />
                  <span>Copy raw URL</span>
                </button>
                <a
                  href={rawSrc()}
                  target="_blank"
                  rel="noreferrer"
                  class="btn-icon"
                  title="Open raw asset in new tab"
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
