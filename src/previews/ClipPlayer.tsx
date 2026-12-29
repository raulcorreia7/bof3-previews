import {
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Maximize2,
  Pause,
  Play,
} from "lucide-solid";
import { createEffect, createSignal, For, Show } from "solid-js";
import type { PreviewEntry } from "./model.ts";
import { formatTimestamp } from "./urlState.ts";

export const isVideoSrc = (src: string) => /\.(mp4|webm|ogg)$/i.test(src);

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;

export function ClipPlayer(props: {
  entry: PreviewEntry;
  compact?: boolean;
  highlighted?: boolean;
  initialTime?: number | null;
  onOpenLightbox: (entry: PreviewEntry, currentTime?: number | null) => void;
  onCopyClipLink: (entry: PreviewEntry, timestamp?: number | null) => void;
  onCopyMediaUrl: (src: string) => void;
}) {
  const [paused, setPaused] = createSignal(false);
  const [speed, setSpeed] = createSignal<number>(1);
  const [currentTime, setCurrentTime] = createSignal(0);
  let videoRef: HTMLVideoElement | undefined;

  const src = () => props.entry.clipSrc ?? "";
  const isVideo = () => isVideoSrc(src());

  const applyInitialTime = (video: HTMLVideoElement) => {
    const t = props.initialTime;
    if (t !== null && t !== undefined && Number.isFinite(t) && t > 0) {
      try {
        video.currentTime = t;
        setCurrentTime(t);
      } catch {
        /* ignore seek before metadata */
      }
    }
  };

  createEffect(() => {
    const video = videoRef;
    const rate = speed();
    if (video) video.playbackRate = rate;
  });

  createEffect(() => {
    const video = videoRef;
    const t = props.initialTime;
    if (video && t !== null && t !== undefined && video.readyState >= 1) {
      applyInitialTime(video);
    }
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
          <Show when={!isVideo() && props.entry.posterSrc}>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={paused()}
              onClick={() => setPaused((v) => !v)}
            >
              <Show when={paused()} fallback={<Pause class="size-3.5" />}>
                <Play class="size-3.5" />
              </Show>
              <span class="max-sm:hidden">{paused() ? "Play" : "Pause"}</span>
            </button>
          </Show>

          <button
            type="button"
            class="btn-icon"
            title="Copy shareable clip link"
            aria-label={`Copy link to ${props.entry.title}`}
            onClick={() => props.onCopyClipLink(props.entry, null)}
          >
            <Link2 class="size-3.5" />
            <span class="max-sm:hidden">Link</span>
          </button>

          <Show when={isVideo()}>
            <button
              type="button"
              class="btn-icon"
              title={`Copy link starting at ${formatTimestamp(currentTime())}`}
              onClick={() => props.onCopyClipLink(props.entry, currentTime())}
            >
              <Clock class="size-3.5" />
              <span class="tabular-nums">At {formatTimestamp(currentTime())}</span>
            </button>
          </Show>

          <Show when={src()}>
            {(mediaSrc) => (
              <button
                type="button"
                class="btn-icon"
                title="Copy direct media file URL"
                onClick={() => props.onCopyMediaUrl(mediaSrc())}
              >
                <Copy class="size-3.5" />
                <span class="max-sm:hidden">Media URL</span>
              </button>
            )}
          </Show>

          <button
            type="button"
            class="btn-icon"
            title="Expand clip in Lightbox"
            aria-label={`Expand ${props.entry.title} in Lightbox`}
            onClick={() => props.onOpenLightbox(props.entry, isVideo() ? currentTime() : null)}
          >
            <Maximize2 class="size-3.5" />
            <span class="max-sm:hidden">Expand</span>
          </button>

          <Show when={src()}>
            {(href) => (
              <a
                class="btn-icon"
                href={href()}
                target="_blank"
                rel="noreferrer"
                title="Open raw clip in new tab"
              >
                <ExternalLink class="size-3.5" />
              </a>
            )}
          </Show>
        </div>
      </div>

      <div class="relative aspect-4/3 w-full overflow-hidden rounded-md border border-line bg-black">
        <Show
          when={isVideo()}
          fallback={
            <img
              src={paused() && props.entry.posterSrc ? props.entry.posterSrc : src()}
              alt={props.entry.title}
              class="block h-full w-full cursor-zoom-in object-contain"
              loading="lazy"
              onClick={() => props.onOpenLightbox(props.entry, null)}
            />
          }
        >
          <video
            ref={videoRef}
            src={src()}
            poster={props.entry.posterSrc}
            controls
            loop
            muted
            playsinline
            class="block h-full w-full object-contain"
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = speed();
              applyInitialTime(e.currentTarget);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          />
        </Show>
        <Show when={!isVideo()}>
          <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
            {paused() ? "Paused" : "Animated WebP"}
          </span>
        </Show>
      </div>

      <Show when={isVideo()}>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
          <div class="flex items-center gap-1" role="group" aria-label="Playback speed">
            <span class="mr-1">Speed:</span>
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
          <span class="tabular-nums">Time: {formatTimestamp(currentTime())}</span>
        </div>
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
