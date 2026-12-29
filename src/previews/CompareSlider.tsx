import "img-comparison-slider";
import type { HTMLImgComparisonSliderElement } from "img-comparison-slider";
import { Link2, Maximize2, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-solid";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import type { PreviewEntry } from "./model.ts";
import { clampSplit, type ViewMode } from "./urlState.ts";

export interface CompareActionPayload {
  entry: PreviewEntry;
  mode: ViewMode;
  pairId?: string;
  split: number;
}

export function CompareSlider(props: {
  entry: PreviewEntry;
  compact?: boolean;
  highlighted?: boolean;
  onOpenLightbox: (payload: CompareActionPayload) => void;
  onCopyLink: (payload: CompareActionPayload) => void;
}) {
  const [split, setSplit] = createSignal(50);
  const [pairIndex, setPairIndex] = createSignal(0);
  const [zoomed, setZoomed] = createSignal(false);
  let sliderRef: HTMLImgComparisonSliderElement | undefined;

  const activePair = createMemo(() => props.entry.pairs[pairIndex()] ?? props.entry.pairs[0]);

  createEffect(() => {
    const el = sliderRef;
    if (el && Number(el.value) !== split()) {
      el.value = split();
    }
  });

  const handleSlide = (event: Event & { currentTarget: HTMLImgComparisonSliderElement }) => {
    const next = clampSplit(Number(event.currentTarget.value));
    if (next !== split()) setSplit(next);
  };

  const currentPayload = (): CompareActionPayload => ({
    entry: props.entry,
    mode: zoomed() && props.entry.zoom ? "zoom" : "slider",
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

  return (
    <article
      id={`item-${props.entry.trackId}-${props.entry.id}`}
      class="card flex flex-col gap-3 p-3.5 transition-colors"
      classList={{
        "border-accent ring-1 ring-accent/40": Boolean(props.highlighted),
        "p-3 gap-2": Boolean(props.compact),
      }}
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <h3 class="text-sm leading-snug font-semibold text-ink sm:text-base">
            {props.entry.title}
          </h3>
          <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-mute">
            <span class="rounded border border-line bg-bg px-1.5 py-0.5 text-ink">
              {props.entry.category}
            </span>
            <Show when={props.entry.scene}>
              {(scene) => <code class="rounded bg-track px-1.5 py-0.5">{scene()}</code>}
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
          <Show when={props.entry.zoom}>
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
          <button
            type="button"
            class="btn-icon"
            title="Copy shareable link to this comparison"
            aria-label={`Copy link to ${props.entry.title}`}
            onClick={() => props.onCopyLink(currentPayload())}
          >
            <Link2 class="size-3.5" />
            <span class="max-sm:hidden">Link</span>
          </button>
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
          <Show
            when={!(zoomed() && props.entry.zoom?.kind === "image" && props.entry.zoom.src)}
            fallback={
              <div class="relative overflow-hidden rounded-md border border-line bg-black">
                <img
                  src={props.entry.zoom?.src}
                  alt={`${props.entry.title} zoom crop`}
                  class="block w-full cursor-zoom-in object-contain"
                  loading="lazy"
                  onClick={() => props.onOpenLightbox(currentPayload())}
                />
                <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                  {props.entry.zoom?.label}
                </span>
              </div>
            }
          >
            <div class="relative w-full overflow-hidden rounded-md border border-line bg-black">
              <img-comparison-slider
                ref={sliderRef}
                class="bof3-slider"
                value={split()}
                on:slide={handleSlide}
                aria-label={`Compare ${props.entry.title}: ${pair().beforeLabel} versus ${pair().afterLabel}`}
              >
                <img
                  slot="first"
                  src={pair().beforeSrc}
                  alt={`${props.entry.title} (${pair().beforeLabel})`}
                  class="block h-auto w-full object-contain transition-transform duration-200"
                  style={zoomStyle()}
                  loading="lazy"
                  draggable={false}
                />
                <img
                  slot="second"
                  src={pair().afterSrc}
                  alt={`${props.entry.title} (${pair().afterLabel})`}
                  class="block h-auto w-full object-contain transition-transform duration-200"
                  style={zoomStyle()}
                  loading="lazy"
                  draggable={false}
                />
                <div slot="handle" class="bof3-handle" aria-hidden="true">
                  <MoveHorizontal class="size-4" />
                </div>
              </img-comparison-slider>

              <span class="pointer-events-none absolute top-2 left-2 z-10 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                {pair().beforeLabel}
              </span>
              <span class="pointer-events-none absolute top-2 right-2 z-10 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                {pair().afterLabel}
              </span>
              <Show when={zoomed()}>
                <span class="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-accent/90 px-2 py-0.5 text-xs font-semibold text-black">
                  {props.entry.zoom?.scale ?? 2}x zoom
                </span>
              </Show>
            </div>
          </Show>
        )}
      </Show>

      <Show
        when={
          !props.compact && (props.entry.metrics.length > 0 || props.entry.settings.length > 0)
        }
      >
        <div class="flex flex-col gap-2 border-t border-line pt-2.5 text-xs">
          <Show when={props.entry.metrics.length > 0}>
            <div class="flex flex-wrap gap-1.5">
              <For each={props.entry.metrics}>
                {(metric) => (
                  <span class="inline-flex items-baseline gap-1 rounded border border-line bg-bg px-2 py-0.5 tabular-nums">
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
