import { Dialog } from "@kobalte/core/dialog";
import {
  ArrowUpRight,
  Clock,
  Copy,
  Film,
  Grid3x3,
  Link2,
  Maximize2,
  Pause,
  Play,
  SlidersHorizontal,
  X,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { ShortItem } from "./model.ts";
import { copyToClipboard } from "./toast.tsx";
import {
  buildShareUrl,
  formatTimestamp,
  resolveAbsoluteAssetUrl,
  type UrlState,
} from "./urlState.ts";

const SPEEDS = [0.5, 1, 2] as const;

function ShortCard(props: {
  item: ShortItem;
  featured?: boolean;
  autoplayInView: boolean;
  initialTime?: number | null;
  onExpand: (item: ShortItem, time: number) => void;
  onOpenTrack: (trackId: string) => void;
  onOpenMatrix: (ref: NonNullable<ShortItem["relatedMatrix"]>) => void;
}) {
  const [playing, setPlaying] = createSignal(false);
  const [speed, setSpeed] = createSignal<number>(1);
  const [currentTime, setCurrentTime] = createSignal(0);
  const [duration, setDuration] = createSignal(props.item.duration);
  let cardRef: HTMLElement | undefined;
  let videoRef: HTMLVideoElement | undefined;

  createEffect(() => {
    if (videoRef) videoRef.playbackRate = speed();
  });

  // Autoplay when visible in viewport if toggle is enabled
  createEffect(() => {
    const auto = props.autoplayInView;
    const el = cardRef;
    const video = videoRef;
    if (!el || !video) return;

    if (!auto) {
      video.pause();
      return;
    }

    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible) {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.35 },
    );
    obs.observe(el);
    onCleanup(() => obs.disconnect());
  });

  const togglePlay = () => {
    const video = videoRef;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const seekTo = (sec: number) => {
    if (!videoRef) return;
    videoRef.currentTime = sec;
    setCurrentTime(sec);
  };

  const copyTimestampLink = () => {
    const t = currentTime();
    const url = buildShareUrl(window.location.href, {
      view: "shorts",
      short: props.item.id,
      t: t > 0 ? t : null,
    });
    void copyToClipboard(
      url,
      t > 0 ? `Short link copied at ${formatTimestamp(t)}` : "Short link copied",
    );
  };

  const copyDirectMp4 = () => {
    const abs = resolveAbsoluteAssetUrl(window.location.href, props.item.videoSrc);
    void copyToClipboard(abs, "Direct MP4 URL copied");
  };

  return (
    <article
      ref={cardRef}
      class="card flex flex-col gap-3 overflow-hidden p-4 transition-colors hover:border-accent/50"
      classList={{ "lg:col-span-2": Boolean(props.featured) }}
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">
              {props.item.tag}
            </span>
            <span class="text-xs text-mute tabular-nums">
              {props.item.duration.toFixed(1)}s · {props.item.sizeKb} KB MP4
            </span>
          </div>
          <h2 class="mt-1 text-base leading-snug font-semibold text-ink sm:text-lg">
            {props.item.title}
          </h2>
          <p class="mt-0.5 text-sm text-mute">{props.item.summary}</p>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button
            type="button"
            class="btn-icon"
            onClick={copyTimestampLink}
            title={`Copy shareable link at ${formatTimestamp(currentTime())}`}
          >
            <Clock class="size-3.5" />
            <span class="tabular-nums">Link {formatTimestamp(currentTime())}</span>
          </button>
          <button
            type="button"
            class="btn-icon"
            onClick={copyDirectMp4}
            title="Copy direct MP4 file URL"
          >
            <Copy class="size-3.5" />
            <span class="max-sm:hidden">MP4</span>
          </button>
          <button
            type="button"
            class="btn-icon"
            onClick={() => props.onExpand(props.item, currentTime())}
            title="Expand fullscreen"
          >
            <Maximize2 class="size-3.5" />
            <span class="max-sm:hidden">Expand</span>
          </button>
        </div>
      </div>

      {/* 16:9 Cinema Stage */}
      <div class="group relative aspect-video w-full overflow-hidden rounded-lg border border-line bg-black">
        <video
          ref={videoRef}
          src={props.item.videoSrc}
          poster={props.item.posterSrc}
          loop
          muted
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
            if (props.initialTime && props.initialTime > 0) {
              e.currentTarget.currentTime = props.initialTime;
              setCurrentTime(props.initialTime);
            }
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />

        <Show when={!playing()}>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${props.item.title}`}
            class="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/35"
          >
            <span class="flex size-14 items-center justify-center rounded-full border border-white/80 bg-black/75 text-white shadow-xl backdrop-blur-sm">
              <Play class="ml-0.5 size-6 fill-current" />
            </span>
          </button>
        </Show>
      </div>

      {/* Controls & Cross-links */}
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            class="btn-icon px-2"
            onClick={togglePlay}
            aria-label={playing() ? "Pause" : "Play"}
          >
            <Show when={playing()} fallback={<Play class="size-3.5" />}>
              <Pause class="size-3.5" />
            </Show>
          </button>

          <input
            type="range"
            min={0}
            max={duration() || 1}
            step={0.05}
            value={currentTime()}
            onInput={(e) => seekTo(Number(e.currentTarget.value))}
            aria-label={`Seek ${props.item.title}`}
            class="min-w-[5rem] flex-1 accent-[var(--accent)]"
          />

          <span class="shrink-0 text-mute tabular-nums">
            {formatTimestamp(currentTime())} / {formatTimestamp(duration())}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <div class="flex items-center gap-0.5" role="group" aria-label="Playback speed">
            <For each={SPEEDS}>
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

          <Show when={props.item.relatedMatrix}>
            {(matrixRef) => (
              <button
                type="button"
                class="btn-icon text-accent"
                onClick={() => props.onOpenMatrix(matrixRef())}
              >
                <Grid3x3 class="size-3.5" />
                <span>Compare matrix</span>
              </button>
            )}
          </Show>

          <Show when={props.item.relatedTrack}>
            {(trackId) => (
              <button
                type="button"
                class="btn-icon"
                onClick={() => props.onOpenTrack(trackId())}
              >
                <SlidersHorizontal class="size-3.5" />
                <span>PR proof</span>
                <ArrowUpRight class="size-3" />
              </button>
            )}
          </Show>
        </div>
      </div>
    </article>
  );
}

function ShortLightbox(props: {
  item: ShortItem;
  initialTime: number | null;
  onClose: () => void;
}) {
  const [speed, setSpeed] = createSignal<number>(1);
  const [currentTime, setCurrentTime] = createSignal(props.initialTime ?? 0);
  let videoRef: HTMLVideoElement | undefined;

  createEffect(() => {
    if (videoRef) videoRef.playbackRate = speed();
  });

  const copyAtTime = () => {
    const t = currentTime();
    const url = buildShareUrl(window.location.href, {
      view: "shorts",
      short: props.item.id,
      t: t > 0 ? t : null,
    });
    void copyToClipboard(
      url,
      t > 0 ? `Short link copied at ${formatTimestamp(t)}` : "Short link copied",
    );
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
          aria-label={props.item.title}
          class="fixed inset-0 z-40 flex flex-col bg-bg/96 backdrop-blur-md outline-none"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-card/90 px-4 py-2.5">
            <div class="min-w-0">
              <Dialog.Title class="truncate text-base font-semibold text-ink">
                {props.item.title}
              </Dialog.Title>
              <Dialog.Description class="truncate text-xs text-mute">
                {props.item.summary}
              </Dialog.Description>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <For each={SPEEDS}>
                {(rate) => (
                  <button
                    type="button"
                    class="btn-icon px-1.5 py-0.5 text-xs tabular-nums"
                    aria-pressed={speed() === rate}
                    onClick={() => setSpeed(rate)}
                  >
                    {rate}x
                  </button>
                )}
              </For>
              <button type="button" class="btn-icon border-accent/60 text-accent" onClick={copyAtTime}>
                <Link2 class="size-3.5" />
                <span class="tabular-nums">Copy at {formatTimestamp(currentTime())}</span>
              </button>
              <button
                type="button"
                class="btn-icon"
                onClick={() =>
                  void copyToClipboard(
                    resolveAbsoluteAssetUrl(window.location.href, props.item.videoSrc),
                    "Direct MP4 URL copied",
                  )
                }
              >
                <Copy class="size-3.5" />
                <span>MP4 URL</span>
              </button>
              <Dialog.CloseButton class="btn-icon px-2" aria-label="Close">
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>
          </div>

          <div class="flex min-h-0 flex-1 items-center justify-center bg-black p-4">
            <video
              ref={videoRef}
              src={props.item.videoSrc}
              poster={props.item.posterSrc}
              controls
              autoplay
              loop
              muted
              playsinline
              class="max-h-[80vh] max-w-full rounded-lg border border-line bg-black"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed();
                if (props.initialTime && props.initialTime > 0) {
                  e.currentTarget.currentTime = props.initialTime;
                  setCurrentTime(props.initialTime);
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

export function ShortsView(props: {
  shorts: ShortItem[];
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
}) {
  const [autoplayInView, setAutoplayInView] = createSignal(true);

  const activeLightboxShort = createMemo(() => {
    const id = props.urlState.short;
    if (!id) return null;
    return props.shorts.find((s) => s.id === id) ?? null;
  });

  const totalSizeMb = createMemo(() => {
    const kb = props.shorts.reduce((sum, s) => sum + s.sizeKb, 0);
    return (kb / 1024).toFixed(1);
  });

  return (
    <main id="content" class="mx-auto flex max-w-7xl flex-col gap-5 px-4 pt-5 pb-16">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 class="flex items-center gap-2 text-lg font-semibold text-ink sm:text-xl">
            <Film class="size-5 text-accent" />
            <span>Showcase Shorts</span>
          </h2>
          <p class="mt-0.5 text-sm text-mute">
            Compact silent H.264 showcase loops ({props.shorts.length} shorts · {totalSizeMb()} MB total) — click any frame to play/pause or expand.
          </p>
        </div>

        <button
          type="button"
          class="btn text-xs"
          aria-pressed={autoplayInView()}
          onClick={() => setAutoplayInView((v) => !v)}
        >
          <Show when={autoplayInView()} fallback={<Play class="size-3.5" />}>
            <Pause class="size-3.5" />
          </Show>
          <span>Autoplay in view: {autoplayInView() ? "On" : "Off"}</span>
        </button>
      </div>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <For each={props.shorts}>
          {(item, index) => (
            <ShortCard
              item={item}
              featured={index() === 0}
              autoplayInView={autoplayInView()}
              initialTime={props.urlState.short === item.id ? props.urlState.t : null}
              onExpand={(short, time) =>
                props.onUpdateUrl(
                  {
                    view: "shorts",
                    short: short.id,
                    t: time > 0 ? Math.round(time * 10) / 10 : null,
                  },
                  true,
                )
              }
              onOpenTrack={(trackId) =>
                props.onUpdateUrl({ view: "tracks", track: trackId, item: null }, true)
              }
              onOpenMatrix={(ref) =>
                props.onUpdateUrl(
                  {
                    view: "matrix",
                    ds: ref.ds,
                    scene: ref.scene,
                    a: ref.a ?? null,
                    b: ref.b ?? null,
                    layout: "slider",
                  },
                  true,
                )
              }
            />
          )}
        </For>
      </div>

      <Show when={activeLightboxShort()}>
        {(item) => (
          <ShortLightbox
            item={item()}
            initialTime={props.urlState.t}
            onClose={() => props.onUpdateUrl({ short: null, t: null })}
          />
        )}
      </Show>
    </main>
  );
}
