import { Dialog } from "@kobalte/core/dialog";
import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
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
import { Badge, Button, buttonStyles, Kbd } from "../ui/index.ts";
import { isVideoSrc } from "./ClipPlayer.tsx";
import type { PreviewEntry, PreviewTrack } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { CompareStage } from "./CompareStage.tsx";
import { clampSplit, formatTimestamp, type ViewMode } from "./urlState.ts";
import { cleanDisplayTitle } from "./workbench.ts";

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
  const [draggingSplit, setDraggingSplit] = createSignal(false);
  const [spacePanning, setSpacePanning] = createSignal(false);
  const [videoSpeed, setVideoSpeed] = createSignal<number>(1);
  const [videoTime, setVideoTime] = createSignal(0);
  const [videoMuted, setVideoMuted] = createSignal(true);
  const [vpSize, setVpSize] = createSignal({ w: 960, h: 540 });
  const openedAt = typeof performance !== "undefined" ? performance.now() : 0;

  let viewportRef: HTMLDivElement | undefined;
  let stageRef: HTMLDivElement | undefined;
  let wipeStageRef: HTMLDivElement | undefined;
  let sideLeftRef: HTMLImageElement | undefined;
  let sideRightRef: HTMLImageElement | undefined;
  let videoRef: HTMLVideoElement | undefined;
  let panzoomInstance: PanzoomObject | null = null;
  let panzoomRightInstance: PanzoomObject | null = null;
  let syncingSide = false;

  const isCompare = () => props.entry.kind === "compare" && props.entry.pairs.length > 0;
  const isClip = () => props.entry.kind === "clip";
  const hasPairedClipVideos = () =>
    isClip() && Boolean(props.entry.beforeVideoSrc && props.entry.afterVideoSrc);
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
      if (panzoomRightInstance && panzoomRightInstance.getScale() <= 1.01) {
        panzoomRightInstance.pan(0, 0, { force: true });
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
    const cellW = isRow ? Math.max(100, Math.floor((w - 10) / 2) - 2) : w - 2;
    const cellH = isRow ? h - 2 : Math.max(100, Math.floor((h - 10) / 2) - 2);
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

  // Video playback rate & mute sync
  createEffect(() => {
    const v = videoRef;
    if (v) {
      v.playbackRate = videoSpeed();
      v.muted = videoMuted();
    }
  });

  const setZoomTo = (targetScale: number) => {
    if (!panzoomInstance) return;
    if (targetScale <= 1.01) {
      panzoomInstance.reset({ animate: true });
      panzoomRightInstance?.reset({ animate: true });
      setZoomScale(1);
      return;
    }
    panzoomInstance.zoom(targetScale, { animate: true });
    panzoomRightInstance?.zoom(targetScale, { animate: true });
    setZoomScale(targetScale);
  };

  // Initialize @panzoom/panzoom with zero-conflict Slider & synchronized Side-by-Side (BOTH panes!)
  createEffect(() => {
    const mode = effectiveMode();
    const entryId = props.entry.id;
    const rIdx = activeRenderIdx();
    const video = clipIsVideo();
    void entryId;
    void rIdx;

    panzoomInstance?.destroy();
    panzoomInstance = null;
    panzoomRightInstance?.destroy();
    panzoomRightInstance = null;
    setZoomScale(1);

    if (video) return;
    const viewport = viewportRef;
    if (!viewport) return;

    if (mode === "side" && isCompare()) {
      const left = sideLeftRef;
      const right = sideRightRef;
      if (!left || !right) return;

      const pzLeft = Panzoom(left, {
        minScale: 1,
        maxScale: 8,
        step: 0.35,
        excludeClass: "no-panzoom",
      });
      const pzRight = Panzoom(right, {
        minScale: 1,
        maxScale: 8,
        step: 0.35,
        excludeClass: "no-panzoom",
      });
      panzoomInstance = pzLeft;
      panzoomRightInstance = pzRight;
      pzLeft.reset({ animate: false });
      pzRight.reset({ animate: false });

      const mirror = (from: PanzoomObject, to: PanzoomObject) => {
        if (syncingSide) return;
        syncingSide = true;
        try {
          const s = from.getScale();
          const p = from.getPan();
          setZoomScale(s);
          to.zoom(s, { animate: false, silent: true });
          to.pan(p.x, p.y, { animate: false, force: true, silent: true });
        } finally {
          syncingSide = false;
        }
      };

      const onLeftChange = () => mirror(pzLeft, pzRight);
      const onRightChange = () => mirror(pzRight, pzLeft);

      const onWheel = (event: WheelEvent) => {
        event.preventDefault();
        pzLeft.zoomWithWheel(event);
        mirror(pzLeft, pzRight);
      };

      left.addEventListener("panzoomchange", onLeftChange);
      right.addEventListener("panzoomchange", onRightChange);
      viewport.addEventListener("wheel", onWheel, { passive: false });

      onCleanup(() => {
        left.removeEventListener("panzoomchange", onLeftChange);
        right.removeEventListener("panzoomchange", onRightChange);
        viewport.removeEventListener("wheel", onWheel);
        pzLeft.destroy();
        pzRight.destroy();
        if (panzoomInstance === pzLeft) panzoomInstance = null;
        if (panzoomRightInstance === pzRight) panzoomRightInstance = null;
      });
      return;
    }

    const target = stageRef;
    if (!target) return;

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
        pz.setOptions({ disablePan: !spacePanning() && nextScale <= 1.02 });
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      pz.zoomWithWheel(event);
    };

    target.addEventListener("panzoomzoom", onZoom);
    viewport.addEventListener("wheel", onWheel, { passive: false });

    onCleanup(() => {
      target.removeEventListener("panzoomzoom", onZoom);
      viewport.removeEventListener("wheel", onWheel);
      pz.destroy();
      if (panzoomInstance === pz) panzoomInstance = null;
    });
  });

  // Update panzoom disablePan when Space-drag panning is held in slider mode
  createEffect(() => {
    const mode = effectiveMode();
    if (mode === "slider" && isCompare() && panzoomInstance) {
      panzoomInstance.setOptions({
        disablePan: !spacePanning() && zoomScale() <= 1.02,
      });
    }
  });

  // Global keyboard shortcuts inside Lightbox (including Space hold to pan when zoomed)
  createEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if (inInput) return;

      if (event.key === " " && effectiveMode() === "slider" && zoomScale() > 1.02) {
        event.preventDefault();
        setSpacePanning(true);
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navInfo().goPrev();
        return;
      }
      if (event.key === "ArrowRight") {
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
          setZoomTo(zoomScale() > 1.2 ? 1 : 2);
        }
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        setZoomTo(1);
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
      if (event.key === " " || event.key === "j" || event.key === "J") {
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

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") setSpacePanning(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    onCleanup(() => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    });
  });

  // Pointer-captured wipe drag inside Lightbox:
  // - At 1.0x (not zoomed): dragging anywhere drags the wipe divider.
  // - When zoomed (> 1.02x): dragging the 48px divider hit-zone moves the wipe; dragging elsewhere pans!
  const updateSplitFromClientX = (clientX: number) => {
    const el = wipeStageRef;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    const next = clampSplit(Math.round(pct * 10) / 10);
    if (next !== props.split) props.onChangeSplit(next);
  };

  const startSplitDrag = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (spacePanning()) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture?.(e.pointerId);
    setDraggingSplit(true);
    updateSplitFromClientX(e.clientX);
  };

  const moveSplitDrag = (e: PointerEvent) => {
    if (!draggingSplit()) return;
    e.stopPropagation();
    updateSplitFromClientX(e.clientX);
  };

  const endSplitDrag = (e: PointerEvent) => {
    if (!draggingSplit()) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture?.(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    setDraggingSplit(false);
  };

  const onStagePointerDown = (e: PointerEvent) => {
    if (zoomScale() <= 1.02 && !spacePanning()) {
      startSplitDrag(e);
    }
  };

  const onStageDblClick = () => {
    if (!panzoomInstance) return;
    if (zoomScale() > 1.15) {
      setZoomTo(1);
    } else {
      setZoomTo(2);
    }
  };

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
          aria-label={`Inspect ${cleanDisplayTitle(props.entry.title)}`}
          onInteractOutside={(e) => {
            if (typeof performance !== "undefined" && performance.now() - openedAt < 160) {
              e.preventDefault();
            }
          }}
          class="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] max-h-[100dvh] max-w-[100dvw] flex-col overflow-hidden bg-bg/96 backdrop-blur-md outline-none"
        >
          {/* Top toolbar - compact non-wrapping rows on 360px phones */}
          <div class="shrink-0 flex flex-col gap-1.5 border-b border-line bg-panel/95 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-md sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:px-4 sm:py-2">
            <div class="flex min-w-0 items-center justify-between gap-1.5 sm:flex-1 sm:justify-start sm:gap-2">
              <div class="flex shrink-0 items-center gap-1">
                <Button
                  variant="subtle"
                  size="icon"
                  disabled={!navInfo().hasPrev}
                  onClick={() => navInfo().goPrev()}
                  title="Previous (Left Arrow)"
                  aria-label="Previous item"
                >
                  <ChevronLeft class="size-4" />
                </Button>
                <span class="px-1 font-mono text-xs text-mute tabular-nums">
                  {navInfo().index + 1}/{navInfo().total}
                </span>
                <Button
                  variant="subtle"
                  size="icon"
                  disabled={!navInfo().hasNext}
                  onClick={() => navInfo().goNext()}
                  title="Next (Right Arrow)"
                  aria-label="Next item"
                >
                  <ChevronRight class="size-4" />
                </Button>
              </div>

              <div class="min-w-0 flex-1">
                <Dialog.Title class="truncate text-sm font-semibold tracking-tight text-ink sm:text-[15px]">
                  {isViewerRender()
                    ? `${cleanDisplayTitle(props.entry.title)} - ${activeRender()?.title ?? ""}`
                    : cleanDisplayTitle(props.entry.title)}
                </Dialog.Title>
                <div class="hidden flex-wrap items-center gap-1.5 text-xs text-mute sm:flex">
                  <span class="truncate">{props.track.title}</span>
                  <Show when={props.entry.scene}>
                    {(scene) => <Badge variant="mono" size="xs">{scene()}</Badge>}
                  </Show>
                  <Show when={props.entry.preset}>
                    {(preset) => <Badge variant="accent" size="xs">{preset()}</Badge>}
                  </Show>
                </div>
              </div>

              <Dialog.CloseButton
                class={buttonStyles({ variant: "ghost", size: "icon", class: "sm:hidden" })}
                title="Close (Esc)"
                aria-label="Close Lightbox"
              >
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>

            {/* Mode, Zoom (Fit | 1.5x | 2x | 4x), Share, Close */}
            <div class="strip-scroll items-center gap-1.5">
              <Show when={isCompare()}>
                <div
                  class="flex shrink-0 flex-nowrap items-center gap-0.5 rounded-lg border border-line bg-bg p-0.5"
                  role="group"
                  aria-label="Inspection mode"
                >
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-pressed={effectiveMode() === "slider"}
                    onClick={() => props.onChangeMode("slider")}
                    title="Slider (1)"
                  >
                    <SlidersHorizontal class="size-3.5" />
                    <span class="max-md:hidden">Slider</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-pressed={effectiveMode() === "side"}
                    onClick={() => props.onChangeMode("side")}
                    title="Side-by-Side (2)"
                  >
                    <Columns2 class="size-3.5" />
                    <span class="max-md:hidden">Side</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-pressed={effectiveMode() === "toggle"}
                    onClick={() => props.onChangeMode("toggle")}
                    title="Before/After Blink (3, Space, J)"
                  >
                    <FlipHorizontal2 class="size-3.5" />
                    <span class="max-md:hidden">Blink</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-pressed={effectiveMode() === "onion"}
                    onClick={() => props.onChangeMode("onion")}
                    title="Onion Skin (4)"
                  >
                    <Layers class="size-3.5" />
                    <span class="max-md:hidden">Onion</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-pressed={effectiveMode() === "diff"}
                    onClick={() => props.onChangeMode("diff")}
                    title="Highlight pixel differences (D / 5)"
                  >
                    <Diff class="size-3.5" />
                    <span class="max-md:hidden">Diff</span>
                  </Button>
                  <Show when={hasZoomCrop()}>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-pressed={effectiveMode() === "zoom"}
                      onClick={() => props.onChangeMode("zoom")}
                      title="2x Zoom Crop (6)"
                    >
                      <ZoomIn class="size-3.5" />
                      <span class="max-md:hidden">2x Crop</span>
                    </Button>
                  </Show>
                </div>
              </Show>

              <Show when={!clipIsVideo()}>
                <div class="hidden items-center gap-1 border-l border-line pl-1.5 sm:flex">
                  <Button
                    variant="subtle"
                    size="icon"
                    class="h-7 min-w-7"
                    onClick={() => panzoomInstance?.zoomOut()}
                    title="Zoom out (-)"
                    aria-label="Zoom out"
                  >
                    <ZoomOut class="size-3.5" />
                  </Button>
                  <span class="min-w-[2.6rem] text-center font-mono text-xs text-ink tabular-nums">
                    {zoomScale().toFixed(1)}x
                  </span>
                  <Button
                    variant="subtle"
                    size="icon"
                    class="h-7 min-w-7"
                    onClick={() => panzoomInstance?.zoomIn()}
                    title="Zoom in (+)"
                    aria-label="Zoom in"
                  >
                    <ZoomIn class="size-3.5" />
                  </Button>
                  <div class="hidden items-center gap-0.5 lg:flex" role="group" aria-label="Quick zoom presets">
                    <Button
                      variant="subtle"
                      size="xs"
                      aria-pressed={zoomScale() <= 1.05}
                      onClick={() => setZoomTo(1)}
                      title="Fit to viewport (0)"
                    >
                      Fit
                    </Button>
                    <Button
                      variant="subtle"
                      size="xs"
                      class="font-mono tabular-nums"
                      aria-pressed={Math.abs(zoomScale() - 1.5) < 0.15}
                      onClick={() => setZoomTo(1.5)}
                      title="1.5x zoom"
                    >
                      1.5x
                    </Button>
                    <Button
                      variant="subtle"
                      size="xs"
                      class="font-mono tabular-nums"
                      aria-pressed={Math.abs(zoomScale() - 2) < 0.15}
                      onClick={() => setZoomTo(2)}
                      title="2x zoom"
                    >
                      2x
                    </Button>
                    <Button
                      variant="subtle"
                      size="xs"
                      class="font-mono tabular-nums"
                      aria-pressed={Math.abs(zoomScale() - 4) < 0.2}
                      onClick={() => setZoomTo(4)}
                      title="4x pixel inspection"
                    >
                      4x
                    </Button>
                  </div>
                  <Button
                    variant="subtle"
                    size="icon"
                    class="h-7 min-w-7"
                    onClick={() => setZoomTo(1)}
                    title="Reset zoom (0)"
                    aria-label="Reset zoom"
                  >
                    <RotateCcw class="size-3.5" />
                  </Button>
                  <Button
                    variant="subtle"
                    size="xs"
                    aria-pressed={props.pixel}
                    onClick={() => props.onTogglePixel()}
                    title="Toggle sharp pixel scaling (P)"
                  >
                    <Grid2x2 class="size-3.5" />
                    <span class="max-xl:hidden">Pixel</span>
                  </Button>
                </div>
              </Show>

              <ShareMenu
                compact={true}
                accent={true}
                payload={{
                  title: cleanDisplayTitle(props.entry.title),
                  pr: props.track.pr,
                  domain: props.track.category,
                  trackId: props.track.id,
                  pairLabel: activePair()?.label,
                  preset: props.entry.preset,
                  mp4Path: clipIsVideo()
                    ? props.entry.afterVideoSrc ?? props.entry.clipSrc
                    : undefined,
                  beforeMp4Path: clipIsVideo() ? props.entry.beforeVideoSrc : undefined,
                  gifPath: props.entry.gifSrc,
                  imagePath: !clipIsVideo() ? activeRawAssetSrc() : undefined,
                  beforeImagePath: !clipIsVideo() ? activePair()?.beforeSrc : undefined,
                }}
              />

              <Dialog.CloseButton
                class={buttonStyles({ variant: "subtle", size: "icon", class: "hidden sm:inline-flex" })}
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
              (clipIsVideo() && !hasPairedClipVideos())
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
                    <span class="hidden text-mute sm:inline">Press Space or J to blink</span>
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
                  <span class="font-medium text-rose-300">Diff Boost:</span>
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
                  <span class="hidden text-mute sm:inline">Black means identical pixels</span>
                </div>
              </Show>

              <Show when={clipIsVideo() && !hasPairedClipVideos()}>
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
                  <Show when={props.entry.hasAudio === true}>
                    <button
                      type="button"
                      class="btn-icon"
                      classList={{ "border-accent/70 bg-accent/16 text-accent": !videoMuted() }}
                      aria-pressed={!videoMuted()}
                      onClick={() => setVideoMuted((v) => !v)}
                      title={videoMuted() ? "Unmute engine audio" : "Mute engine audio"}
                    >
                      <Show when={videoMuted()} fallback={<Volume2 class="size-3.5" />}>
                        <VolumeX class="size-3.5" />
                      </Show>
                      <span>{videoMuted() ? "Engine audio" : "Audio On"}</span>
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

          {/* Main inspection viewport: maximized fill (p-1 sm:p-2) */}
          <div
            ref={viewportRef}
            class="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-black/94 p-1 select-none sm:p-2"
          >
            {/* COMPARE MODES */}
            <Show when={isCompare() && activePair()}>
              {(pair) => (
                <>
                  {/* Zero-Conflict Slider + Panzoom */}
                  <Show when={effectiveMode() === "slider"}>
                    <div
                      ref={stageRef}
                      onDblClick={onStageDblClick}
                      class="relative flex max-h-full max-w-full items-center justify-center overflow-hidden"
                      classList={{
                        "cursor-grab active:cursor-grabbing": zoomScale() > 1.02 || spacePanning(),
                        "cursor-ew-resize": zoomScale() <= 1.02 && !spacePanning(),
                      }}
                      style={mediaBoxStyle()}
                    >
                      <div
                        ref={wipeStageRef}
                        data-dragging={draggingSplit() ? "true" : "false"}
                        data-split={Math.round(props.split)}
                        onPointerDown={onStagePointerDown}
                        onPointerMove={moveSplitDrag}
                        onPointerUp={endSplitDrag}
                        onPointerCancel={endSplitDrag}
                        class="relative flex items-center justify-center touch-none"
                        style={mediaBoxStyle()}
                        aria-label={`Compare ${props.entry.title}: ${pair().beforeLabel} versus ${pair().afterLabel}`}
                      >
                        <img
                          src={pair().beforeSrc}
                          alt={`${props.entry.title} (${pair().beforeLabel})`}
                          class="pointer-events-none block h-auto w-auto object-contain"
                          style={mediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <img
                          src={pair().afterSrc}
                          alt={`${props.entry.title} (${pair().afterLabel})`}
                          class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
                          style={{
                            ...mediaBoxStyle(),
                            "clip-path": `inset(0 0 0 ${props.split}%)`,
                          }}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />

                        {/* 48px-wide divider & handle hit-zone: ALWAYS drags split without fighting panzoom */}
                        <div
                          class="no-panzoom absolute top-0 bottom-0 z-20 w-12 -translate-x-1/2 cursor-ew-resize touch-none"
                          style={{ left: `${props.split}%` }}
                          onPointerDown={startSplitDrag}
                          onPointerMove={moveSplitDrag}
                          onPointerUp={endSplitDrag}
                          onPointerCancel={endSplitDrag}
                        >
                          <div class="bof3-wipe-line left-1/2" />
                          <div
                            class="bof3-handle pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          >
                            <MoveHorizontal class="size-4" />
                          </div>
                        </div>

                        <span
                          class="pointer-events-none absolute top-2 left-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2 py-0.5 text-[11px] font-medium text-white transition-opacity duration-150 sm:px-2.5 sm:text-xs"
                          classList={{ "opacity-25": draggingSplit() }}
                        >
                          {pair().beforeLabel}
                        </span>
                        <span
                          class="pointer-events-none absolute top-2 right-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2 py-0.5 text-[11px] font-semibold text-accent transition-opacity duration-150 sm:px-2.5 sm:text-xs"
                          classList={{ "opacity-25": draggingSplit() }}
                        >
                          {pair().afterLabel}
                        </span>
                      </div>
                    </div>
                  </Show>

                  {/* Side-by-Side (BOTH panes synchronized for pan & zoom!) */}
                  <Show when={effectiveMode() === "side"}>
                    <div
                      class="grid max-h-full max-w-full grid-cols-1 gap-2 md:grid-cols-2"
                      style={mediaBoxStyle()}
                    >
                      <div
                        data-side-pane="left"
                        onDblClick={onStageDblClick}
                        class="relative flex min-h-0 min-w-0 cursor-grab items-center justify-center overflow-hidden rounded-lg border border-line bg-black active:cursor-grabbing"
                      >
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
                      <div
                        data-side-pane="right"
                        onDblClick={onStageDblClick}
                        class="relative flex min-h-0 min-w-0 cursor-grab items-center justify-center overflow-hidden rounded-lg border border-line bg-black active:cursor-grabbing"
                      >
                        <img
                          ref={sideRightRef}
                          src={pair().afterSrc}
                          alt={`${props.entry.title} (${pair().afterLabel})`}
                          class="block h-auto w-auto object-contain"
                          style={sideMediaBoxStyle()}
                          classList={{ "pixel-crisp": props.pixel }}
                          draggable={false}
                        />
                        <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-xs font-semibold text-accent">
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
                        {showBefore() ? pair().beforeLabel : pair().afterLabel} (Space / J / Click)
                      </span>
                    </div>
                  </Show>

                  {/* Onion Skin */}
                  <Show when={effectiveMode() === "onion"}>
                    <div
                      ref={stageRef}
                      onDblClick={onStageDblClick}
                      class="relative flex cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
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
                      onDblClick={onStageDblClick}
                      class="relative flex cursor-grab items-center justify-center overflow-hidden rounded-lg border border-rose-500/40 bg-black active:cursor-grabbing"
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
                      onDblClick={onStageDblClick}
                      class="relative flex cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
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

            {/* CLIP MODE (Supports SyncMediaCompare when paired videos exist!) */}
            <Show when={isClip()}>
              <Show
                when={hasPairedClipVideos()}
                fallback={
                  <Show
                    when={clipIsVideo()}
                    fallback={
                      <div
                        ref={stageRef}
                        onDblClick={onStageDblClick}
                        class="relative flex cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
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
                      preload="auto"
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
                }
              >
                <div class="max-h-full w-full max-w-[110rem] overflow-y-auto overscroll-contain rounded-lg bg-bg p-2">
                  <CompareStage
                    title={props.entry.title}
                    beforeVideoSrc={props.entry.beforeVideoSrc}
                    afterVideoSrc={props.entry.afterVideoSrc}
                    videoSrc={props.entry.clipSrc}
                    posterSrc={props.entry.posterSrc}
                    gifSrc={props.entry.gifSrc}
                    beforeLabel={props.entry.beforeLabel}
                    afterLabel={props.entry.afterLabel}
                    hasAudio={props.entry.hasAudio}
                    audioNote={props.entry.audioNote}
                    autoplayInView={true}
                    initialTime={props.initialTime}
                    onCopyTimestamp={(t) => props.onCopyExactLink(t)}
                  />
                </div>
              </Show>
            </Show>

            {/* VIEWER RENDER BOARD MODE */}
            <Show when={isViewerRender() && activeRender()}>
              {(render) => (
                <div
                  ref={stageRef}
                  onDblClick={onStageDblClick}
                  class="relative flex cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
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

          {/* Bottom metrics, shortcuts & raw asset actions */}
          <div class="shrink-0 flex items-center justify-between gap-2 border-t border-line bg-panel/95 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xs sm:flex-wrap sm:px-4">
            <div class="strip-scroll min-w-0 flex-1 items-center gap-1.5">
              <For each={props.entry.metrics.slice(0, 4)}>
                {(metric) => (
                  <Badge variant="neutral" size="sm" pill class="shrink-0">
                    <span class="text-mute">{metric.label}:</span>
                    <strong class="font-mono text-[11px] font-medium text-ink">
                      {metric.value}
                    </strong>
                  </Badge>
                )}
              </For>
              <Show when={props.entry.metrics.length === 0 && props.entry.settings.length > 0}>
                <For each={props.entry.settings.slice(0, 4)}>
                  {(item) => (
                    <Badge variant="neutral" size="sm" pill class="shrink-0 text-mute">
                      <span>{item.label}:</span>
                      <code class="text-ink">{item.value}</code>
                    </Badge>
                  )}
                </For>
              </Show>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <span class="hidden items-center gap-1.5 text-[11px] text-mute xl:inline-flex">
                <Kbd class="font-sans">←</Kbd>
                <Kbd class="font-sans">→</Kbd> nav
                <span class="text-line">·</span>
                <Kbd>1-6</Kbd> modes
                <span class="text-line">·</span>
                <Kbd>Space</Kbd> blink
                <span class="text-line">·</span>
                <Kbd>Z</Kbd> zoom
                <span class="text-line">·</span>
                <Kbd>Esc</Kbd> close
              </span>
              <Show when={activeRawAssetSrc()}>
                {(rawSrc) => (
                  <>
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={() => props.onCopyRawUrl(rawSrc())}
                      aria-label="Copy raw asset URL"
                    >
                      <Copy class="size-3" />
                      <span class="max-sm:hidden">Raw URL</span>
                    </Button>
                    <a
                      href={rawSrc()}
                      target="_blank"
                      rel="noreferrer"
                      class={buttonStyles({ variant: "subtle", size: "icon", class: "h-6.5 min-w-6.5" })}
                      title="Open raw asset in new tab"
                      aria-label="Open raw asset in new tab"
                    >
                      <ExternalLink class="size-3" />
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
