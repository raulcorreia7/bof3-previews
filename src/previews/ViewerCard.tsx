import { Copy, ExternalLink, Link2, Maximize2 } from "lucide-solid";
import { For, Show } from "solid-js";
import type { PreviewEntry } from "./model.ts";

export function ViewerCard(props: {
  entry: PreviewEntry;
  highlighted?: boolean;
  onCopyViewerLink: (entry: PreviewEntry) => void;
  onOpenRenderLightbox: (entry: PreviewEntry, renderIndex: number) => void;
  onCopyRenderLink: (entry: PreviewEntry, renderIndex: number) => void;
  onCopyRawAssetUrl: (src: string) => void;
}) {
  return (
    <article
      id={`item-${props.entry.trackId}-${props.entry.id}`}
      class="card flex flex-col gap-4 p-4"
      classList={{
        "border-accent ring-1 ring-accent/40": Boolean(props.highlighted),
      }}
    >
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-lg font-semibold text-ink">{props.entry.title}</h3>
          <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-mute">
            <span class="rounded border border-line bg-bg px-1.5 py-0.5 text-ink">
              {props.entry.category}
            </span>
            <For each={props.entry.metrics}>
              {(metric) => (
                <span class="inline-flex items-baseline gap-1 rounded border border-line bg-bg px-2 py-0.5 tabular-nums">
                  <span class="text-mute">{metric.label}:</span>
                  <strong class="font-medium text-ink">{metric.value}</strong>
                </span>
              )}
            </For>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="btn-icon"
            title="Copy shareable link to 3D Studio"
            onClick={() => props.onCopyViewerLink(props.entry)}
          >
            <Link2 class="size-3.5" />
            <span>Copy link</span>
          </button>
          <Show when={props.entry.viewerSrc}>
            {(viewerSrc) => (
              <a
                class="btn border-accent text-accent"
                href={viewerSrc()}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink class="size-3.5" />
                <span>Open full studio</span>
              </a>
            )}
          </Show>
        </div>
      </div>

      <Show when={props.entry.viewerSrc}>
        {(viewerSrc) => (
          <div class="overflow-hidden rounded-md border border-line bg-[#0a0d12]">
            <iframe
              src={viewerSrc()}
              title={props.entry.title}
              class="block h-[540px] w-full border-0 max-md:h-[420px]"
              loading="lazy"
            />
          </div>
        )}
      </Show>

      <Show when={props.entry.renders.length > 0}>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <For each={props.entry.renders}>
            {(board, index) => (
              <figure class="group overflow-hidden rounded-md border border-line bg-bg">
                <button
                  type="button"
                  class="relative block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
                  onClick={() => props.onOpenRenderLightbox(props.entry, index())}
                  aria-label={`Inspect ${board.title} in Lightbox`}
                >
                  <img
                    src={board.src}
                    alt={board.title}
                    class="block w-full object-cover transition-opacity group-hover:opacity-95"
                    loading="lazy"
                  />
                  <span class="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <Maximize2 class="size-3" />
                    Inspect
                  </span>
                </button>
                <figcaption class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-mute">
                  <span class="font-medium text-ink">{board.title}</span>
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      class="btn-icon px-1.5 py-0.5 text-[11px]"
                      title="Copy shareable link to this render board"
                      onClick={() => props.onCopyRenderLink(props.entry, index())}
                    >
                      <Link2 class="size-3" />
                      <span>Link</span>
                    </button>
                    <button
                      type="button"
                      class="btn-icon px-1.5 py-0.5 text-[11px]"
                      title="Copy raw WebP URL"
                      onClick={() => props.onCopyRawAssetUrl(board.src)}
                    >
                      <Copy class="size-3" />
                      <span>Raw URL</span>
                    </button>
                    <a
                      href={board.src}
                      target="_blank"
                      rel="noreferrer"
                      class="btn-icon px-1.5 py-0.5 text-[11px]"
                      title="Open WebP in new tab"
                    >
                      <ExternalLink class="size-3" />
                    </a>
                  </div>
                </figcaption>
              </figure>
            )}
          </For>
        </div>
      </Show>
    </article>
  );
}
