import {
  ChevronLeft,
  ChevronRight,
  Film,
  Grid2x2,
  Image as ImageIcon,
  LayoutGrid,
  Play,
  Square,
} from "lucide-solid";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from "solid-js";
import type { CompareActionPayload } from "./CompareSlider.tsx";
import {
  CompareStage,
  type CompareStageView,
  type StageMediaInfo,
} from "./CompareStage.tsx";
import type { PreviewEntry, PreviewTrack, ProjectId, ShortItem } from "./model.ts";

const ClipPlayer = lazy(() =>
  import("./ClipPlayer.tsx").then((m) => ({ default: m.ClipPlayer })),
);
const CompareSlider = lazy(() =>
  import("./CompareSlider.tsx").then((m) => ({ default: m.CompareSlider })),
);
const LightboxModal = lazy(() =>
  import("./LightboxModal.tsx").then((m) => ({ default: m.LightboxModal })),
);
import { copyToClipboard } from "./toast.tsx";
import {
  buildShareUrl,
  formatItemRef,
  formatTimestamp,
  parseItemRef,
  resolveAbsoluteAssetUrl,
  type UrlState,
  type ViewMode,
} from "./urlState.ts";
import {
  cleanDisplayTitle,
  getTrackAssets,
  isVideoUrl,
  type TrackAssetItem,
} from "./workbench.ts";

export interface TracksViewProps {
  project: ProjectId;
  allTracks: PreviewTrack[];
  activeTrack: PreviewTrack | null;
  shorts: ShortItem[];
  activeAssetKey: string | null;
  onSelectAssetKey: (key: string) => void;
  stageView: CompareStageView;
  onStageViewChange: (view: CompareStageView) => void;
  onMediaInfo?: (info: StageMediaInfo | null) => void;
  debugGrid: boolean;
  onToggleDebugGrid: () => void;
  onRenderLive?: () => void;
  onRegisterOpenLightbox?: (fn: () => void) => void;
  onResetFilters: () => void;
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
}

export function TracksView(props: TracksViewProps) {
  const [gridCols, setGridCols] = createSignal<"1up" | "2up">("1up");
  const [activePairIdx, setActivePairIdx] = createSignal(0);
  const [shortLightbox, setShortLightbox] = createSignal<{
    track: PreviewTrack;
    entry: PreviewEntry;
    initialTime: number | null;
  } | null>(null);

  const trackAssets = createMemo<TrackAssetItem[]>(() => {
    const t = props.activeTrack;
    if (!t) return [];
    return getTrackAssets(t, props.shorts);
  });

  const activeAssetIndex = createMemo(() => {
    const list = trackAssets();
    if (list.length === 0) return -1;
    const key = props.activeAssetKey;
    if (key) {
      const idx = list.findIndex((a) => a.key === key);
      if (idx >= 0) return idx;
    }
    if (props.urlState.short) {
      const shortIdx = list.findIndex((a) => a.shortItem?.id === props.urlState.short);
      if (shortIdx >= 0) return shortIdx;
    }
    return 0;
  });

  const activeAsset = createMemo<TrackAssetItem | null>(() => {
    const list = trackAssets();
    const idx = activeAssetIndex();
    return idx >= 0 ? (list[idx] ?? null) : null;
  });

  // Reset pair index and clear stale measured dimensions when switching asset
  createEffect(() => {
    const a = activeAsset();
    void a?.key;
    setActivePairIdx(0);
    props.onMediaInfo?.(null);
  });

  const lightboxTarget = createMemo(() => {
    const ref = parseItemRef(props.urlState.item);
    if (!ref) return null;
    const track = props.allTracks.find((t) => t.id === ref.trackId);
    if (!track) return null;
    const entry = track.entries.find((e) => e.id === ref.entryId);
    if (!entry) return null;
    return { track, entry, renderIndex: ref.renderIndex };
  });

  const syncActiveAssetToEntry = (entry: PreviewEntry) => {
    const matched = trackAssets().find((a) => a.entry?.id === entry.id);
    if (matched && matched.key !== props.activeAssetKey) {
      props.onSelectAssetKey(matched.key);
    }
  };

  createEffect(() => {
    const target = lightboxTarget();
    if (target) syncActiveAssetToEntry(target.entry);
  });

  const openCompareLightbox = (payload: CompareActionPayload) => {
    props.onUpdateUrl(
      (prev) => ({
        ...prev,
        project: props.project,
        view: "compare",
        track: payload.entry.trackId,
        item: formatItemRef(payload.entry.trackId, payload.entry.id),
        mode: payload.mode,
        pair: payload.pairId ?? null,
        split: payload.split,
        t: null,
      }),
      true,
    );
  };

  const openClipLightbox = (entry: PreviewEntry, currentTime?: number | null) => {
    props.onUpdateUrl(
      (prev) => ({
        ...prev,
        project: props.project,
        view: "compare",
        track: entry.trackId,
        item: formatItemRef(entry.trackId, entry.id),
        mode: "slider",
        pair: null,
        split: 50,
        t: currentTime && currentTime > 0 ? currentTime : null,
      }),
      true,
    );
  };

  const openShortLightboxModal = (track: PreviewTrack, r: ShortItem, currentTime?: number | null) => {
    setShortLightbox({
      track,
      entry: {
        id: r.id,
        trackId: track.id,
        title: r.title,
        category: track.category,
        kind: "clip",
        settings: [],
        metrics: [],
        pairs: [],
        clipSrc: r.videoSrc,
        posterSrc: r.posterSrc,
        gifSrc: r.gifSrc,
        beforeVideoSrc: r.beforeVideoSrc,
        afterVideoSrc: r.afterVideoSrc,
        beforeLabel: r.beforeLabel,
        afterLabel: r.afterLabel,
        hasAudio: r.hasAudio,
        audioNote: r.audioNote,
        renders: [],
      },
      initialTime: currentTime && currentTime > 0 ? currentTime : null,
    });
  };

  const openActiveAssetLightbox = (currentTime?: number | null, stageView?: CompareStageView) => {
    const t = props.activeTrack;
    const asset = activeAsset();
    if (!t || !asset) return;
    if (asset.kind === "short" && asset.shortItem) {
      openShortLightboxModal(t, asset.shortItem, currentTime);
      return;
    }
    const entry = asset.entry;
    if (!entry) return;
    if (entry.kind === "compare" && entry.pairs.length > 0) {
      const pair = entry.pairs[activePairIdx()] ?? entry.pairs[0];
      const mode: ViewMode =
        stageView === "side"
          ? "side"
          : stageView === "diff"
            ? "diff"
            : stageView === "blink"
              ? "toggle"
              : "slider";
      openCompareLightbox({
        entry,
        mode,
        pairId: pair && pair.id !== "default" ? pair.id : undefined,
        split: 50,
      });
    } else {
      openClipLightbox(entry, currentTime ?? null);
    }
  };

  createEffect(() => {
    props.onRegisterOpenLightbox?.(() => openActiveAssetLightbox(null, props.stageView));
  });

  const stepScene = (delta: number) => {
    const list = trackAssets();
    if (list.length <= 1) return;
    const cur = activeAssetIndex();
    const next = Math.min(Math.max(0, cur + delta), list.length - 1);
    const target = list[next];
    if (target && next !== cur) {
      props.onSelectAssetKey(target.key);
    }
  };

  const copyClipLink = (entry: PreviewEntry, timestamp?: number | null) => {
    const hasTime = timestamp !== null && timestamp !== undefined && timestamp > 0;
    const url = buildShareUrl(window.location.href, {
      project: props.project,
      view: "compare",
      track: entry.trackId,
      item: formatItemRef(entry.trackId, entry.id),
      t: hasTime ? timestamp : null,
    });
    void copyToClipboard(
      url,
      hasTime ? `Studio link copied at ${formatTimestamp(timestamp)}` : "Studio link copied",
    );
  };

  const copyRawAssetUrl = (assetSrc: string, label = "Media URL copied") => {
    void copyToClipboard(resolveAbsoluteAssetUrl(window.location.href, assetSrc), label);
  };

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (props.urlState.item || shortLightbox() || document.querySelector('[role="dialog"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const role = target?.getAttribute("role");
      if (tag === "input" || tag === "textarea" || tag === "select" || role === "slider") return;

      if (event.key === "ArrowLeft" && !props.debugGrid) {
        event.preventDefault();
        stepScene(-1);
      } else if (event.key === "ArrowRight" && !props.debugGrid) {
        event.preventDefault();
        stepScene(1);
      } else if (event.key === "v" || event.key === "V") {
        event.preventDefault();
        if (props.debugGrid) {
          setGridCols((c) => (c === "1up" ? "2up" : "1up"));
        } else {
          props.onToggleDebugGrid();
        }
      } else if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div class="flex min-h-0 min-w-0 flex-1 flex-col">
      <Show
        when={props.activeTrack}
        fallback={
          <div class="flex flex-1 items-center justify-center p-6">
            <div class="card max-w-md text-center">
              <p class="text-sm font-medium text-ink">No previews match the current filter.</p>
              <p class="mt-1 text-xs text-mute">
                Try clearing the search query or switching media filter pills in the Explorer.
              </p>
              <button
                type="button"
                class="btn mt-3 text-xs"
                onClick={props.onResetFilters}
              >
                Reset filters
              </button>
            </div>
          </div>
        }
      >
        {(track) => {
          const activeEntry = createMemo<PreviewEntry | null>(() => {
            const a = activeAsset();
            return a?.kind === "entry" ? (a.entry ?? null) : null;
          });
          const activeShort = createMemo<ShortItem | null>(() => {
            const a = activeAsset();
            return a?.kind === "short" ? (a.shortItem ?? null) : null;
          });

          return (
            <section id={track().id} class="flex min-h-0 min-w-0 flex-1 flex-col">
              {/* Subtle Studio Viewport Header Bar */}
              <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line/80 bg-panel/50 px-3 py-1.5 sm:px-4">
                <div class="flex min-w-0 flex-1 items-center gap-2">
                  <h2 class="truncate text-xs font-semibold tracking-tight text-ink sm:text-sm">
                    {cleanDisplayTitle(track().title)}
                  </h2>
                  <Show when={track().pr}>
                    {(pr) => <span class="pr-badge shrink-0">{pr()}</span>}
                  </Show>
                  <Show when={trackAssets().length > 1}>
                    <span class="shrink-0 text-[11px] text-mute tabular-nums">
                      {activeAssetIndex() + 1} / {trackAssets().length}
                    </span>
                  </Show>
                </div>

                <div class="flex flex-wrap items-center gap-1">
                  <Show when={props.onRenderLive}>
                    {(renderLive) => (
                      <button
                        type="button"
                        class="btn-icon border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300"
                        onClick={() => renderLive()()}
                        title="Render this scene live in Studio"
                      >
                        <Play class="size-3 fill-current" />
                        <span>Play Live</span>
                      </button>
                    )}
                  </Show>

                  <button
                    type="button"
                    class="btn-icon px-2 py-0.5 text-[11px]"
                    aria-pressed={props.urlState.pixel}
                    onClick={() => props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))}
                    title="Toggle sharp nearest-neighbor pixel scaling (P)"
                  >
                    <Grid2x2 class="size-3" />
                    <span class="max-sm:hidden">Pixel</span>
                  </button>

                  <Show when={track().entries.length > 1}>
                    <button
                      type="button"
                      class="btn-icon px-2 py-0.5 text-[11px]"
                      aria-pressed={props.debugGrid}
                      onClick={props.onToggleDebugGrid}
                      title="Toggle Debug Grid showing all scenes (V)"
                    >
                      <LayoutGrid class="size-3" />
                      <span>
                        {props.debugGrid
                          ? "Single Stage"
                          : `Debug Grid (All ${track().entries.length})`}
                      </span>
                    </button>
                  </Show>

                  <Show when={props.debugGrid}>
                    <div class="inline-flex items-center gap-0.5 rounded-md border border-line bg-bg p-0.5">
                      <button
                        type="button"
                        class="btn-icon border-0 px-1.5 py-0.5 text-[11px]"
                        aria-pressed={gridCols() === "1up"}
                        onClick={() => setGridCols("1up")}
                        title="1-Up Grid"
                      >
                        <Square class="size-3" />
                        <span>1-Up</span>
                      </button>
                      <button
                        type="button"
                        class="btn-icon border-0 px-1.5 py-0.5 text-[11px]"
                        aria-pressed={gridCols() === "2up"}
                        onClick={() => setGridCols("2up")}
                        title="2-Up Grid"
                      >
                        <LayoutGrid class="size-3" />
                        <span>2-Up</span>
                      </button>
                    </div>
                  </Show>
                </div>
              </div>

              {/* Central Cinema Comparison Viewport */}
              <div class="min-w-0 flex-1 px-3 py-3 sm:px-4">
                <Show
                  when={!props.debugGrid}
                  fallback={
                    <Suspense>
                      <div
                        class="grid grid-cols-1 gap-3.5"
                        classList={{ "xl:grid-cols-2": gridCols() === "2up" }}
                      >
                        <For each={track().entries}>
                          {(item) => {
                            const isTargetItem = () => {
                              const ref = parseItemRef(props.urlState.item);
                              return ref?.trackId === item.trackId && ref?.entryId === item.id;
                            };
                            return (
                              <Show
                                when={item.kind === "clip"}
                                fallback={
                                  <CompareSlider
                                    entry={item}
                                    trackPr={track().pr}
                                    highlighted={isTargetItem()}
                                    onOpenLightbox={openCompareLightbox}
                                  />
                                }
                              >
                                <ClipPlayer
                                  entry={item}
                                  highlighted={isTargetItem()}
                                  initialTime={isTargetItem() ? props.urlState.t : null}
                                  onOpenLightbox={openClipLightbox}
                                  onCopyClipLink={copyClipLink}
                                  onCopyMediaUrl={(src) => copyRawAssetUrl(src)}
                                />
                              </Show>
                            );
                          }}
                        </For>
                      </div>
                    </Suspense>
                  }
                >
                  {/* Single Cinema Stage: Active Short OR Active Entry */}
                  <Show
                    when={activeShort()}
                    fallback={
                      <Show when={activeEntry()}>
                        {(entry) => {
                          const pairs = () => entry().pairs;
                          const pair = () => pairs()[activePairIdx()] ?? pairs()[0];
                          const isClipVideo = () =>
                            Boolean(entry().beforeVideoSrc && entry().afterVideoSrc) ||
                            isVideoUrl(entry().clipSrc);
                          return (
                            <Show
                              when={entry().kind === "compare" && pair()}
                              fallback={
                                <CompareStage
                                  title={entry().title}
                                  beforeVideoSrc={entry().beforeVideoSrc}
                                  afterVideoSrc={entry().afterVideoSrc}
                                  videoSrc={isClipVideo() ? entry().clipSrc : undefined}
                                  stillImgSrc={!isClipVideo() ? entry().clipSrc : undefined}
                                  posterSrc={entry().posterSrc}
                                  gifSrc={entry().gifSrc}
                                  beforeLabel={entry().beforeLabel}
                                  afterLabel={entry().afterLabel}
                                  duration={activeAsset()?.duration}
                                  hasAudio={entry().hasAudio}
                                  audioNote={entry().audioNote}
                                  pixel={props.urlState.pixel}
                                  autoplayInView={!lightboxTarget() && !shortLightbox()}
                                  view={props.stageView}
                                  onViewChange={props.onStageViewChange}
                                  onMediaInfo={(info) => props.onMediaInfo?.(info)}
                                  initialFormat={
                                    isClipVideo()
                                      ? "video"
                                      : entry().gifSrc
                                        ? "gif"
                                        : "stills"
                                  }
                                  initialView={
                                    entry().beforeVideoSrc && entry().afterVideoSrc
                                      ? "side"
                                      : "after"
                                  }
                                  onExpand={(t) => openClipLightbox(entry(), t)}
                                  onCopyTimestamp={(t) => copyClipLink(entry(), t)}
                                />
                              }
                            >
                              {(p) => (
                                <div class="flex flex-col gap-2">
                                  <Show when={pairs().length > 1}>
                                    <div class="flex flex-wrap items-center gap-1 text-xs">
                                      <span class="text-mute">Pair:</span>
                                      <For each={pairs()}>
                                        {(item, idx) => (
                                          <button
                                            type="button"
                                            class="btn-icon px-2 py-0.5 text-[11px]"
                                            aria-pressed={activePairIdx() === idx()}
                                            onClick={() => setActivePairIdx(idx())}
                                          >
                                            {item.label}
                                          </button>
                                        )}
                                      </For>
                                    </div>
                                  </Show>
                                  <CompareStage
                                    title={entry().title}
                                    beforeImgSrc={p().beforeSrc}
                                    afterImgSrc={p().afterSrc}
                                    beforeLabel={p().beforeLabel}
                                    afterLabel={p().afterLabel}
                                    pixel={props.urlState.pixel}
                                    view={props.stageView}
                                    onViewChange={props.onStageViewChange}
                                    onMediaInfo={(info) => props.onMediaInfo?.(info)}
                                    initialFormat="stills"
                                    initialView="wipe"
                                    onExpand={(_t, stageView) =>
                                      openCompareLightbox({
                                        entry: entry(),
                                        mode:
                                          stageView === "side"
                                            ? "side"
                                            : stageView === "diff"
                                              ? "diff"
                                              : stageView === "blink"
                                                ? "toggle"
                                                : "slider",
                                        pairId: p().id !== "default" ? p().id : undefined,
                                        split: 50,
                                      })
                                    }
                                  />
                                </div>
                              )}
                            </Show>
                          );
                        }}
                      </Show>
                    }
                  >
                    {(reel) => (
                      <CompareStage
                        title={reel().title}
                        beforeVideoSrc={reel().beforeVideoSrc}
                        afterVideoSrc={reel().afterVideoSrc}
                        videoSrc={reel().videoSrc}
                        posterSrc={reel().posterSrc}
                        gifSrc={reel().gifSrc}
                        beforeLabel={reel().beforeLabel}
                        afterLabel={reel().afterLabel}
                        duration={reel().duration}
                        hasAudio={reel().hasAudio}
                        audioNote={reel().audioNote}
                        pixel={props.urlState.pixel}
                        autoplayInView={!lightboxTarget() && !shortLightbox()}
                        initialTime={props.urlState.t}
                        view={props.stageView}
                        onViewChange={props.onStageViewChange}
                        onMediaInfo={(info) => props.onMediaInfo?.(info)}
                        initialFormat="video"
                        initialView={
                          reel().beforeVideoSrc && reel().afterVideoSrc ? "side" : "after"
                        }
                        onExpand={(t) => openShortLightboxModal(track(), reel(), t)}
                        onCopyTimestamp={(t) => {
                          const url = buildShareUrl(window.location.href, {
                            project: props.project,
                            view: "compare",
                            track: track().id,
                            short: reel().id,
                            t: t > 0 ? Math.round(t * 10) / 10 : null,
                          });
                          void copyToClipboard(url, `Studio link copied at ${formatTimestamp(t)}`);
                        }}
                      />
                    )}
                  </Show>
                </Show>
              </div>

              {/* Compact Visual Bottom Scene Filmstrip */}
              <Show when={!props.debugGrid && trackAssets().length > 1}>
                <div class="shrink-0 border-t border-line bg-panel/80 px-2.5 py-2 sm:px-3.5">
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      class="btn-icon shrink-0 px-1.5"
                      disabled={activeAssetIndex() <= 0}
                      classList={{ "opacity-40 pointer-events-none": activeAssetIndex() <= 0 }}
                      onClick={() => stepScene(-1)}
                      aria-label="Previous scene"
                      title="Previous scene (Left Arrow)"
                    >
                      <ChevronLeft class="size-4" />
                    </button>

                    <div
                      class="filmstrip-scroll flex min-w-0 flex-1 items-stretch gap-1.5 overflow-x-auto pb-0.5"
                      role="tablist"
                      aria-label="Track scene filmstrip"
                    >
                      <For each={trackAssets()}>
                        {(asset, idx) => {
                          const selected = () => activeAssetIndex() === idx();
                          return (
                            <button
                              type="button"
                              role="tab"
                              aria-selected={selected()}
                              onClick={() => props.onSelectAssetKey(asset.key)}
                              onDblClick={() => {
                                props.onSelectAssetKey(asset.key);
                                if (asset.kind === "short" && asset.shortItem) {
                                  openShortLightboxModal(track(), asset.shortItem, null);
                                } else if (asset.entry) {
                                  if (asset.entry.kind === "clip") {
                                    openClipLightbox(asset.entry, null);
                                  } else {
                                    openCompareLightbox({
                                      entry: asset.entry,
                                      mode: "slider",
                                      split: 50,
                                    });
                                  }
                                }
                              }}
                              title={`${asset.title} (click to view, double-click for fullscreen)`}
                              class="group flex w-36 shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-colors sm:w-40"
                              classList={{
                                "border-accent bg-accent/14 ring-1 ring-accent/45": selected(),
                                "border-line bg-bg/75 hover:border-accent/55": !selected(),
                              }}
                            >
                              <div class="relative aspect-video w-full overflow-hidden bg-[#05070b]">
                                <Show
                                  when={asset.thumbSrc}
                                  fallback={
                                    <div class="flex h-full w-full items-center justify-center text-mute">
                                      <Show
                                        when={asset.isMotion}
                                        fallback={<ImageIcon class="size-4" />}
                                      >
                                        <Film class="size-4" />
                                      </Show>
                                    </div>
                                  }
                                >
                                  {(thumb) => (
                                    <img
                                      src={thumb()}
                                      alt=""
                                      loading="lazy"
                                      draggable={false}
                                      class="block h-full w-full object-cover"
                                    />
                                  )}
                                </Show>
                                <span class="pointer-events-none absolute top-1 left-1 rounded bg-black/78 px-1 py-0.25 font-mono text-[9px] font-semibold text-white tabular-nums">
                                  {idx() + 1}
                                </span>
                                <span class="pointer-events-none absolute top-1 right-1 inline-flex items-center gap-0.5 rounded bg-black/78 px-1 py-0.25 text-[9px] font-medium text-white">
                                  <Show
                                    when={asset.isMotion}
                                    fallback={<ImageIcon class="size-2.5" />}
                                  >
                                    <Film class="size-2.5 text-accent" />
                                  </Show>
                                  <span>{asset.isMotion ? "Motion" : "Still"}</span>
                                </span>
                              </div>
                              <div class="px-1.5 py-1">
                                <div
                                  class="truncate text-[11px] leading-tight"
                                  classList={{
                                    "font-semibold text-accent": selected(),
                                    "text-ink/90 group-hover:text-ink": !selected(),
                                  }}
                                >
                                  {asset.title}
                                </div>
                              </div>
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <button
                      type="button"
                      class="btn-icon shrink-0 px-1.5"
                      disabled={activeAssetIndex() >= trackAssets().length - 1}
                      classList={{
                        "opacity-40 pointer-events-none":
                          activeAssetIndex() >= trackAssets().length - 1,
                      }}
                      onClick={() => stepScene(1)}
                      aria-label="Next scene"
                      title="Next scene (Right Arrow)"
                    >
                      <ChevronRight class="size-4" />
                    </button>
                  </div>
                </div>
              </Show>
            </section>
          );
        }}
      </Show>

      {/* Fullscreen Lightbox */}
      <Show when={lightboxTarget()}>
        {(target) => (
          <Suspense>
            <LightboxModal
              track={target().track}
              entry={target().entry}
              renderIndex={target().renderIndex}
              mode={props.urlState.mode}
              pairId={props.urlState.pair}
              split={props.urlState.split}
              pixel={props.urlState.pixel}
              initialTime={props.urlState.t}
              onClose={() => {
                syncActiveAssetToEntry(target().entry);
                props.onUpdateUrl((prev) => ({
                  ...prev,
                  item: null,
                  mode: "slider",
                  pair: null,
                  split: 50,
                  t: null,
                }));
              }}
              onNavigate={(nextEntry, nextRenderIndex) => {
                syncActiveAssetToEntry(nextEntry);
                props.onUpdateUrl((prev) => ({
                  ...prev,
                  track: nextEntry.trackId,
                  item: formatItemRef(nextEntry.trackId, nextEntry.id, nextRenderIndex),
                  t: null,
                }));
              }}
              onChangeMode={(mode: ViewMode) => props.onUpdateUrl({ mode })}
              onChangePair={(pair: string | null) => props.onUpdateUrl({ pair })}
              onChangeSplit={(split: number) => props.onUpdateUrl({ split })}
              onTogglePixel={() =>
                props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))
              }
              onCopyExactLink={(overrideTime) => {
                const state = props.urlState;
                const nextTime =
                  overrideTime !== undefined && overrideTime !== null && overrideTime > 0
                    ? overrideTime
                    : state.t;
                const url = buildShareUrl(window.location.href, { ...state, t: nextTime });
                void copyToClipboard(
                  url,
                  nextTime
                    ? `Studio link copied at ${formatTimestamp(nextTime)}`
                    : "Studio link copied",
                );
              }}
              onCopyRawUrl={(src) => copyRawAssetUrl(src, "Media URL copied")}
            />
          </Suspense>
        )}
      </Show>

      {/* Motion Short Lightbox */}
      <Show when={shortLightbox()}>
        {(target) => (
          <Suspense>
            <LightboxModal
              track={target().track}
              entry={target().entry}
              mode="slider"
              pairId={null}
              split={50}
              pixel={props.urlState.pixel}
              initialTime={target().initialTime}
              onClose={() => setShortLightbox(null)}
              onNavigate={() => {}}
              onChangeMode={() => {}}
              onChangePair={() => {}}
              onChangeSplit={() => {}}
              onTogglePixel={() =>
                props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))
              }
              onCopyExactLink={(overrideTime) => {
                const url = buildShareUrl(window.location.href, {
                  project: props.project,
                  view: "compare",
                  track: target().track.id,
                  short: target().entry.id,
                  t: overrideTime && overrideTime > 0 ? Math.round(overrideTime * 10) / 10 : null,
                });
                void copyToClipboard(url, "Studio link copied");
              }}
              onCopyRawUrl={(src) => copyRawAssetUrl(src, "Media URL copied")}
            />
          </Suspense>
        )}
      </Show>
    </div>
  );
}
