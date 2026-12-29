import { Tabs } from "@kobalte/core/tabs";
import {
  Archive,
  Copy,
  ExternalLink,
  LayoutGrid,
  Link2,
  Rows3,
  Search,
  X,
} from "lucide-solid";
import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { ClipPlayer } from "./ClipPlayer.tsx";
import { type CompareActionPayload, CompareSlider } from "./CompareSlider.tsx";
import { LightboxModal } from "./LightboxModal.tsx";
import {
  CATEGORIES,
  categoryCounts,
  filterTracks,
  type PreviewCategory,
  type PreviewEntry,
  type PreviewTrack,
  shortCommit,
} from "./model.ts";
import { buildTrackRepro } from "./repro.ts";
import { RunInGamePopover } from "./RunInGamePopover.tsx";
import { copyToClipboard } from "./toast.tsx";
import {
  buildShareUrl,
  formatItemRef,
  formatTimestamp,
  parseItemRef,
  resolveAbsoluteAssetUrl,
  searchTracks,
  type UrlState,
  type ViewMode,
} from "./urlState.ts";
import { ViewerCard } from "./ViewerCard.tsx";

const GROUP_ORDER: PreviewCategory[] = [
  "Asset Packs",
  "Lighting & Shadows",
  "UI & Fonts",
  "Bugfixes",
  "Clips",
  "3D Models",
];

export function TracksView(props: {
  tracks: PreviewTrack[];
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
}) {
  const [compact, setCompact] = createSignal(false);
  const [showArchived, setShowArchived] = createSignal(false);
  let searchInputRef: HTMLInputElement | undefined;

  // Global "/" search, Left/Right track step, Space flip, Z zoom, P pixel inside TracksView
  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (props.urlState.item || document.querySelector('[role="dialog"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const role = target?.getAttribute("role");
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if (event.key === "/" && !inInput) {
        event.preventDefault();
        searchInputRef?.focus();
        searchInputRef?.select();
      } else if (event.key === "Escape" && document.activeElement === searchInputRef) {
        if (props.urlState.q) {
          props.onUpdateUrl({ q: "" });
        } else {
          searchInputRef?.blur();
        }
      } else if (!inInput && tag !== "img-comparison-slider") {
        const list = filteredTracks();
        const current = activeTrack();
        const idx = current ? list.findIndex((t) => t.id === current.id) : -1;
        if (event.key === "ArrowLeft" && idx > 0) {
          event.preventDefault();
          const prev = list[idx - 1];
          if (prev) selectTrack(prev.id);
        } else if (event.key === "ArrowRight" && idx >= 0 && idx < list.length - 1) {
          event.preventDefault();
          const next = list[idx + 1];
          if (next) selectTrack(next.id);
        } else if (event.key === "p" || event.key === "P") {
          event.preventDefault();
          props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }));
        } else if (
          (event.key === "z" || event.key === "Z" || event.key === " ") &&
          !(event.key === " " && (tag === "button" || tag === "a" || role === "tab"))
        ) {
          const firstCompare = current?.entries.find((e) => e.kind === "compare");
          if (firstCompare) {
            event.preventDefault();
            openCompareLightbox({
              entry: firstCompare,
              mode:
                event.key === " "
                  ? "toggle"
                  : firstCompare.zoom
                    ? "zoom"
                    : "slider",
              split: 50,
            });
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const archivedTracks = createMemo(() => props.tracks.filter((t) => Boolean(t.archived)));

  const isDirectlyTargetedArchived = createMemo(() => {
    const state = props.urlState;
    const itemRef = parseItemRef(state.item);
    return archivedTracks().some(
      (t) =>
        t.id === state.track ||
        t.id === itemRef?.trackId ||
        (state.cat !== "All" && t.category === state.cat),
    );
  });

  const activePoolTracks = createMemo(() => {
    if (showArchived() || isDirectlyTargetedArchived()) return props.tracks;
    return props.tracks.filter((t) => !t.archived);
  });

  const counts = createMemo(() => categoryCounts(activePoolTracks()));

  const visibleCategories = createMemo(() =>
    CATEGORIES.filter((cat) => cat === "All" || counts()[cat] > 0 || props.urlState.cat === cat),
  );

  const filteredTracks = createMemo(() =>
    searchTracks(filterTracks(activePoolTracks(), props.urlState.cat), props.urlState.q),
  );

  const groupedTracks = createMemo(() => {
    const source = filteredTracks();
    const groups: { category: PreviewCategory; tracks: PreviewTrack[] }[] = [];
    for (const cat of GROUP_ORDER) {
      const matching = source.filter((t) => t.category === cat);
      if (matching.length > 0) groups.push({ category: cat, tracks: matching });
    }
    return groups;
  });

  // Single active track rendered at a time (zero 130-slider DOM dump!)
  const activeTrack = createMemo<PreviewTrack | null>(() => {
    const list = filteredTracks();
    if (list.length === 0) return null;
    const requested = props.urlState.track;
    if (requested) {
      const found = list.find((t) => t.id === requested);
      if (found) return found;
      const inAll = props.tracks.find((t) => t.id === requested);
      if (inAll && !props.urlState.q && props.urlState.cat === "All") return inAll;
    }
    return list[0] ?? null;
  });

  const lightboxTarget = createMemo(() => {
    const ref = parseItemRef(props.urlState.item);
    if (!ref) return null;
    const track = props.tracks.find((t) => t.id === ref.trackId);
    if (!track) return null;
    const entry = track.entries.find((e) => e.id === ref.entryId);
    if (!entry) return null;
    return { track, entry, renderIndex: ref.renderIndex };
  });

  const selectTrack = (trackId: string) => {
    props.onUpdateUrl({ view: "tracks", track: trackId, item: null });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const copyTrackLink = (trackId: string) => {
    const url = buildShareUrl(window.location.href, {
      view: "tracks",
      track: trackId,
    });
    void copyToClipboard(url, "Track link copied");
  };

  const openCompareLightbox = (payload: CompareActionPayload) => {
    props.onUpdateUrl(
      (prev) => ({
        ...prev,
        view: "tracks",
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

  const copyCompareLink = (payload: CompareActionPayload) => {
    const url = buildShareUrl(window.location.href, {
      view: "tracks",
      track: payload.entry.trackId,
      item: formatItemRef(payload.entry.trackId, payload.entry.id),
      mode: payload.mode,
      pair: payload.pairId ?? null,
      split: payload.split,
    });
    void copyToClipboard(url, "Comparison link copied");
  };

  const openClipLightbox = (entry: PreviewEntry, currentTime?: number | null) => {
    props.onUpdateUrl(
      (prev) => ({
        ...prev,
        view: "tracks",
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

  const copyClipLink = (entry: PreviewEntry, timestamp?: number | null) => {
    const hasTime = timestamp !== null && timestamp !== undefined && timestamp > 0;
    const url = buildShareUrl(window.location.href, {
      view: "tracks",
      track: entry.trackId,
      item: formatItemRef(entry.trackId, entry.id),
      t: hasTime ? timestamp : null,
    });
    void copyToClipboard(
      url,
      hasTime ? `Clip link copied at ${formatTimestamp(timestamp)}` : "Clip link copied",
    );
  };

  const copyRawAssetUrl = (assetSrc: string, label = "Raw asset URL copied") => {
    const abs = resolveAbsoluteAssetUrl(window.location.href, assetSrc);
    void copyToClipboard(abs, label);
  };

  return (
    <div class="mx-auto max-w-[90rem] px-4 pt-4 pb-16">
      {/* Filter & Search sub-bar */}
      <div class="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div class="flex flex-wrap items-center gap-1">
          <Tabs
            value={props.urlState.cat}
            onChange={(val) =>
              props.onUpdateUrl({ view: "tracks", cat: val as PreviewCategory, track: null })
            }
          >
            <Tabs.List class="flex flex-wrap items-center gap-1" aria-label="Filter tracks by category">
              <For each={visibleCategories()}>
                {(tab) => (
                  <Tabs.Trigger value={tab} class="btn px-2 py-0.5 text-xs">
                    <span>{tab}</span>
                    <span class="rounded bg-track px-1.25 py-0.25 text-[11px] text-mute tabular-nums">
                      {counts()[tab]}
                    </span>
                  </Tabs.Trigger>
                )}
              </For>
            </Tabs.List>
          </Tabs>
          <Show when={archivedTracks().length > 0}>
            <button
              type="button"
              class="btn px-2 py-0.5 text-xs text-mute"
              aria-pressed={showArchived()}
              onClick={() => setShowArchived((v) => !v)}
            >
              <Archive class="size-3" />
              <span>Archived</span>
              <span class="rounded bg-track px-1.25 py-0.25 text-[11px] text-mute tabular-nums">
                {archivedTracks().length}
              </span>
            </button>
          </Show>
        </div>

        <div class="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial">
          <div class="relative min-w-[11rem] flex-1 sm:w-60 sm:flex-initial">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
            <input
              ref={searchInputRef}
              type="search"
              value={props.urlState.q}
              onInput={(e) => props.onUpdateUrl({ view: "tracks", q: e.currentTarget.value })}
              placeholder="Search tracks, scenes... (/)"
              aria-label="Fuzzy search PR tracks"
              class="w-full rounded-md border border-line bg-card py-1 pr-7 pl-8 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
            />
            <Show when={props.urlState.q}>
              <button
                type="button"
                class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-mute hover:text-ink"
                onClick={() => props.onUpdateUrl({ q: "" })}
                aria-label="Clear search"
              >
                <X class="size-3.5" />
              </button>
            </Show>
          </div>

          <button
            type="button"
            class="btn px-2 py-1 text-xs"
            aria-pressed={compact()}
            onClick={() => setCompact((v) => !v)}
          >
            <Show when={compact()} fallback={<LayoutGrid class="size-3.5" />}>
              <Rows3 class="size-3.5" />
            </Show>
            <span class="max-md:hidden">{compact() ? "Compact" : "Detailed"}</span>
          </button>
        </div>
      </div>

      {/* Mobile track selector */}
      <div class="mb-4 lg:hidden">
        <label class="sr-only" for="mobile-track-select">
          Select PR track
        </label>
        <select
          id="mobile-track-select"
          class="w-full rounded-md border border-line bg-card px-3 py-1.5 text-sm text-ink"
          value={activeTrack()?.id ?? ""}
          onChange={(e) => {
            if (e.currentTarget.value) selectTrack(e.currentTarget.value);
          }}
        >
          <For each={groupedTracks()}>
            {(group) => (
              <optgroup label={`${group.category} (${group.tracks.length})`}>
                <For each={group.tracks}>
                  {(track) => (
                    <option value={track.id}>
                      {track.title} ({track.entries.length})
                    </option>
                  )}
                </For>
              </optgroup>
            )}
          </For>
        </select>
      </div>

      <div class="flex items-start gap-6">
        {/* Left Track Navigator (Desktop) */}
        <aside
          aria-label="PR Tracks"
          class="toc-scroll sticky top-20 hidden max-h-[calc(100vh-6rem)] w-64 shrink-0 overflow-y-auto pr-1 lg:block"
        >
          <div class="flex flex-col gap-4">
            <For each={groupedTracks()}>
              {(group) => (
                <div>
                  <div class="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold tracking-wider text-mute uppercase">
                    <span>{group.category}</span>
                    <span class="tabular-nums">{group.tracks.length}</span>
                  </div>
                  <ul class="flex flex-col gap-0.5">
                    <For each={group.tracks}>
                      {(track) => {
                        const isActive = () => activeTrack()?.id === track.id;
                        return (
                          <li class="group flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => selectTrack(track.id)}
                              class="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors"
                              classList={{
                                "bg-accent/15 font-medium text-accent": isActive(),
                                "text-ink/85 hover:bg-card hover:text-ink": !isActive(),
                              }}
                            >
                              <span class="truncate">{track.title}</span>
                              <span class="shrink-0 rounded bg-track px-1.25 py-0.25 text-[10px] text-mute tabular-nums">
                                {track.entries.length}
                              </span>
                            </button>
                            <button
                              type="button"
                              class="rounded p-1 text-mute opacity-0 transition-opacity group-hover:opacity-100 hover:bg-card hover:text-accent focus-visible:opacity-100"
                              title={`Copy link to ${track.title}`}
                              onClick={() => copyTrackLink(track.id)}
                            >
                              <Link2 class="size-3.5" />
                            </button>
                          </li>
                        );
                      }}
                    </For>
                  </ul>
                </div>
              )}
            </For>
          </div>
        </aside>

        {/* Single Active Track Stage */}
        <main id="content" class="min-w-0 flex-1">
          <Show
            when={activeTrack()}
            fallback={
              <div class="card py-10 text-center">
                <p class="text-base font-medium text-ink">No PR tracks match the current filter.</p>
                <button
                  type="button"
                  class="btn mt-4"
                  onClick={() => props.onUpdateUrl({ view: "tracks", cat: "All", q: "", track: null })}
                >
                  Reset filters
                </button>
              </div>
            }
          >
            {(track) => (
              <section id={track().id} class="flex flex-col gap-4">
                <div class="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <h2 class="text-lg font-semibold text-ink sm:text-xl">{track().title}</h2>
                      <span class="rounded border border-line bg-card px-1.5 py-0.5 text-[11px] text-mute">
                        {track().category}
                      </span>
                      <span class="rounded bg-track px-1.5 py-0.5 text-[11px] text-mute tabular-nums">
                        {track().entries.length} {track().entries.length === 1 ? "item" : "items"}
                      </span>
                      <Show when={shortCommit(track().baseCommit) && shortCommit(track().commit)}>
                        <span class="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[11px] text-mute">
                          {shortCommit(track().baseCommit)}..{shortCommit(track().commit)}
                        </span>
                      </Show>
                    </div>
                    <Show when={track().summary}>
                      {(summary) => (
                        <p class="mt-1 max-w-4xl text-sm leading-relaxed text-mute">{summary()}</p>
                      )}
                    </Show>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5">
                    <RunInGamePopover snippet={buildTrackRepro(track())} />
                    <button
                      type="button"
                      class="btn-icon"
                      onClick={() => copyTrackLink(track().id)}
                    >
                      <Link2 class="size-3.5" />
                      <span>Copy link</span>
                    </button>
                    <Show when={track().overviewImage}>
                      {(overview) => (
                        <>
                          <button
                            type="button"
                            class="btn-icon"
                            onClick={() => copyRawAssetUrl(overview(), "Contact sheet URL copied")}
                          >
                            <Copy class="size-3.5" />
                            <span>Sheet URL</span>
                          </button>
                          <a
                            href={overview()}
                            target="_blank"
                            rel="noreferrer"
                            class="btn-icon"
                          >
                            <ExternalLink class="size-3.5" />
                            <span>Contact sheet</span>
                          </a>
                        </>
                      )}
                    </Show>
                  </div>
                </div>

                <For each={track().entries.filter((e) => e.kind === "viewer")}>
                  {(entry) => (
                    <ViewerCard
                      entry={entry}
                      onCopyViewerLink={(e) => copyTrackLink(e.trackId)}
                      onOpenRenderLightbox={(e, renderIndex) =>
                        props.onUpdateUrl(
                          (prev) => ({
                            ...prev,
                            view: "tracks",
                            track: e.trackId,
                            item: formatItemRef(e.trackId, e.id, renderIndex),
                          }),
                          true,
                        )
                      }
                      onCopyRenderLink={(e, renderIndex) => {
                        const url = buildShareUrl(window.location.href, {
                          view: "tracks",
                          track: e.trackId,
                          item: formatItemRef(e.trackId, e.id, renderIndex),
                        });
                        void copyToClipboard(url, "Render board link copied");
                      }}
                      onCopyRawAssetUrl={(src) => copyRawAssetUrl(src, "Render WebP URL copied")}
                    />
                  )}
                </For>

                <Show when={track().entries.some((e) => e.kind !== "viewer")}>
                  <div
                    class="grid grid-cols-1 gap-4"
                    classList={{
                      "xl:grid-cols-2": !compact(),
                      "md:grid-cols-2 xl:grid-cols-3": compact(),
                    }}
                  >
                    <For each={track().entries.filter((e) => e.kind !== "viewer")}>
                      {(entry) => {
                        const isTargetItem = () => {
                          const ref = parseItemRef(props.urlState.item);
                          return ref?.trackId === entry.trackId && ref?.entryId === entry.id;
                        };
                        return (
                          <Show
                            when={entry.kind === "clip"}
                            fallback={
                              <CompareSlider
                                entry={entry}
                                compact={compact()}
                                highlighted={isTargetItem()}
                                onOpenLightbox={openCompareLightbox}
                                onCopyLink={copyCompareLink}
                              />
                            }
                          >
                            <ClipPlayer
                              entry={entry}
                              compact={compact()}
                              highlighted={isTargetItem()}
                              initialTime={isTargetItem() ? props.urlState.t : null}
                              onOpenLightbox={openClipLightbox}
                              onCopyClipLink={copyClipLink}
                              onCopyMediaUrl={(src) =>
                                copyRawAssetUrl(src, "Direct media URL copied")
                              }
                            />
                          </Show>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </section>
            )}
          </Show>
        </main>
      </div>

      {/* Fullscreen Lightbox */}
      <Show when={lightboxTarget()}>
        {(target) => (
          <LightboxModal
            track={target().track}
            entry={target().entry}
            renderIndex={target().renderIndex}
            mode={props.urlState.mode}
            pairId={props.urlState.pair}
            split={props.urlState.split}
            pixel={props.urlState.pixel}
            initialTime={props.urlState.t}
            onClose={() =>
              props.onUpdateUrl((prev) => ({
                ...prev,
                item: null,
                mode: "slider",
                pair: null,
                split: 50,
                t: null,
              }))
            }
            onNavigate={(nextEntry, nextRenderIndex) =>
              props.onUpdateUrl((prev) => ({
                ...prev,
                track: nextEntry.trackId,
                item: formatItemRef(nextEntry.trackId, nextEntry.id, nextRenderIndex),
                t: null,
              }))
            }
            onChangeMode={(mode: ViewMode) => props.onUpdateUrl({ mode })}
            onChangePair={(pair: string | null) => props.onUpdateUrl({ pair })}
            onChangeSplit={(split: number) => props.onUpdateUrl({ split })}
            onTogglePixel={() => props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))}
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
                  ? `View link copied at ${formatTimestamp(nextTime)}`
                  : "Exact view link copied",
              );
            }}
            onCopyRawUrl={(src) => copyRawAssetUrl(src, "Raw image URL copied")}
          />
        )}
      </Show>
    </div>
  );
}
