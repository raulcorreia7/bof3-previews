import {
  Columns2,
  Diff,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from "lucide-solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { PreviewEntry } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { buildShareUrl, clampSplit, formatItemRef, type ViewMode } from "./urlState.ts";

export interface CompareActionPayload {
  entry: PreviewEntry;
  mode: ViewMode;
  pairId?: string;
  split: number;
}

type CardCompareMode = "slider" | "side" | "diff";

const DIFF_GAINS = [1, 4, 8] as const;

export function CompareSlider(props: {
  entry: PreviewEntry;
  compact?: boolean;
  highlighted?: boolean;
  trackPr?: string;
  onOpenLightbox: (payload: CompareActionPayload) => void;
  onCopyLink?: (payload: CompareActionPayload) => void;
}) {
  const [split, setSplit] = createSignal(50);
  const [dragging, setDragging] = createSignal(false);
  const [hoverScrub, setHoverScrub] = createSignal(false);
  const [pairIndex, setPairIndex] = createSignal(0);
  const [zoomed, setZoomed] = createSignal(false);
  const [cardMode, setCardMode] = createSignal<CardCompareMode>("slider");
  const [diffGain, setDiffGain] = createSignal<number>(4);

  let wipeRef: HTMLDivElement | undefined;
  let downX = 0;
  let downY = 0;

  const activePair = createMemo(() => props.entry.pairs[pairIndex()] ?? props.entry.pairs[0]);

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
    const el = e.currentTarget as HTMLDivElement;
    el.setPointerCapture?.(e.pointerId);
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
    if (el.hasPointerCapture?.(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    const travel = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (travel <= 5) {
      updateSplitFromClientX(e.clientX);
    }
    setDragging(false);
  };

  const onStageClickOpenLightbox = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    downX = e.clientX;
    downY = e.clientY;
  };

  const onStageUpOpenLightbox = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 5) {
      props.onOpenLightbox(currentPayload());
    }
  };

  const currentPayload = (): CompareActionPayload => ({
    entry: props.entry,
    mode:
      cardMode() === "diff"
        ? "diff"
        : cardMode() === "side"
          ? "side"
          : zoomed() && props.entry.zoom
            ? "zoom"
            : "slider",
    pairId: activePair()?.id !== "default" ? activePair()?.id : undefined,
    split: split(),
  });

  const zoomStyle = createMemo(() => {
    const z = props.entry.zoom;
    if (!zoomed() || !z || z.kind !== "region") return undefined;
    return {
      transform: `scale(${z.scale})`,
      "transform-origin": `${(z.x * 100).toFixed(1)}% ${(z.y * 100).toFixed(1)}%`,
    };
  });

  const deepLink = () => {
    if (typeof window === "undefined") return undefined;
    const p = currentPayload();
    return buildShareUrl(window.location.href, {
      view: "compare",
      track: props.entry.trackId,
      item: formatItemRef(props.entry.trackId, props.entry.id),
      mode: p.mode,
      pair: p.pairId ?? null,
      split: p.split,
    });
  };

  return (
    <article
      id={`item-${props.entry.trackId}-${props.entry.id}`}
      class="card flex flex-col gap-3 p-3.5 transition-all"
      classList={{
        "border-accent ring-1 ring-accent/40": Boolean(props.highlighted),
        "p-3 gap-2": Boolean(props.compact),
      }}
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <h3 class="text-sm leading-snug font-semibold text-ink sm:text-base">
            <button
              type="button"
              onClick={() => props.onOpenLightbox(currentPayload())}
              class="group inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              title="Open in Fullscreen Lightbox"
            >
              <span class="truncate">{props.entry.title}</span>
              <Maximize2 class="size-3.5 shrink-0 text-mute transition-colors group-hover:text-accent" />
            </button>
          </h3>
          <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-mute">
            <span class="rounded-full border border-line bg-bg/80 px-2 py-0.5 text-[11px] text-ink">
              {props.entry.category}
            </span>
            <Show when={props.entry.scene}>
              {(scene) => (
                <button
                  type="button"
                  onClick={() => props.onOpenLightbox(currentPayload())}
                  class="cursor-pointer rounded bg-track px-1.5 py-0.5 font-mono text-xs text-mute transition-colors hover:bg-accent/15 hover:text-accent"
                  title="Open in Fullscreen Lightbox"
                >
                  {scene()}
                </button>
              )}
            </Show>
            <Show when={props.entry.preset}>
              {(preset) => <code class="rounded bg-track px-1.5 py-0.5">{preset()}</code>}
            </Show>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <Show when={props.entry.pairs.length > 1}>
            <div class="flex flex-wrap gap-1" role="group" aria-label="Comparison baseline">
              <For each={props.entry.pairs}>
                {(pair, index) => (
                  <button
                    type="button"
                    class="btn-icon"
                    aria-pressed={pairIndex() === index()}
                    onClick={() => setPairIndex(index())}
                  >
                    {pair.label}
                  </button>
                )}
              </For>
            </div>
          </Show>

          {/* Compact inline mode pills: Slider | Side-by-Side | Diff */}
          <div
            class="inline-flex items-center gap-0.5 rounded-lg border border-line bg-bg/80 p-0.5"
            role="group"
            aria-label="Compare mode"
          >
            <button
              type="button"
              class="btn-icon rounded-md border-0 px-2 py-0.5 text-[11px]"
              aria-pressed={cardMode() === "slider"}
              onClick={() => setCardMode("slider")}
              title="Interactive wipe slider"
            >
              <SlidersHorizontal class="size-3" />
              <span class="max-sm:hidden">Slider</span>
            </button>
            <button
              type="button"
              class="btn-icon rounded-md border-0 px-2 py-0.5 text-[11px]"
              aria-pressed={cardMode() === "side"}
              onClick={() => setCardMode("side")}
              title="Side-by-Side view"
            >
              <Columns2 class="size-3" />
              <span class="max-sm:hidden">Side-by-Side</span>
            </button>
            <button
              type="button"
              class="btn-icon rounded-md border-0 px-2 py-0.5 text-[11px]"
              aria-pressed={cardMode() === "diff"}
              onClick={() => setCardMode("diff")}
              title="Pixel-diff bug-hunting mode"
            >
              <Diff class="size-3" />
              <span class="max-sm:hidden">Diff</span>
            </button>
          </div>

          <Show when={cardMode() === "slider" && !zoomed()}>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={hoverScrub()}
              onClick={() => setHoverScrub((v) => !v)}
              title="Hover-Scrub: move cursor to glide wipe without clicking (H)"
            >
              <MousePointer2 class="size-3.5" />
              <span class="max-lg:hidden">Hover</span>
            </button>
          </Show>

          <Show when={cardMode() === "diff"}>
            <div class="flex items-center gap-0.5" role="group" aria-label="Diff amplification">
              <For each={DIFF_GAINS}>
                {(gain) => (
                  <button
                    type="button"
                    class="btn-icon px-1.5 py-0.5 text-[10px] tabular-nums"
                    aria-pressed={diffGain() === gain}
                    onClick={() => setDiffGain(gain)}
                  >
                    {gain}x
                  </button>
                )}
              </For>
            </div>
          </Show>

          <Show when={cardMode() === "slider" ? props.entry.zoom : undefined}>
            {(zoom) => (
              <button
                type="button"
                class="btn-icon"
                aria-pressed={zoomed()}
                onClick={() => setZoomed((v) => !v)}
                title={zoomed() ? "Reset zoom" : zoom().label}
              >
                <Show when={zoomed()} fallback={<ZoomIn class="size-3.5" />}>
                  <ZoomOut class="size-3.5" />
                </Show>
                <span class="max-sm:hidden">{zoomed() ? "1x" : zoom().label}</span>
              </button>
            )}
          </Show>

          <ShareMenu
            compact={true}
            payload={{
              title: props.entry.title,
              pr: props.trackPr,
              domain: props.entry.category,
              trackId: props.entry.trackId,
              pairLabel: activePair()?.label,
              preset: props.entry.preset,
              deepLink: deepLink(),
              imagePath: activePair()?.afterSrc,
            }}
          />

          <button
            type="button"
            class="btn-icon"
            title="Inspect fullscreen in Lightbox"
            aria-label={`Expand ${props.entry.title} in Lightbox`}
            onClick={() => props.onOpenLightbox(currentPayload())}
          >
            <Maximize2 class="size-3.5" />
            <span class="max-sm:hidden">Inspect</span>
          </button>
        </div>
      </div>

      <Show when={activePair()}>
        {(pair) => (
          <>
            {/* DIFF MODE */}
            <Show when={cardMode() === "diff"}>
              <div
                onPointerDown={onStageClickOpenLightbox}
                onPointerUp={onStageUpOpenLightbox}
                class="relative w-full cursor-zoom-in overflow-hidden rounded-xl border border-rose-500/40 bg-[#06090f] select-none"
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
                    src={pair().beforeSrc}
                    alt={`${props.entry.title} (${pair().beforeLabel})`}
                    class="block h-auto w-full object-contain"
                    draggable={false}
                  />
                  <img
                    src={pair().afterSrc}
                    alt={`${props.entry.title} (${pair().afterLabel})`}
                    class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
                    style={{ "mix-blend-mode": "difference" }}
                    draggable={false}
                  />
                </div>
                <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-rose-600/90 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  Pixel Diff ({diffGain()}x)
                </span>
                <span class="pointer-events-none absolute right-2 bottom-2 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] text-white/90">
                  Black = identical (0 LSB)
                </span>
              </div>
            </Show>

            {/* SIDE-BY-SIDE MODE */}
            <Show when={cardMode() === "side"}>
              <div
                onPointerDown={onStageClickOpenLightbox}
                onPointerUp={onStageUpOpenLightbox}
                class="grid cursor-zoom-in grid-cols-1 gap-2 select-none md:grid-cols-2"
              >
                <div class="relative overflow-hidden rounded-xl border border-line bg-[#06090f]">
                  <img
                    src={pair().beforeSrc}
                    alt={`${props.entry.title} (${pair().beforeLabel})`}
                    class="block h-auto w-full object-contain"
                    loading="lazy"
                    draggable={false}
                  />
                  <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                    {pair().beforeLabel}
                  </span>
                </div>
                <div class="relative overflow-hidden rounded-xl border border-line bg-[#06090f]">
                  <img
                    src={pair().afterSrc}
                    alt={`${props.entry.title} (${pair().afterLabel})`}
                    class="block h-auto w-full object-contain"
                    loading="lazy"
                    draggable={false}
                  />
                  <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-semibold text-accent backdrop-blur-xs">
                    {pair().afterLabel}
                  </span>
                </div>
              </div>
            </Show>

            {/* SLIDER MODE (Pointer-Captured Silky Wipe + Zoom Crop) */}
            <Show when={cardMode() === "slider"}>
              <Show
                when={!(zoomed() && props.entry.zoom?.kind === "image" && props.entry.zoom.src)}
                fallback={
                  <div
                    onPointerDown={onStageClickOpenLightbox}
                    onPointerUp={onStageUpOpenLightbox}
                    class="relative cursor-zoom-in overflow-hidden rounded-xl border border-line bg-[#06090f] select-none"
                  >
                    <img
                      src={props.entry.zoom?.src}
                      alt={`${props.entry.title} zoom crop`}
                      class="block w-full object-contain"
                      loading="lazy"
                      draggable={false}
                    />
                    <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/75 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                      {props.entry.zoom?.label}
                    </span>
                  </div>
                }
              >
                <div
                  ref={wipeRef}
                  role="slider"
                  tabIndex={0}
                  aria-label={`Compare ${props.entry.title}: ${pair().beforeLabel} versus ${pair().afterLabel}`}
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
                    } else if (e.key === "h" || e.key === "H") {
                      e.preventDefault();
                      setHoverScrub((v) => !v);
                    }
                  }}
                  class="bof3-wipe-stage relative w-full overflow-hidden rounded-xl border border-line bg-[#06090f] focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <img
                    src={pair().beforeSrc}
                    alt={`${props.entry.title} (${pair().beforeLabel})`}
                    class="pointer-events-none block h-auto w-full object-contain transition-transform duration-200"
                    style={zoomStyle()}
                    loading="lazy"
                    draggable={false}
                  />
                  <img
                    src={pair().afterSrc}
                    alt={`${props.entry.title} (${pair().afterLabel})`}
                    class="pointer-events-none absolute inset-0 block h-full w-full object-contain transition-transform duration-200"
                    style={{
                      ...zoomStyle(),
                      "clip-path": `inset(0 0 0 ${split()}%)`,
                    }}
                    loading="lazy"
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
                    class="pointer-events-none absolute top-2 left-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs transition-opacity duration-150"
                    classList={{ "opacity-25": dragging() }}
                  >
                    {pair().beforeLabel}
                  </span>
                  <span
                    class="pointer-events-none absolute top-2 right-2 z-10 max-w-[45%] truncate rounded-full bg-black/78 px-2.5 py-0.5 text-[11px] font-semibold text-accent backdrop-blur-xs transition-opacity duration-150"
                    classList={{ "opacity-25": dragging() }}
                  >
                    {pair().afterLabel}
                  </span>
                  <Show when={zoomed()}>
                    <span class="pointer-events-none absolute bottom-2 left-2 z-10 rounded-full bg-accent/90 px-2.5 py-0.5 text-xs font-semibold text-[#061321]">
                      {props.entry.zoom?.scale ?? 2}x zoom
                    </span>
                  </Show>
                </div>
              </Show>
            </Show>
          </>
        )}
      </Show>

      <Show
        when={
          !props.compact && (props.entry.metrics.length > 0 || props.entry.settings.length > 0)
        }
      >
        <div class="flex flex-col gap-2 border-t border-line/70 pt-2.5 text-xs">
          <Show when={props.entry.metrics.length > 0}>
            <div class="flex flex-wrap gap-1.5">
              <For each={props.entry.metrics}>
                {(metric) => (
                  <span class="inline-flex items-baseline gap-1 rounded-full border border-line bg-bg/70 px-2.5 py-0.5 tabular-nums">
                    <span class="text-mute">{metric.label}:</span>
                    <strong class="font-medium text-ink">{metric.value}</strong>
                  </span>
                )}
              </For>
            </div>
          </Show>
          <Show when={props.entry.settings.length > 0}>
            <div class="flex flex-wrap gap-x-3 gap-y-1 text-mute">
              <For each={props.entry.settings}>
                {(item) => (
                  <span>
                    {item.label}: <code class="text-ink">{item.value}</code>
                  </span>
                )}
              </For>
            </div>
          </Show>
        </div>
      </Show>
    </article>
  );
}
