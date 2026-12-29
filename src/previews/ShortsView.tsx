import { Collapsible } from "@kobalte/core/collapsible";
import { Dialog } from "@kobalte/core/dialog";
import {
  ArrowUpRight,
  ChevronDown,
  Clock,
  Film,
  Grid3x3,
  Maximize2,
  Music,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { ShortItem } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { copyToClipboard } from "./toast.tsx";
import {
  buildShareUrl,
  formatTimestamp,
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
  const [muted, setMuted] = createSignal(true);
  const [volume, setVolume] = createSignal(0.65);
  const [speed, setSpeed] = createSignal<number>(1);
  const [currentTime, setCurrentTime] = createSignal(0);
  const [duration, setDuration] = createSignal(props.item.duration);
  const [detailsOpen, setDetailsOpen] = createSignal(false);
  let cardRef: HTMLElement | undefined;
  let videoRef: HTMLVideoElement | undefined;

  createEffect(() => {
    if (videoRef) videoRef.playbackRate = speed();
  });

  createEffect(() => {
    if (videoRef) {
      videoRef.muted = muted();
      videoRef.volume = volume();
    }
  });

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
          void video.play()?.catch(() => {});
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
      void video.play()?.catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleSound = () => {
    const next = !muted();
    setMuted(next);
    if (videoRef) {
      videoRef.muted = next;
      videoRef.volume = volume();
      if (!next && videoRef.paused) void videoRef.play()?.catch(() => {});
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

  return (
    <article
      ref={cardRef}
      class="card flex flex-col gap-3 overflow-hidden p-4 transition-all hover:border-accent/45"
      classList={{ "lg:col-span-2": Boolean(props.featured) }}
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">
              {props.item.tag}
            </span>
            <Show when={props.item.pr}>
              {(pr) => (
                <button
                  type="button"
                  onClick={() => setDetailsOpen((v) => !v)}
                  class="pr-badge cursor-pointer hover:border-accent"
                  title="Expand PR & audio details"
                >
                  {pr()}
                  <ChevronDown
                    class="ml-0.5 size-2.5 transition-transform"
                    classList={{ "rotate-180": detailsOpen() }}
                  />
                </button>
              )}
            </Show>
            <Show when={props.item.hasAudio}>
              <span
                class="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                title={props.item.audioNote ?? "Original procedural ambient audio; no retail game audio"}
              >
                <Music class="size-2.5" />
                <span>Original ambient audio</span>
              </span>
            </Show>
            <span class="text-xs text-mute tabular-nums">
              {props.item.duration.toFixed(1)}s · {props.item.sizeKb} KB MP4
              <Show when={props.item.gifSizeKb}>
                {(gkb) => ` · ${gkb()} KB GIF`}
              </Show>
            </span>
          </div>
          <h3 class="mt-1.5 text-base leading-snug font-semibold text-ink sm:text-lg">
            <button
              type="button"
              onClick={() =>
                props.item.relatedTrack
                  ? props.onOpenTrack(props.item.relatedTrack)
                  : props.onExpand(props.item, currentTime())
              }
              class="cursor-pointer text-left transition-colors hover:text-accent hover:underline"
              title={
                props.item.relatedTrack
                  ? `Open full ${props.item.pr ?? ""} inspection & paired proofs`
                  : `Expand ${props.item.title}`
              }
            >
              {props.item.title}
            </button>
          </h3>
          <p class="mt-0.5 text-sm text-mute">{props.item.summary}</p>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <Show when={props.item.hasAudio}>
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
              <span class="max-sm:hidden">{muted() ? "Unmute" : "Sound On"}</span>
            </button>
          </Show>
          <button
            type="button"
            class="btn-icon"
            onClick={copyTimestampLink}
            title={`Copy shareable link at ${formatTimestamp(currentTime())}`}
          >
            <Clock class="size-3.5" />
            <span class="tabular-nums max-sm:hidden">{formatTimestamp(currentTime())}</span>
          </button>
          <ShareMenu
            compact={true}
            payload={{
              title: props.item.title,
              subtitle: props.item.summary,
              pr: props.item.pr,
              domain: props.item.tag,
              trackId: props.item.relatedTrack,
              urlState: {
                view: "shorts",
                short: props.item.id,
                t: currentTime() > 0 ? Math.round(currentTime() * 10) / 10 : null,
              },
              mp4Path: props.item.videoSrc,
              gifPath: props.item.gifSrc,
            }}
          />
          <button
            type="button"
            class="btn-icon"
            onClick={() => props.onExpand(props.item, currentTime())}
            title="Expand fullscreen"
            aria-label={`Expand ${props.item.title}`}
          >
            <Maximize2 class="size-3.5" />
          </button>
        </div>
      </div>

      {/* Expandable PR / Audio details */}
      <Collapsible open={detailsOpen()} onOpenChange={setDetailsOpen}>
        <Collapsible.Content class="rounded-xl border border-line bg-bg/75 px-3 py-2 text-xs text-mute">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>
              Audio source:{" "}
              <strong class="text-ink">
                {props.item.audioNote ?? "Original procedural ambient audio; no retail game audio"}
              </strong>
            </span>
            <Show when={props.item.relatedTrack}>
              {(trackId) => (
                <button
                  type="button"
                  class="btn-icon text-accent"
                  onClick={() => props.onOpenTrack(trackId())}
                >
                  <span>Open PR track</span>
                  <ArrowUpRight class="size-3" />
                </button>
              )}
            </Show>
          </div>
        </Collapsible.Content>
      </Collapsible>

      {/* 16:9 Cinema Stage */}
      <div class="group relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={videoRef}
          src={props.item.videoSrc}
          poster={props.item.posterSrc}
          loop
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
            class="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/25 transition-colors hover:bg-black/35"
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
            class="min-w-[4.5rem] flex-1 accent-[var(--accent)]"
          />

          <Show when={props.item.hasAudio && !muted()}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume()}
              onInput={(e) => setVolume(Number(e.currentTarget.value))}
              aria-label="Volume"
              class="hidden w-16 accent-[var(--accent)] sm:block"
            />
          </Show>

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
                <span class="max-sm:hidden">Matrix</span>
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
  const [muted, setMuted] = createSignal(true);
  const [currentTime, setCurrentTime] = createSignal(props.initialTime ?? 0);
  let videoRef: HTMLVideoElement | undefined;

  createEffect(() => {
    if (videoRef) {
      videoRef.playbackRate = speed();
      videoRef.muted = muted();
    }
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
          aria-label={props.item.title}
          class="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] max-h-[100dvh] max-w-[100dvw] flex-col overflow-hidden bg-bg/96 backdrop-blur-md outline-none"
        >
          <div class="shrink-0 flex flex-col gap-1.5 border-b border-line bg-card/92 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:px-4 sm:py-2.5">
            <div class="flex min-w-0 flex-1 items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <Dialog.Title class="truncate text-sm font-semibold text-ink sm:text-base">
                  {props.item.title}
                </Dialog.Title>
                <Dialog.Description class="hidden truncate text-xs text-mute sm:block">
                  {props.item.summary}
                </Dialog.Description>
              </div>
              <Dialog.CloseButton class="btn-icon shrink-0 px-2 sm:hidden" aria-label="Close">
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>
            <div class="strip-scroll items-center gap-1.5">
              <For each={SPEEDS}>
                {(rate) => (
                  <button
                    type="button"
                    class="btn-icon shrink-0 px-2 py-0.5 text-xs tabular-nums"
                    aria-pressed={speed() === rate}
                    onClick={() => setSpeed(rate)}
                  >
                    {rate}x
                  </button>
                )}
              </For>
              <Show when={props.item.hasAudio}>
                <button
                  type="button"
                  class="btn-icon shrink-0"
                  classList={{ "border-accent/70 bg-accent/16 text-accent": !muted() }}
                  aria-pressed={!muted()}
                  onClick={() => setMuted((v) => !v)}
                >
                  <Show when={muted()} fallback={<Volume2 class="size-3.5" />}>
                    <VolumeX class="size-3.5" />
                  </Show>
                  <span>{muted() ? "Unmute" : "Sound On"}</span>
                </button>
              </Show>
              <ShareMenu
                compact={true}
                accent={true}
                payload={{
                  title: props.item.title,
                  subtitle: props.item.summary,
                  pr: props.item.pr,
                  domain: props.item.tag,
                  urlState: {
                    view: "shorts",
                    short: props.item.id,
                    t: currentTime() > 0 ? Math.round(currentTime() * 10) / 10 : null,
                  },
                  mp4Path: props.item.videoSrc,
                  gifPath: props.item.gifSrc,
                }}
              />
              <Dialog.CloseButton class="btn-icon hidden shrink-0 px-2 sm:inline-flex" aria-label="Close">
                <X class="size-4" />
              </Dialog.CloseButton>
            </div>
          </div>

          <div class="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-black p-3 sm:p-4">
            <video
              ref={videoRef}
              src={props.item.videoSrc}
              poster={props.item.posterSrc}
              controls
              autoplay
              loop
              muted={muted()}
              playsinline
              class="max-h-full max-w-full rounded-xl border border-line bg-black object-contain"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed();
                if (props.initialTime && props.initialTime > 0) {
                  e.currentTarget.currentTime = props.initialTime;
                  setCurrentTime(props.initialTime);
                }
              }}
              onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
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
  const [activeTag, setActiveTag] = createSignal<string>("All");

  const availableTags = createMemo(() => {
    const tags = new Set<string>(["All"]);
    for (const s of props.shorts) tags.add(s.tag);
    return [...tags];
  });

  const filteredShorts = createMemo(() => {
    if (activeTag() === "All") return props.shorts;
    return props.shorts.filter((s) => s.tag === activeTag());
  });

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
    <main id="content" class="mx-auto flex max-w-[90rem] flex-col gap-4 px-3 pt-5 pb-16 sm:px-4">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 class="flex items-center gap-2 text-lg font-semibold text-ink sm:text-xl">
            <Film class="size-5 text-accent" />
            <span>Showcase Shorts</span>
          </h2>
          <p class="mt-0.5 text-sm text-mute">
            {props.shorts.length} looping H.264 shorts ({totalSizeMb()} MB total) with original
            procedural ambient audio. Click Unmute on any reel or share directly to Discord.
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
          <span>Autoplay: {autoplayInView() ? "On" : "Off"}</span>
        </button>
      </div>

      {/* Domain & Motion Reels filter strip */}
      <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div class="strip-scroll items-center gap-1.5" role="group" aria-label="Filter shorts by domain">
          <For each={availableTags()}>
            {(tag) => (
              <button
                type="button"
                class="btn shrink-0 rounded-full px-3 py-1 text-xs"
                aria-pressed={activeTag() === tag}
                onClick={() => setActiveTag(tag)}
              >
                {tag}
              </button>
            )}
          </For>
        </div>
        <button
          type="button"
          class="btn shrink-0 self-start rounded-full border-accent/50 px-3 py-1 text-xs text-accent sm:self-auto"
          onClick={() => props.onUpdateUrl({ view: "tracks", cat: "All", track: null }, true)}
        >
          <SlidersHorizontal class="size-3.5" />
          <span>Browse All PR Tracks</span>
          <ArrowUpRight class="size-3" />
        </button>
      </div>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <For each={filteredShorts()}>
          {(item, index) => (
            <ShortCard
              item={item}
              featured={index() === 0 && activeTag() === "All"}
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
