import {
  Archive,
  Copy,
  ExternalLink,
  Focus,
  LayoutGrid,
  Link2,
  Monitor,
  Moon,
  Rows3,
  Search,
  Share2,
  Sun,
  X,
} from "lucide-solid";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { applyMode, type Mode, saveMode, storedMode, watchSystemScheme } from "../theme/apply.ts";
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
import { copyToClipboard, ToastHost } from "./toast.tsx";
import {
  buildShareUrl,
  formatItemRef,
  formatTimestamp,
  parseItemRef,
  readWindowUrlState,
  resolveAbsoluteAssetUrl,
  searchTracks,
  subscribeUrlState,
  type UrlState,
  type ViewMode,
  writeWindowUrlState,
} from "./urlState.ts";
import { ViewerCard } from "./ViewerCard.tsx";

const NEXT_MODE: Record<Mode, Mode> = { auto: "light", light: "dark", dark: "auto" };
const THEME_LABEL: Record<Mode, string> = {
  auto: "Auto",
  light: "Light",
  dark: "Dark",
};

const FOOTER_LINKS = [
  { href: "https://raulcorreia7.github.io/bof3-status/", label: "Decompilation status" },
  { href: "https://github.com/raulcorreia7/bof3-previews", label: "This site's source" },
  { href: "https://github.com/raulcorreia7/bof3-player", label: "Audio player" },
];

const GROUP_ORDER: PreviewCategory[] = [
  "Asset Packs",
  "Lighting & Shadows",
  "UI & Fonts",
  "Bugfixes",
  "Clips",
  "3D Models",
];

export function PreviewsApp(props: { tracks: PreviewTrack[] }) {
  const [themeMode, setThemeModeState] = createSignal<Mode>(storedMode());
  const [urlState, setUrlState] = createSignal<UrlState>(readWindowUrlState());
  const [compact, setCompact] = createSignal(false);
  const [showArchived, setShowArchived] = createSignal(false);
  const [visibleTrackId, setVisibleTrackId] = createSignal<string | null>(urlState().track);
  let searchInputRef: HTMLInputElement | undefined;

  // Apply theme
  createEffect(() => {
    applyMode(themeMode());
  });

  const stopWatchingScheme = watchSystemScheme(() => {
    if (themeMode() === "auto") applyMode("auto");
  });
  onCleanup(stopWatchingScheme);

  const cycleTheme = () => {
    const next = NEXT_MODE[themeMode()];
    setThemeModeState(next);
    saveMode(next);
  };

  // Sync URL state -> browser history
  const updateUrlState = (
    updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
    push = false,
  ) => {
    setUrlState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      writeWindowUrlState(next, push);
      return next;
    });
  };

  // Subscribe to popstate / hashchange
  onMount(() => {
    const unsub = subscribeUrlState((next) => {
      setUrlState(next);
      if (next.track) setVisibleTrackId(next.track);
    });
    onCleanup(unsub);

    // Scroll to deep-linked track if not opening a lightbox item
    const initial = urlState();
    if (initial.track && !initial.item) {
      requestAnimationFrame(() => {
        const el = document.getElementById(initial.track!);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  });

  // Global "/" search shortcut
  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (urlState().item) return; // Lightbox handles keys
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if (event.key === "/" && !inInput && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchInputRef?.focus();
        searchInputRef?.select();
      } else if (event.key === "Escape" && document.activeElement === searchInputRef) {
        if (urlState().q) {
          updateUrlState({ q: "" });
        } else {
          searchInputRef?.blur();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const archivedTracks = createMemo(() => props.tracks.filter((t) => Boolean(t.archived)));

  const isDirectlyTargetedArchived = createMemo(() => {
    const state = urlState();
    const itemRef = parseItemRef(state.item);
    return archivedTracks().some(
      (t) =>
        t.id === state.track ||
        t.id === itemRef?.trackId ||
        (state.cat !== "All" && t.category === state.cat),
    );
  });

  // Base pool of tracks: exclude archived unless opted in or directly deep-linked
  const activePoolTracks = createMemo(() => {
    if (showArchived() || isDirectlyTargetedArchived()) return props.tracks;
    return props.tracks.filter((t) => !t.archived);
  });

  // Counts across active pool
  const counts = createMemo(() => categoryCounts(activePoolTracks()));

  // Visible category tabs (hide 0-count archived-only categories like 3D Models when archived is off)
  const visibleCategories = createMemo(() =>
    CATEGORIES.filter((cat) => cat === "All" || counts()[cat] > 0 || urlState().cat === cat),
  );

  // Filtered tracks: category -> fuzzy search -> optional single-track focus
  const categoryFilteredTracks = createMemo(() => filterTracks(activePoolTracks(), urlState().cat));

  const searchedTracks = createMemo(() => searchTracks(categoryFilteredTracks(), urlState().q));

  const visibleTracks = createMemo(() => {
    const state = urlState();
    if (state.focus && state.track) {
      const focused = props.tracks.filter((t) => t.id === state.track);
      if (focused.length > 0) return focused;
    }
    return searchedTracks();
  });

  const visibleItemCount = createMemo(() =>
    visibleTracks().reduce((sum, track) => sum + track.entries.length, 0),
  );

  // Grouped tracks for desktop TOC & mobile jump bar
  const groupedTracks = createMemo(() => {
    const source = urlState().focus ? searchedTracks() : visibleTracks();
    const groups: { category: PreviewCategory; tracks: PreviewTrack[] }[] = [];
    for (const cat of GROUP_ORDER) {
      const matching = source.filter((t) => t.category === cat);
      if (matching.length > 0) {
        groups.push({ category: cat, tracks: matching });
      }
    }
    return groups;
  });

  // Observe visible sections for sticky TOC active highlight
  createEffect(() => {
    const tracks = visibleTracks();
    if (typeof IntersectionObserver === "undefined" || tracks.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisibleTrackId(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: "-15% 0px -70% 0px", threshold: 0 },
    );

    requestAnimationFrame(() => {
      for (const track of tracks) {
        const el = document.getElementById(track.id);
        if (el) observer.observe(el);
      }
    });

    onCleanup(() => observer.disconnect());
  });

  // Resolve active Lightbox target from URL `item`
  const lightboxTarget = createMemo(() => {
    const ref = parseItemRef(urlState().item);
    if (!ref) return null;
    const track = props.tracks.find((t) => t.id === ref.trackId);
    if (!track) return null;
    const entry = track.entries.find((e) => e.id === ref.entryId);
    if (!entry) return null;
    return { track, entry, renderIndex: ref.renderIndex };
  });

  const activeFocusedTrack = createMemo(() => {
    const state = urlState();
    if (!state.focus || !state.track) return null;
    return props.tracks.find((t) => t.id === state.track) ?? null;
  });

  // Share & navigation actions
  const shareCurrentView = () => {
    const url = buildShareUrl(window.location.href, urlState());
    void copyToClipboard(url, "Current view link copied");
  };

  const copyTrackLink = (trackId: string, focused = false) => {
    const url = buildShareUrl(window.location.href, {
      track: trackId,
      focus: focused,
    });
    void copyToClipboard(url, focused ? "Focused track link copied" : "Section link copied");
  };

  const jumpToTrack = (trackId: string) => {
    const currentlyFocused = urlState().focus;
    updateUrlState({
      track: trackId,
      focus: currentlyFocused ? true : false,
    });
    setVisibleTrackId(trackId);
    requestAnimationFrame(() => {
      const el = document.getElementById(trackId);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const toggleFocusTrack = (trackId: string) => {
    const isSameFocused = urlState().focus && urlState().track === trackId;
    if (isSameFocused) {
      updateUrlState({ focus: false });
    } else {
      updateUrlState({ track: trackId, focus: true });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const openCompareLightbox = (payload: CompareActionPayload) => {
    updateUrlState(
      (prev) => ({
        ...prev,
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
      track: payload.entry.trackId,
      item: formatItemRef(payload.entry.trackId, payload.entry.id),
      mode: payload.mode,
      pair: payload.pairId ?? null,
      split: payload.split,
    });
    void copyToClipboard(url, "Comparison link copied");
  };

  const openClipLightbox = (entry: PreviewEntry, currentTime?: number | null) => {
    updateUrlState(
      (prev) => ({
        ...prev,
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

  const openViewerRenderLightbox = (entry: PreviewEntry, renderIndex: number) => {
    updateUrlState(
      (prev) => ({
        ...prev,
        track: entry.trackId,
        item: formatItemRef(entry.trackId, entry.id, renderIndex),
        mode: "slider",
        pair: null,
        split: 50,
        t: null,
      }),
      true,
    );
  };

  const copyViewerRenderLink = (entry: PreviewEntry, renderIndex: number) => {
    const url = buildShareUrl(window.location.href, {
      track: entry.trackId,
      item: formatItemRef(entry.trackId, entry.id, renderIndex),
    });
    void copyToClipboard(url, "Render board link copied");
  };

  const copyViewerLink = (entry: PreviewEntry) => {
    const url = buildShareUrl(window.location.href, {
      track: entry.trackId,
      focus: true,
    });
    void copyToClipboard(url, "3D Studio link copied");
  };

  const closeLightbox = () => {
    updateUrlState((prev) => ({
      ...prev,
      item: null,
      mode: "slider",
      pair: null,
      split: 50,
      t: null,
    }));
  };

  return (
    <div class="min-h-screen bg-bg text-ink">
      {/* Sticky top studio bar */}
      <header class="sticky top-0 z-30 border-b border-line bg-bg/92 backdrop-blur-md">
        <div class="mx-auto max-w-[90rem] px-4 py-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h1 class="text-lg leading-tight font-bold tracking-tight sm:text-xl">
                  Breath of Fire III visual previews
                </h1>
                <span class="text-xs text-mute tabular-nums">
                  {activePoolTracks().length} tracks · {counts().All} items
                </span>
              </div>
              <nav
                class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-mute"
                aria-label="Site"
              >
                <a href="https://raulcorreia7.github.io/bof3-status/">Decompilation status</a>
                <span class="font-medium text-ink" aria-current="page">
                  Previews
                </span>
                <span class="hidden sm:inline">
                  2D-native remaster assets, modern lighting &amp; shadows, spells &amp; VFX, boss widescreen, and UI &amp; fonts
                </span>
              </nav>
            </div>

            {/* Search + Density + Share + Theme */}
            <div class="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial">
              <div class="relative min-w-[11rem] flex-1 sm:w-64 sm:flex-initial">
                <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={urlState().q}
                  onInput={(e) => updateUrlState({ q: e.currentTarget.value, focus: false })}
                  placeholder="Search tracks, scenes, presets... (/)"
                  aria-label="Fuzzy search previews"
                  class="w-full rounded-md border border-line bg-card py-1 pr-7 pl-8 text-sm text-ink placeholder:text-mute focus:border-accent focus:outline-none"
                />
                <Show when={urlState().q}>
                  <button
                    type="button"
                    class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-mute hover:text-ink"
                    onClick={() => updateUrlState({ q: "" })}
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
                title={compact() ? "Switch to detailed cards" : "Switch to compact cards"}
              >
                <Show when={compact()} fallback={<LayoutGrid class="size-3.5" />}>
                  <Rows3 class="size-3.5" />
                </Show>
                <span class="max-md:hidden">{compact() ? "Compact" : "Detailed"}</span>
              </button>

              <button
                type="button"
                class="btn border-accent/50 px-2.5 py-1 text-xs text-accent"
                onClick={shareCurrentView}
                title="Copy shareable URL for current view"
              >
                <Share2 class="size-3.5" />
                <span class="max-sm:hidden">Share view</span>
              </button>

              <button
                type="button"
                class="btn px-2 py-1 text-xs"
                onClick={cycleTheme}
                title={`Theme: ${THEME_LABEL[themeMode()]} (click to switch)`}
              >
                <Show when={themeMode() === "light"}>
                  <Sun class="size-3.5" />
                </Show>
                <Show when={themeMode() === "dark"}>
                  <Moon class="size-3.5" />
                </Show>
                <Show when={themeMode() === "auto"}>
                  <Monitor class="size-3.5" />
                </Show>
                <span class="max-md:hidden">{THEME_LABEL[themeMode()]}</span>
              </button>
            </div>
          </div>

          {/* Category filter pills + Mobile jump bar */}
          <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div
              class="flex flex-wrap gap-1"
              role="tablist"
              aria-label="Filter previews by category"
            >
              <For each={visibleCategories()}>
                {(tab) => {
                  const count = () => counts()[tab];
                  const active = () => urlState().cat === tab && !urlState().focus;
                  return (
                    <button
                      type="button"
                      role="tab"
                      class="btn px-2 py-0.5 text-xs"
                      aria-selected={active()}
                      aria-pressed={active()}
                      onClick={() => updateUrlState({ cat: tab, focus: false })}
                    >
                      <span>{tab}</span>
                      <span class="rounded bg-track px-1.25 py-0.25 text-[11px] text-mute tabular-nums">
                        {count()}
                      </span>
                    </button>
                  );
                }}
              </For>
              <Show when={archivedTracks().length > 0}>
                <button
                  type="button"
                  class="btn px-2 py-0.5 text-xs text-mute"
                  aria-pressed={showArchived()}
                  onClick={() => setShowArchived((v) => !v)}
                  title="Show or hide archived experimental tracks"
                >
                  <Archive class="size-3" />
                  <span>Archived experiments</span>
                  <span class="rounded bg-track px-1.25 py-0.25 text-[11px] text-mute tabular-nums">
                    {archivedTracks().length}
                  </span>
                </button>
              </Show>
            </div>

            {/* Compact mobile jump bar */}
            <div class="w-full sm:w-auto lg:hidden">
              <label class="sr-only" for="mobile-track-jump">
                Jump to track
              </label>
              <select
                id="mobile-track-jump"
                class="w-full rounded-md border border-line bg-card px-2.5 py-1 text-xs text-ink sm:w-56"
                value={visibleTrackId() ?? ""}
                onChange={(e) => {
                  const id = e.currentTarget.value;
                  if (id) jumpToTrack(id);
                }}
              >
                <option value="">Jump to track ({visibleTracks().length})...</option>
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
          </div>
        </div>
      </header>

      {/* Main layout: Sticky Desktop TOC + Gallery Content */}
      <div class="mx-auto flex max-w-[90rem] items-start gap-6 px-4 pt-5 pb-16">
        {/* Sticky Desktop Table-of-Contents Sidebar */}
        <aside
          aria-label="Track navigation"
          class="toc-scroll sticky top-28 hidden max-h-[calc(100vh-8rem)] w-64 shrink-0 overflow-y-auto pr-1 lg:block"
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
                        const isActive = () =>
                          (urlState().focus && urlState().track === track.id) ||
                          (!urlState().focus && visibleTrackId() === track.id);
                        return (
                          <li class="group flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => jumpToTrack(track.id)}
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
                              aria-label={`Copy link to ${track.title}`}
                              onClick={() => copyTrackLink(track.id, false)}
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

        {/* Main Gallery */}
        <main id="content" class="flex min-w-0 flex-1 flex-col gap-8">
          {/* Active Focus or Search Banner */}
          <Show when={activeFocusedTrack() || urlState().q.trim() !== ""}>
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent/8 px-3.5 py-2 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <Show when={activeFocusedTrack()}>
                  {(track) => (
                    <span>
                      Focused subsection: <strong class="text-ink">{track().title}</strong>
                    </span>
                  )}
                </Show>
                <Show when={urlState().q.trim() !== ""}>
                  <span>
                    Search <code class="rounded bg-card px-1.5 py-0.5 text-ink">{urlState().q}</code>
                    {" "}— {visibleTracks().length} tracks · {visibleItemCount()} items
                  </span>
                </Show>
              </div>
              <div class="flex items-center gap-1.5">
                <Show when={activeFocusedTrack()}>
                  <button
                    type="button"
                    class="btn-icon"
                    onClick={() => updateUrlState({ focus: false })}
                  >
                    Show all tracks
                  </button>
                </Show>
                <Show when={urlState().q.trim() !== ""}>
                  <button
                    type="button"
                    class="btn-icon"
                    onClick={() => updateUrlState({ q: "" })}
                  >
                    Clear search
                  </button>
                </Show>
              </div>
            </div>
          </Show>

          <Show
            when={visibleTracks().length > 0}
            fallback={
              <div class="card py-10 text-center">
                <p class="text-base font-medium text-ink">
                  No previews match the current filter
                  <Show when={urlState().q.trim() !== ""}>
                    {" "}for <code>{urlState().q}</code>
                  </Show>
                  .
                </p>
                <p class="mt-1 text-sm text-mute">
                  Try clearing the search query or switching back to All categories.
                </p>
                <button
                  type="button"
                  class="btn mt-4"
                  onClick={() => updateUrlState({ cat: "All", q: "", focus: false })}
                >
                  Reset filters
                </button>
              </div>
            }
          >
            <For each={visibleTracks()}>
              {(track) => {
                const isFocused = () => urlState().focus && urlState().track === track.id;
                return (
                  <section id={track.id} class="flex scroll-mt-28 flex-col gap-4">
                    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-2.5">
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <h2 class="text-lg font-semibold text-ink sm:text-xl">{track.title}</h2>
                          <span class="rounded border border-line bg-card px-1.5 py-0.5 text-[11px] text-mute">
                            {track.category}
                          </span>
                          <span class="rounded bg-track px-1.5 py-0.5 text-[11px] text-mute tabular-nums">
                            {track.entries.length}{" "}
                            {track.entries.length === 1 ? "item" : "items"}
                          </span>
                          <Show when={shortCommit(track.baseCommit) && shortCommit(track.commit)}>
                            <span class="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[11px] text-mute">
                              {shortCommit(track.baseCommit)}..{shortCommit(track.commit)}
                            </span>
                          </Show>
                        </div>
                        <Show when={track.summary}>
                          {(summary) => (
                            <p class="mt-1 max-w-4xl text-sm leading-relaxed text-mute">
                              {summary()}
                            </p>
                          )}
                        </Show>
                      </div>

                      {/* Subsection actions */}
                      <div class="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          class="btn-icon"
                          title={`Copy shareable link to ${track.title}`}
                          onClick={() => copyTrackLink(track.id, false)}
                        >
                          <Link2 class="size-3.5" />
                          <span>Copy link</span>
                        </button>
                        <button
                          type="button"
                          class="btn-icon"
                          aria-pressed={isFocused()}
                          title={isFocused() ? "Exit single-track focus" : "Focus this subsection"}
                          onClick={() => toggleFocusTrack(track.id)}
                        >
                          <Focus class="size-3.5" />
                          <span>{isFocused() ? "All tracks" : "Focus"}</span>
                        </button>
                        <Show when={track.overviewImage}>
                          {(overview) => (
                            <>
                              <button
                                type="button"
                                class="btn-icon"
                                title="Copy raw contact sheet WebP URL"
                                onClick={() =>
                                  copyRawAssetUrl(overview(), "Contact sheet URL copied")
                                }
                              >
                                <Copy class="size-3.5" />
                                <span class="max-sm:hidden">Sheet URL</span>
                              </button>
                              <a
                                href={overview()}
                                target="_blank"
                                rel="noreferrer"
                                class="btn-icon"
                                title="Open contact sheet WebP"
                              >
                                <ExternalLink class="size-3.5" />
                                <span class="max-sm:hidden">Contact sheet</span>
                              </a>
                            </>
                          )}
                        </Show>
                      </div>
                    </div>

                    <For each={track.entries.filter((entry) => entry.kind === "viewer")}>
                      {(entry) => (
                        <ViewerCard
                          entry={entry}
                          highlighted={urlState().track === track.id && urlState().focus}
                          onCopyViewerLink={copyViewerLink}
                          onOpenRenderLightbox={openViewerRenderLightbox}
                          onCopyRenderLink={copyViewerRenderLink}
                          onCopyRawAssetUrl={(src) => copyRawAssetUrl(src, "Render WebP URL copied")}
                        />
                      )}
                    </For>

                    <Show when={track.entries.some((entry) => entry.kind !== "viewer")}>
                      <div
                        class="grid grid-cols-1 gap-4"
                        classList={{
                          "xl:grid-cols-2": !compact(),
                          "md:grid-cols-2 xl:grid-cols-3": compact(),
                        }}
                      >
                        <For each={track.entries.filter((entry) => entry.kind !== "viewer")}>
                          {(entry) => {
                            const isTargetItem = () => {
                              const ref = parseItemRef(urlState().item);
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
                                  initialTime={isTargetItem() ? urlState().t : null}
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
                );
              }}
            </For>
          </Show>

          <footer class="mt-4 border-t border-line pt-4 text-sm text-mute">
            <p>
              Static visual verification bundles rendered from clean-room tools and remaster tracks.
            </p>
            <nav class="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="Project links">
              <For each={FOOTER_LINKS}>
                {(link) => (
                  <a class="text-ink hover:underline" href={link.href}>
                    {link.label}
                  </a>
                )}
              </For>
            </nav>
            <p class="mt-2">
              A fan project, not affiliated with or endorsed by Capcom. Breath of Fire is a Capcom
              trademark. No game data is included.
            </p>
          </footer>
        </main>
      </div>

      {/* Fullscreen Synchronized Lightbox */}
      <Show when={lightboxTarget()}>
        {(target) => (
          <LightboxModal
            track={target().track}
            entry={target().entry}
            renderIndex={target().renderIndex}
            mode={urlState().mode}
            pairId={urlState().pair}
            split={urlState().split}
            pixel={urlState().pixel}
            initialTime={urlState().t}
            onClose={closeLightbox}
            onNavigate={(nextEntry, nextRenderIndex) => {
              updateUrlState((prev) => ({
                ...prev,
                track: nextEntry.trackId,
                item: formatItemRef(nextEntry.trackId, nextEntry.id, nextRenderIndex),
                t: null,
              }));
            }}
            onChangeMode={(mode: ViewMode) => updateUrlState({ mode })}
            onChangePair={(pair: string | null) => updateUrlState({ pair })}
            onChangeSplit={(split: number) => updateUrlState({ split })}
            onTogglePixel={() => updateUrlState((prev) => ({ ...prev, pixel: !prev.pixel }))}
            onCopyExactLink={(overrideTime) => {
              const state = urlState();
              const nextTime =
                overrideTime !== undefined && overrideTime !== null && overrideTime > 0
                  ? overrideTime
                  : state.t;
              const url = buildShareUrl(window.location.href, {
                ...state,
                t: nextTime,
              });
              void copyToClipboard(
                url,
                nextTime ? `View link copied at ${formatTimestamp(nextTime)}` : "Exact view link copied",
              );
            }}
            onCopyRawUrl={(assetSrc) => copyRawAssetUrl(assetSrc, "Raw image URL copied")}
          />
        )}
      </Show>

      <ToastHost />
    </div>
  );
}
