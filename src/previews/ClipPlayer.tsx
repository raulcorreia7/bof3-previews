import {
  Clock,
  ExternalLink,
  Maximize2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-solid";
import { createEffect, createSignal, For, Show } from "solid-js";
import type { PreviewEntry } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { buildShareUrl, formatItemRef, formatTimestamp } from "./urlState.ts";

export const isVideoSrc = (src: string) => /\.(mp4|webm|ogg)$/i.test(src);

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;

export function ClipPlayer(props: {
  entry: PreviewEntry;
  compact?: boolean;
  highlighted?: boolean;
  initialTime?: number | null;
  onOpenLightbox: (entry: PreviewEntry, currentTime?: number | null) => void;
  onCopyClipLink: (entry: PreviewEntry, timestamp?: number | null) => void;
  onCopyMediaUrl?: (src: string) => void;
}) {
  const [paused, setPaused] = createSignal(false);
  const [muted, setMuted] = createSignal(true);
  const [looping, setLooping] = createSignal(true);
  const [volume, setVolume] = createSignal(0.65);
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
    if (video) {
      video.muted = muted();
      video.volume = volume();
    }
  });

  createEffect(() => {
    const video = videoRef;
    const t = props.initialTime;
    if (video && t !== null && t !== undefined && video.readyState >= 1) {
      applyInitialTime(video);
    }
  });

  const togglePlayPause = () => {
    if (!videoRef) {
      setPaused((v) => !v);
      return;
    }
    if (videoRef.paused) {
      void videoRef.play()?.catch(() => {});
      setPaused(false);
    } else {
      videoRef.pause();
      setPaused(true);
    }
  };

  const replayVideo = () => {
    if (!videoRef) return;
    videoRef.currentTime = 0;
    setCurrentTime(0);
    setPaused(false);
    void videoRef.play()?.catch(() => {});
  };

  const toggleSound = () => {
    const next = !muted();
    setMuted(next);
    if (videoRef) {
      videoRef.muted = next;
      videoRef.volume = volume();
      if (!next && videoRef.paused) {
        void videoRef.play()?.catch(() => {});
      }
    }
  };

  const shareUrl = () =>
    typeof window !== "undefined"
      ? buildShareUrl(window.location.href, {
          view: "compare",
          track: props.entry.trackId,
          item: formatItemRef(props.entry.trackId, props.entry.id),
          t: isVideo() && currentTime() > 0 ? currentTime() : null,
        })
      : undefined;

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
              onClick={() => props.onOpenLightbox(props.entry, isVideo() ? currentTime() : null)}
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
                  onClick={() => props.onOpenLightbox(props.entry, isVideo() ? currentTime() : null)}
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
            <Show when={isVideo()}>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={!paused()}
              onClick={togglePlayPause}
              title={paused() ? "Play clip" : "Pause clip"}
            >
              <Show when={paused()} fallback={<Pause class="size-3.5" />}>
                <Play class="size-3.5" />
              </Show>
              <span class="max-sm:hidden">{paused() ? "Play" : "Pause"}</span>
            </button>
            <button
              type="button"
              class="btn-icon"
              onClick={replayVideo}
              title="Replay from start"
            >
              <RotateCcw class="size-3.5" />
              <span class="max-sm:hidden">Replay</span>
            </button>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={looping()}
              onClick={() => setLooping((v) => !v)}
              title={looping() ? "Loop enabled (click to stop at end)" : "Loop off (plays once to end)"}
            >
              <Repeat class="size-3.5" />
              <span class="max-sm:hidden">{looping() ? "Loop" : "Once"}</span>
            </button>
          </Show>

          <Show when={isVideo() && props.entry.hasAudio}>
              <span
                class="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent"
                title={props.entry.audioNote ?? "Original procedural ambient audio; no retail game audio"}
              >
                <Music class="size-3" />
                <span>Original ambient audio</span>
              </span>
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

          <Show when={isVideo()}>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={!paused()}
              onClick={togglePlayPause}
              title={paused() ? "Play clip" : "Pause clip"}
            >
              <Show when={paused()} fallback={<Pause class="size-3.5" />}>
                <Play class="size-3.5" />
              </Show>
              <span class="max-sm:hidden">{paused() ? "Play" : "Pause"}</span>
            </button>
            <button
              type="button"
              class="btn-icon"
              onClick={replayVideo}
              title="Replay from start"
            >
              <RotateCcw class="size-3.5" />
              <span class="max-sm:hidden">Replay</span>
            </button>
            <button
              type="button"
              class="btn-icon"
              aria-pressed={looping()}
              onClick={() => setLooping((v) => !v)}
              title={looping() ? "Loop enabled (click to stop at end)" : "Loop off (plays once to end)"}
            >
              <Repeat class="size-3.5" />
              <span class="max-sm:hidden">{looping() ? "Loop" : "Once"}</span>
            </button>
          </Show>

          <Show when={isVideo() && props.entry.hasAudio}>
            <button
              type="button"
              class="btn-icon"
              classList={{ "border-accent/70 bg-accent/16 text-accent": !muted() }}
              aria-pressed={!muted()}
              onClick={toggleSound}
              title={muted() ? "Unmute original procedural audio" : "Mute audio"}
            >
              <Show when={muted()} fallback={<Volume2 class="size-3.5" />}>
                <VolumeX class="size-3.5" />
              </Show>
              <span class="eq-bars" classList={{ "eq-bars-muted": muted() }} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span class="max-sm:hidden">{muted() ? "Sound" : "Muted off"}</span>
            </button>
          </Show>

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

          <ShareMenu
            compact={true}
            payload={{
              title: props.entry.title,
              domain: props.entry.category,
              trackId: props.entry.trackId,
              preset: props.entry.preset,
              deepLink: shareUrl(),
              mp4Path: isVideo() ? src() : undefined,
              gifPath: props.entry.gifSrc,
              imagePath: !isVideo() ? src() : undefined,
            }}
          />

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

      <div class="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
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
            loop={looping()}
            muted={muted()}
            playsinline
            class="block h-full w-full object-contain"
            onPlay={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onEnded={() => {
              if (!looping()) setPaused(true);
            }}
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = speed();
              e.currentTarget.volume = volume();
              applyInitialTime(e.currentTarget);
            }}
            onVolumeChange={(e) => {
              setMuted(e.currentTarget.muted);
              setVolume(e.currentTarget.volume);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          />
        </Show>
        <Show when={!isVideo()}>
          <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {paused() ? "Paused" : "Lossless Board"}
          </span>
        </Show>
      </div>

      <Show when={isVideo()}>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-1" role="group" aria-label="Playback speed">
              <span class="mr-0.5">Speed:</span>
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
            <Show when={props.entry.hasAudio && !muted()}>
              <label class="inline-flex items-center gap-1.5 text-[11px]">
                <span>Vol</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume()}
                  onInput={(e) => setVolume(Number(e.currentTarget.value))}
                  aria-label="Audio volume"
                  class="w-16 accent-[var(--accent)]"
                />
              </label>
            </Show>
          </div>
          <span class="tabular-nums">Time: {formatTimestamp(currentTime())}</span>
        </div>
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
