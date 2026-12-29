import { Collapsible } from "@kobalte/core/collapsible";
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Film,
  Grid2x2,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Square,
  X,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { ClipPlayer } from "./ClipPlayer.tsx";
import { type CompareActionPayload, CompareSlider } from "./CompareSlider.tsx";
import { CompareStage } from "./CompareStage.tsx";
import { LightboxModal } from "./LightboxModal.tsx";
import {
  filterTracks,
  type PreviewCategory,
  type PreviewEntry,
  type PreviewTrack,
  type ProjectId,
  type ShortItem,
  shortCommit,
} from "./model.ts";
import { buildTrackRepro } from "./repro.ts";
import { ShareMenu } from "./ShareMenu.tsx";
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

export function TracksView(props: {
  project: ProjectId;
  tracks: PreviewTrack[];
  shorts?: ShortItem[];
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
}) {
  const [sidebarOpen, setSidebarOpen] = createSignal(true);
  const [showArchived, setShowArchived] = createSignal(false);
  const [detailsOpen, setDetailsOpen] = createSignal(false);
  const [debugGrid, setDebugGrid] = createSignal(false);
  const [gridCols, setGridCols] = createSignal<"1up" | "2up">("1up");
  // Active stage selection: "motion" shows linked HD video/GIF pair; number is entry index
  const [stageSel, setStageSel] = createSignal<"motion" | number>("motion");
  const [activePairIdx, setActivePairIdx] = createSignal(0);
  const [shortLightbox, setShortLightbox] = createSignal<{
    track: PreviewTrack;
    entry: PreviewEntry;
    initialTime: number | null;
  } | null>(null);

  let searchInputRef: HTMLInputElement | undefined;

  const archivedTracks = createMemo(() => props.tracks.filter((t) => Boolean(t.archived)));

  const isDirectlyTargetedArchived = createMemo(() => {
    const state = props.urlState;
    const itemRef = parseItemRef(state.item);
    return archivedTracks().some(
      (t) => t.id === state.track || t.id === itemRef?.trackId,
    );
  });

  const activePoolTracks = createMemo(() => {
    if (showArchived() || isDirectlyTargetedArchived()) return props.tracks;
    return props.tracks.filter((t) => !t.archived);
  });

  // Dynamically derive categories from active project's tracks (zero hardcoded arrays!)
  const dynamicCategories = createMemo<{ name: PreviewCategory; count: number }[]>(() => {
    const map = new Map<PreviewCategory, number>();
    let total = 0;
    for (const t of activePoolTracks()) {
      total += t.entries.length;
      map.set(t.category, (map.get(t.category) ?? 0) + t.entries.length);
    }
    const list: { name: PreviewCategory; count: number }[] = [{ name: "All", count: total }];
    for (const [name, count] of map.entries()) {
      list.push({ name, count });
    }
    return list;
  });

  const filteredTracks = createMemo(() =>
    searchTracks(filterTracks(activePoolTracks(), props.urlState.cat), props.urlState.q),
  );

  // Dynamically group filtered tracks by their own categories
  const groupedTracks = createMemo(() => {
    const source = filteredTracks();
    const map = new Map<PreviewCategory, PreviewTrack[]>();
    for (const t of source) {
      const arr = map.get(t.category) ?? [];
      arr.push(t);
      map.set(t.category, arr);
    }
    return [...map.entries()].map(([category, tracks]) => ({ category, tracks }));
  });

  const activeTrack = createMemo<PreviewTrack | null>(() => {
    const list = filteredTracks();
    if (list.length === 0) return null;
    if (props.urlState.track) {
      const found = list.find((t) => t.id === props.urlState.track);
      if (found) return found;
      const inAll = props.tracks.find((t) => t.id === props.urlState.track);
      if (inAll && !props.urlState.q && props.urlState.cat === "All") return inAll;
    }
    if (props.urlState.short && props.shorts) {
      const sh = props.shorts.find((s) => s.id === props.urlState.short);
      if (sh?.relatedTrack) {
        const found = list.find((t) => t.id === sh.relatedTrack);
        if (found) return found;
      }
    }
    return list[0] ?? null;
  });

  const trackShorts = createMemo(() => {
    const t = activeTrack();
    if (!t || !props.shorts) return [];
    return props.shorts.filter((s) => s.relatedTrack === t.id);
  });

  const primaryShort = createMemo(() => {
    const list = trackShorts();
    if (list.length === 0) return null;
    if (props.urlState.short) {
      const exact = list.find((s) => s.id === props.urlState.short);
      if (exact) return exact;
    }
    // Prefer a short with paired before/after videos
    return list.find((s) => s.beforeVideoSrc && s.afterVideoSrc) ?? list[0] ?? null;
  });

  // Reset stage selection cleanly when switching tracks
  createEffect(() => {
    const t = activeTrack();
    const sh = primaryShort();
    if (!t) return;
    setDetailsOpen(false);
    setActivePairIdx(0);
    if (sh && (props.urlState.short || (sh.beforeVideoSrc && sh.afterVideoSrc))) {
      setStageSel("motion");
    } else if (t.entries.length > 0) {
      setStageSel(0);
    } else if (sh) {
      setStageSel("motion");
    }
  });

  const activeEntry = createMemo<PreviewEntry | null>(() => {
    const t = activeTrack();
    if (!t || t.entries.length === 0) return null;
    const sel = stageSel();
    if (typeof sel === "number") {
      return t.entries[sel] ?? t.entries[0] ?? null;
    }
    return t.entries[0] ?? null;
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
    setDebugGrid(false);
    props.onUpdateUrl({
      project: props.project,
      view: "compare",
      track: trackId,
      short: null,
      item: null,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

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
      hasTime ? `Link copied at ${formatTimestamp(timestamp)}` : "Link copied",
    );
  };

  const copyRawAssetUrl = (assetSrc: string, label = "Raw asset URL copied") => {
    void copyToClipboard(resolveAbsoluteAssetUrl(window.location.href, assetSrc), label);
  };

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (props.urlState.item || document.querySelector('[role="dialog"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if (event.key === "/" && !inInput) {
        event.preventDefault();
        searchInputRef?.focus();
        searchInputRef?.select();
      } else if (event.key === "Escape" && document.activeElement === searchInputRef) {
        if (props.urlState.q) props.onUpdateUrl({ q: "" });
        else searchInputRef?.blur();
      } else if (!inInput) {
        if (event.key === "v" || event.key === "V") {
          event.preventDefault();
          if (debugGrid()) {
            setGridCols((c) => (c === "1up" ? "2up" : "1up"));
          } else {
            setDebugGrid(true);
          }
        } else if (event.key === "p" || event.key === "P") {
          event.preventDefault();
          props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <div class="mx-auto max-w-[116rem] px-3 pt-3 pb-16 sm:px-4">
      {/* Compact Filter & Controls Row */}
      <div class="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div class="strip-scroll items-center gap-1">
          <Show when={dynamicCategories().length > 2}>
            <For each={dynamicCategories()}>
              {(cat) => (
                <button
                  type="button"
                  onClick={() =>
                    props.onUpdateUrl({
                      project: props.project,
                      view: "compare",
                      cat: cat.name,
                      track: null,
                    })
                  }
                  class="btn shrink-0 rounded-full px-2.5 py-0.5 text-xs"
                  aria-pressed={props.urlState.cat === cat.name}
                >
                  <span>{cat.name}</span>
                  <span class="rounded-full bg-track px-1.5 text-[10px] text-mute tabular-nums">
                    {cat.count}
                  </span>
                </button>
              )}
            </For>
          </Show>

          <Show when={archivedTracks().length > 0}>
            <button
              type="button"
              class="btn shrink-0 rounded-full px-2.5 py-0.5 text-xs text-mute"
              aria-pressed={showArchived()}
              onClick={() => setShowArchived((v) => !v)}
            >
              <Archive class="size-3" />
              <span>Archived ({archivedTracks().length})</span>
            </button>
          </Show>
        </div>

        <div class="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial">
          <div class="relative min-w-[10rem] flex-1 sm:w-52 sm:flex-initial">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
            <input
              ref={searchInputRef}
              type="search"
              value={props.urlState.q}
              onInput={(e) =>
                props.onUpdateUrl({ project: props.project, view: "compare", q: e.currentTarget.value })
              }
              placeholder="Search track, PR, scene..."
              aria-label="Search tracks"
              class="w-full rounded-full border border-line bg-card py-1 pr-8 pl-8 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
            />
            <Show when={props.urlState.q}>
              <button
                type="button"
                class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-mute hover:text-ink"
                onClick={() => props.onUpdateUrl({ q: "" })}
                aria-label="Clear search"
              >
                <X class="size-3" />
              </button>
            </Show>
          </div>

          <Show when={filteredTracks().length > 1}>
            <button
              type="button"
              class="btn hidden rounded-full px-2.5 py-1 text-xs lg:inline-flex"
              aria-pressed={!sidebarOpen()}
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen() ? "Collapse sidebar" : "Show sidebar"}
            >
              <Show when={sidebarOpen()} fallback={<PanelLeftOpen class="size-3.5" />}>
                <PanelLeftClose class="size-3.5" />
              </Show>
              <span class="max-xl:hidden">{sidebarOpen() ? "Wide" : "Sidebar"}</span>
            </button>
          </Show>
        </div>
      </div>

      {/* Mobile track selector */}
      <Show when={filteredTracks().length > 1}>
        <div class="mb-3 lg:hidden">
          <label class="sr-only" for="mobile-track-select">
            Select track
          </label>
          <select
            id="mobile-track-select"
            class="w-full rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink"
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
                        {track.pr ? `[${track.pr}] ` : ""}
                        {track.title} ({track.entries.length})
                      </option>
                    )}
                  </For>
                </optgroup>
              )}
            </For>
          </select>
        </div>
      </Show>

      <div class="flex items-start gap-4">
        {/* Collapsible Project-Scoped Sidebar */}
        <Show when={sidebarOpen() && filteredTracks().length > 1}>
          <aside
            aria-label="Project tracks"
            class="toc-scroll sticky top-16 hidden max-h-[calc(100vh-5rem)] w-60 shrink-0 overflow-y-auto pr-1 lg:block"
          >
            <div class="flex flex-col gap-3.5">
              <For each={groupedTracks()}>
                {(group) => (
                  <div>
                    <div class="mb-1 flex items-center justify-between px-2 text-[10px] font-semibold tracking-wider text-mute uppercase">
                      <span>{group.category}</span>
                      <span class="tabular-nums">{group.tracks.length}</span>
                    </div>
                    <ul class="flex flex-col gap-0.5">
                      <For each={group.tracks}>
                        {(track) => {
                          const isActive = () => activeTrack()?.id === track.id;
                          return (
                            <li>
                              <button
                                type="button"
                                onClick={() => selectTrack(track.id)}
                                class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors"
                                classList={{
                                  "bg-accent/15 font-medium text-accent": isActive(),
                                  "text-ink/85 hover:bg-card hover:text-ink": !isActive(),
                                }}
                              >
                                <span class="min-w-0 flex-1 truncate">
                                  <Show when={track.pr}>
                                    <span class="mr-1 font-mono text-[10px] text-accent/90">
                                      {track.pr}
                                    </span>
                                  </Show>
                                  {track.title}
                                </span>
                                <span class="shrink-0 rounded-full bg-track px-1.5 py-0.25 text-[10px] text-mute tabular-nums">
                                  {track.entries.length}
                                </span>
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
        </Show>

        {/* Active Track Stage (Digestible by Default, Debug Grid on Demand) */}
        <main id="content" class="min-w-0 flex-1">
          <Show
            when={activeTrack()}
            fallback={
              <div class="card py-10 text-center">
                <p class="text-sm font-medium text-ink">No tracks match the current filter.</p>
                <button
                  type="button"
                  class="btn mt-3 text-xs"
                  onClick={() =>
                    props.onUpdateUrl({ project: props.project, view: "compare", cat: "All", q: "", track: null })
                  }
                >
                  Reset filters
                </button>
              </div>
            }
          >
            {(track) => {
              const repro = createMemo(() => buildTrackRepro(track()));
              const overview = createMemo(() => track().overviewImage);

              const stepScene = (delta: number) => {
                const t = track();
                const sel = stageSel();
                if (sel === "motion") {
                  if (delta > 0 && t.entries.length > 0) setStageSel(0);
                  return;
                }
                const next = sel + delta;
                if (next < 0 && primaryShort()) {
                  setStageSel("motion");
                } else if (next >= 0 && next < t.entries.length) {
                  setStageSel(next);
                  setActivePairIdx(0);
                }
              };

              return (
                <section id={track().id} class="flex flex-col gap-3.5">
                  {/* Minimal Track Header: Title, PR badge, 1-line summary, Share, Details & Repro, Debug Grid toggle */}
                  <div class="card flex flex-col gap-2.5 p-3.5 sm:p-4">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <h2 class="text-base font-bold tracking-tight text-ink sm:text-lg">
                            {track().title}
                          </h2>
                          <Show when={track().pr}>
                            {(pr) => <span class="pr-badge">{pr()}</span>}
                          </Show>
                        </div>
                        <Show when={track().summary}>
                          {(summary) => (
                            <p class="mt-0.5 line-clamp-2 max-w-4xl text-xs leading-relaxed text-mute sm:text-sm">
                              {summary()}
                            </p>
                          )}
                        </Show>
                      </div>

                      <div class="flex flex-wrap items-center gap-1.5">
                        <Show when={track().entries.length > 1}>
                          <button
                            type="button"
                            class="btn-icon text-xs"
                            aria-pressed={debugGrid()}
                            onClick={() => setDebugGrid((v) => !v)}
                            title="Toggle full multi-scene Debug Grid (V)"
                          >
                            <Grid2x2 class="size-3.5" />
                            <span>
                              {debugGrid() ? "Single Stage" : `Debug Grid (All ${track().entries.length})`}
                            </span>
                          </button>
                        </Show>

                        <Show when={debugGrid()}>
                          <div class="inline-flex items-center gap-0.5 rounded-lg border border-line bg-bg/80 p-0.5">
                            <button
                              type="button"
                              class="btn-icon border-0 px-1.5 py-0.5 text-[11px]"
                              aria-pressed={gridCols() === "1up"}
                              onClick={() => setGridCols("1up")}
                              title="1-Up Cinema"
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

                        <button
                          type="button"
                          class="btn-icon text-xs"
                          aria-expanded={detailsOpen()}
                          aria-pressed={detailsOpen()}
                          onClick={() => setDetailsOpen((v) => !v)}
                        >
                          <span>Details &amp; Repro</span>
                          <ChevronDown
                            class="size-3 transition-transform"
                            classList={{ "rotate-180": detailsOpen() }}
                          />
                        </button>

                        <ShareMenu
                          compact={true}
                          payload={{
                            title: track().title,
                            pr: track().pr,
                            domain: track().category,
                            trackId: track().id,
                            cli: repro().cli,
                            urlState: { project: props.project, view: "compare", track: track().id },
                            mp4Path: primaryShort()?.videoSrc,
                            gifPath: primaryShort()?.gifSrc,
                            imagePath: overview() ?? track().entries[0]?.pairs[0]?.afterSrc,
                          }}
                        />
                      </div>
                    </div>

                    {/* ONE Collapsible Details & Repro Drawer */}
                    <Collapsible open={detailsOpen()} onOpenChange={setDetailsOpen}>
                      <Collapsible.Content class="flex flex-col gap-2 rounded-xl border border-line bg-bg/75 p-3 text-xs">
                        <Show when={track().summary}>
                          {(s) => <p class="leading-relaxed text-mute">{s()}</p>}
                        </Show>
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex flex-wrap items-center gap-2 text-mute">
                            <Show when={shortCommit(track().baseCommit) && shortCommit(track().commit)}>
                              <code class="rounded bg-track px-1.5 py-0.5 text-ink">
                                {shortCommit(track().baseCommit)}..{shortCommit(track().commit)}
                              </code>
                            </Show>
                            <Show when={overview()}>
                              {(ov) => (
                                <a
                                  href={ov()}
                                  target="_blank"
                                  rel="noreferrer"
                                  class="btn-icon text-accent"
                                >
                                  <ExternalLink class="size-3" />
                                  <span>Contact Sheet</span>
                                </a>
                              )}
                            </Show>
                          </div>
                          <button
                            type="button"
                            class="btn-icon"
                            onClick={() => void copyToClipboard(repro().cli, "CLI copied")}
                          >
                            <Copy class="size-3" />
                            <span>Copy CLI</span>
                          </button>
                        </div>
                        <pre class="overflow-x-auto rounded-lg border border-line bg-card p-2 font-mono text-[11px] text-ink">
                          <code>{repro().cli}</code>
                        </pre>
                      </Collapsible.Content>
                    </Collapsible>
                  </div>

                  {/* DEFAULT DIGESTIBLE VIEW: One Primary Cinema Stage + Compact Scene Switcher */}
                  <Show
                    when={!debugGrid()}
                    fallback={
                      <div
                        class="grid grid-cols-1 gap-4"
                        classList={{ "xl:grid-cols-2": gridCols() === "2up" }}
                      >
                        <For each={track().entries}>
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
                                    trackPr={track().pr}
                                    highlighted={isTargetItem()}
                                    onOpenLightbox={openCompareLightbox}
                                  />
                                }
                              >
                                <ClipPlayer
                                  entry={entry}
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
                    }
                  >
                    <div class="card flex flex-col gap-3 p-3.5 sm:p-4">
                      {/* Primary Stage: Motion Reel (Video/GIF) OR Active Scene */}
                      <Show
                        when={stageSel() === "motion" && primaryShort()}
                        fallback={
                          <Show when={activeEntry()}>
                            {(entry) => {
                              const pairs = () => entry().pairs;
                              const pair = () => pairs()[activePairIdx()] ?? pairs()[0];
                              return (
                                <Show
                                  when={entry().kind === "compare" && pair()}
                                  fallback={
                                    <CompareStage
                                      title={entry().title}
                                      beforeVideoSrc={entry().beforeVideoSrc}
                                      afterVideoSrc={entry().afterVideoSrc}
                                      videoSrc={entry().clipSrc}
                                      posterSrc={entry().posterSrc}
                                      gifSrc={entry().gifSrc}
                                      beforeLabel={entry().beforeLabel}
                                      afterLabel={entry().afterLabel}
                                      hasAudio={entry().hasAudio}
                                      audioNote={entry().audioNote}
                                      pixel={props.urlState.pixel}
                                      autoplayInView={true}
                                      initialFormat={
                                        entry().clipSrc || entry().afterVideoSrc
                                          ? "video"
                                          : entry().gifSrc
                                            ? "gif"
                                            : "stills"
                                      }
                                      initialView={
                                        entry().beforeVideoSrc && entry().afterVideoSrc ? "side" : "after"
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
                            autoplayInView={true}
                            initialTime={props.urlState.t}
                            initialFormat="video"
                            initialView={reel().beforeVideoSrc && reel().afterVideoSrc ? "side" : "after"}
                            onExpand={(t) => {
                              const r = reel();
                              setShortLightbox({
                                track: track(),
                                entry: {
                                  id: r.id,
                                  trackId: track().id,
                                  title: r.title,
                                  category: track().category,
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
                                initialTime: t > 0 ? t : null,
                              });
                            }}
                            onCopyTimestamp={(t) => {
                              const url = buildShareUrl(window.location.href, {
                                project: props.project,
                                view: "compare",
                                track: track().id,
                                short: reel().id,
                                t: t > 0 ? Math.round(t * 10) / 10 : null,
                              });
                              void copyToClipboard(url, `Link copied at ${formatTimestamp(t)}`);
                            }}
                          />
                        )}
                      </Show>

                      {/* Compact Scene Switcher Strip (step cleanly 1 scene at a time) */}
                      <Show when={track().entries.length > 1 || Boolean(primaryShort())}>
                        <div class="flex items-center gap-1.5 border-t border-line/70 pt-2.5">
                          <button
                            type="button"
                            class="btn-icon shrink-0 px-1.5"
                            onClick={() => stepScene(-1)}
                            aria-label="Previous scene"
                            title="Previous scene"
                          >
                            <ChevronLeft class="size-4" />
                          </button>

                          <div
                            class="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
                            role="tablist"
                            aria-label="Track scenes"
                          >
                            <Show when={primaryShort()}>
                              {(reel) => (
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={stageSel() === "motion"}
                                  onClick={() => setStageSel("motion")}
                                  class="btn-icon shrink-0 rounded-lg px-2.5 py-1 text-xs"
                                  classList={{
                                    "border-accent/70 bg-accent/16 text-accent font-semibold":
                                      stageSel() === "motion",
                                  }}
                                >
                                  <Film class="size-3.5" />
                                  <span>
                                    {reel().beforeVideoSrc ? "Motion Compare (HD)" : "Motion Reel"}
                                  </span>
                                </button>
                              )}
                            </Show>

                            <For each={track().entries}>
                              {(entry, idx) => (
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={stageSel() === idx()}
                                  onClick={() => {
                                    setStageSel(idx());
                                    setActivePairIdx(0);
                                  }}
                                  onDblClick={() => {
                                    setStageSel(idx());
                                    setActivePairIdx(0);
                                    if (entry.kind === "clip") {
                                      openClipLightbox(entry, null);
                                    } else {
                                      openCompareLightbox({
                                        entry,
                                        mode: "slider",
                                        split: 50,
                                      });
                                    }
                                  }}
                                  title="Click to select, double-click to open Fullscreen Lightbox"
                                  class="btn-icon shrink-0 rounded-lg px-2.5 py-1 text-xs"
                                  classList={{
                                    "border-accent/70 bg-accent/16 text-accent font-semibold":
                                      stageSel() === idx(),
                                  }}
                                >
                                  <span class="tabular-nums opacity-70">{idx() + 1}.</span>
                                  <span class="max-w-[14rem] truncate">{entry.title}</span>
                                </button>
                              )}
                            </For>
                          </div>

                          <button
                            type="button"
                            class="btn-icon shrink-0 px-1.5"
                            onClick={() => stepScene(1)}
                            aria-label="Next scene"
                            title="Next scene"
                          >
                            <ChevronRight class="size-4" />
                          </button>
                        </div>
                      </Show>
                    </div>
                  </Show>
                </section>
              );
            }}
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

      {/* Motion Reel Lightbox */}
      <Show when={shortLightbox()}>
        {(target) => (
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
            onTogglePixel={() => props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))}
            onCopyExactLink={(overrideTime) => {
              const url = buildShareUrl(window.location.href, {
                project: props.project,
                view: "compare",
                track: target().track.id,
                short: target().entry.id,
                t: overrideTime && overrideTime > 0 ? Math.round(overrideTime * 10) / 10 : null,
              });
              void copyToClipboard(url, "Motion reel link copied");
            }}
            onCopyRawUrl={(src) => copyRawAssetUrl(src, "Raw media URL copied")}
          />
        )}
      </Show>
    </div>
  );
}
