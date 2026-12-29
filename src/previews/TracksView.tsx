import { Collapsible } from "@kobalte/core/collapsible";
import { Tabs } from "@kobalte/core/tabs";
import {
  Archive,
  ArrowUpRight,
  ChevronDown,
  Copy,
  Diff,
  ExternalLink,
  LayoutGrid,
  Rows3,
  Search,
  ShieldCheck,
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
import { extractQaBadges, VISUAL_PR_LEDGER } from "./share.ts";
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

const GROUP_ORDER: PreviewCategory[] = [
  "Lighting & Shadows",
  "Water & Atmosphere",
  "Spells & VFX",
  "Boss & Widescreen",
  "Transitions, Motion & Audio",
  "UI, Fonts & Native Layouts",
  "Modern Assets",
];

import type { ShortItem, SpellsManifest } from "./model.ts";
import { SpellsExplorer } from "./SpellsExplorer.tsx";
export function TracksView(props: {
  tracks: PreviewTrack[];
  shorts?: ShortItem[];
  spells?: SpellsManifest;
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
}) {
  const [compact, setCompact] = createSignal(false);
  const [showArchived, setShowArchived] = createSignal(false);
  const [ledgerOpen, setLedgerOpen] = createSignal(false);
  const [trackDetailsOpen, setTrackDetailsOpen] = createSignal(false);
  let searchInputRef: HTMLInputElement | undefined;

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
          (event.key === "d" || event.key === "D" || event.key === "z" || event.key === "Z" || event.key === " ") &&
          !(event.key === " " && (tag === "button" || tag === "a" || role === "tab"))
        ) {
          const firstCompare = current?.entries.find((e) => e.kind === "compare");
          if (firstCompare) {
            event.preventDefault();
            openCompareLightbox({
              entry: firstCompare,
              mode:
                event.key === "d" || event.key === "D"
                  ? "diff"
                  : event.key === " "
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
    setTrackDetailsOpen(false);
    props.onUpdateUrl({ view: "tracks", track: trackId, item: null });
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    <div class="mx-auto max-w-[90rem] px-3 pt-4 pb-16 sm:px-4">
      {/* Filter, Search & PR Ledger sub-bar */}
      <div class="mb-4 flex min-w-0 flex-col gap-2.5 border-b border-line pb-3 sm:gap-3">
        <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div class="strip-scroll items-center gap-1.5">
            <Tabs
              value={props.urlState.cat}
              onChange={(val) =>
                props.onUpdateUrl({ view: "tracks", cat: val as PreviewCategory, track: null })
              }
              class="shrink-0 sm:shrink"
            >
              <Tabs.List class="flex flex-nowrap items-center gap-1.5 sm:flex-wrap" aria-label="Filter tracks by domain">
                <For each={visibleCategories()}>
                  {(tab) => (
                    <Tabs.Trigger value={tab} class="btn shrink-0 rounded-full px-2.5 py-0.5 text-xs">
                      <span>{tab}</span>
                      <span class="rounded-full bg-track px-1.5 py-0.25 text-[10px] text-mute tabular-nums">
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
                class="btn shrink-0 rounded-full px-2.5 py-0.5 text-xs text-mute"
                aria-pressed={showArchived()}
                onClick={() => setShowArchived((v) => !v)}
              >
                <Archive class="size-3" />
                <span>Archived</span>
                <span class="rounded-full bg-track px-1.5 text-[10px] tabular-nums">
                  {archivedTracks().length}
                </span>
              </button>
            </Show>
          </div>

          <div class="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial">
            <Show when={props.spells}>
              <button
                type="button"
                class="btn rounded-full border-accent/45 px-2.5 py-1 text-xs text-accent"
                onClick={() =>
                  props.onUpdateUrl(
                    {
                      view: "tracks",
                      cat: "Spells & VFX",
                      track: "spell-vfx",
                      spell: props.urlState.spell ?? "093-inferno",
                    },
                    true,
                  )
                }
              >
                <span>Browse All Spells ({props.spells?.spells.length ?? 0})</span>
              </button>
            </Show>
            <button
              type="button"
              class="btn rounded-full px-2.5 py-1 text-xs"
              aria-expanded={ledgerOpen()}
              aria-pressed={ledgerOpen()}
              onClick={() => setLedgerOpen((v) => !v)}
            >
              <ShieldCheck class="size-3.5 text-emerald-400" />
              <span>PR Index ({VISUAL_PR_LEDGER.length})</span>
              <ChevronDown
                class="size-3 transition-transform"
                classList={{ "rotate-180": ledgerOpen() }}
              />
            </button>

            <div class="relative min-w-[10rem] flex-1 sm:w-56 sm:flex-initial">
              <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
              <input
                ref={searchInputRef}
                type="search"
                value={props.urlState.q}
                onInput={(e) => props.onUpdateUrl({ view: "tracks", q: e.currentTarget.value })}
                placeholder="Search PR #, scene... (/)"
                aria-label="Fuzzy search PR tracks"
                class="w-full rounded-full border border-line bg-card py-1.5 pr-9 pl-8 text-sm text-ink placeholder:text-mute focus:border-accent focus:outline-none sm:py-1 sm:text-xs"
              />
              <Show when={props.urlState.q}>
                <button
                  type="button"
                  class="absolute top-1/2 right-1 -translate-y-1/2 rounded p-2 text-mute hover:text-ink sm:p-0.5"
                  onClick={() => props.onUpdateUrl({ q: "" })}
                  aria-label="Clear search"
                >
                  <X class="size-3.5" />
                </button>
              </Show>
            </div>

            <button
              type="button"
              class="btn rounded-full px-2.5 py-1 text-xs"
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

        {/* Expandable Visual PR Coverage Ledger */}
        <Collapsible open={ledgerOpen()} onOpenChange={setLedgerOpen}>
          <Collapsible.Content class="rounded-2xl border border-line bg-card/85 p-3.5 shadow-inner">
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-semibold text-ink">
                Visual, Lighting, Water, VFX, Motion &amp; UI PR Index
              </span>
              <span class="text-mute">
                Click any live PR to jump directly to its proofs or Layout Lab
              </span>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              <For each={VISUAL_PR_LEDGER}>
                {(item) => {
                  const statusClass = () => {
                    if (item.status === "Live proof") {
                      return "border-emerald-500/35 bg-emerald-500/12 text-emerald-300";
                    }
                    if (item.status === "Layout Lab") {
                      return "border-accent/40 bg-accent/12 text-accent";
                    }
                    if (item.status === "Shorts audio") {
                      return "border-indigo-400/40 bg-indigo-500/12 text-indigo-300";
                    }
                    return "border-amber-500/35 bg-amber-500/10 text-amber-300";
                  };

                  const content = () => (
                    <div class="flex h-full flex-col justify-between gap-1.5 rounded-xl border border-line bg-bg/70 p-2.5 text-left transition hover:border-accent/55">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-mono text-[11px] font-semibold text-accent">
                          {item.pr}
                        </span>
                        <span class={`rounded-full border px-1.5 py-0.25 text-[10px] font-medium ${statusClass()}`}>
                          {item.status}
                        </span>
                      </div>
                      <p class="text-xs font-medium text-ink">{item.title}</p>
                      <div class="flex items-center justify-between gap-1 text-[10px] text-mute">
                        <span class="truncate">{item.note ?? item.domain}</span>
                        <Show when={item.target}>
                          <ArrowUpRight class="size-3 shrink-0 text-accent" />
                        </Show>
                      </div>
                    </div>
                  );

                  return (
                    <Show
                      when={item.target}
                      fallback={<div>{content()}</div>}
                    >
                      {(target) => {
                        const t = target();
                        if ("href" in t) {
                          return (
                            <a href={t.href} class="hover:no-underline">
                              {content()}
                            </a>
                          );
                        }
                        if (t.view === "shorts") {
                          return (
                            <button
                              type="button"
                              class="cursor-pointer text-left"
                              onClick={() => props.onUpdateUrl({ view: "shorts" }, true)}
                            >
                              {content()}
                            </button>
                          );
                        }
                        return (
                          <button
                            type="button"
                            class="cursor-pointer text-left"
                            onClick={() => {
                              setLedgerOpen(false);
                              props.onUpdateUrl(
                                { view: "tracks", cat: "All", track: t.track, item: null },
                                true,
                              );
                            }}
                          >
                            {content()}
                          </button>
                        );
                      }}
                    </Show>
                  );
                }}
              </For>
            </div>
          </Collapsible.Content>
        </Collapsible>
      </div>

      {/* Mobile track selector */}
      <div class="mb-4 lg:hidden">
        <label class="sr-only" for="mobile-track-select">
          Select PR track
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

      <div class="flex items-start gap-5">
        {/* Left Track Navigator (Desktop) */}
        <aside
          aria-label="PR Tracks"
          class="toc-scroll sticky top-20 hidden max-h-[calc(100vh-6rem)] w-64 shrink-0 overflow-y-auto pr-1 lg:block"
        >
          <div class="flex flex-col gap-4">
            <For each={groupedTracks()}>
              {(group) => (
                <div>
                  <div class="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold tracking-wider text-mute uppercase">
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
            {(track) => {
              const qaBadges = createMemo(() => extractQaBadges(track().summary));
              const repro = createMemo(() => buildTrackRepro(track()));
              const firstCompare = createMemo(() =>
                track().entries.find((e) => e.kind === "compare"),
              );
              const overview = createMemo(() => track().overviewImage);

              return (
                <section id={track().id} class="flex flex-col gap-4">
                  <Show
                    when={
                      props.spells &&
                      (track().category === "Spells & VFX" || Boolean(props.urlState.spell))
                    }
                  >
                    <SpellsExplorer
                      manifest={props.spells!}
                      selectedSpellId={props.urlState.spell}
                      onSelectSpell={(spellId) =>
                        props.onUpdateUrl({
                          view: "tracks",
                          cat: "Spells & VFX",
                          track: track().id,
                          spell: spellId,
                        })
                      }
                      onOpenLightbox={(entry, mode) =>
                        openCompareLightbox({ entry, mode, split: 50 })
                      }
                    />
                  </Show>
                  <div class="card flex flex-col gap-3 p-4">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <Show when={track().pr}>
                            {(pr) => (
                              <button
                                type="button"
                                onClick={() => setTrackDetailsOpen((v) => !v)}
                                class="pr-badge cursor-pointer hover:border-accent"
                                title="Expand PR verification & repro details"
                              >
                                {pr()}
                                <ChevronDown
                                  class="ml-0.5 size-2.5 transition-transform"
                                  classList={{ "rotate-180": trackDetailsOpen() }}
                                />
                              </button>
                            )}
                          </Show>
                          <button
                            type="button"
                            onClick={() =>
                              props.onUpdateUrl({ view: "tracks", cat: track().category, track: null })
                            }
                            class="cursor-pointer rounded-full border border-line bg-bg/80 px-2 py-0.5 text-[11px] text-mute transition hover:border-accent hover:text-ink"
                            title={`Filter to ${track().category}`}
                          >
                            {track().category}
                          </button>
                          <For each={qaBadges()}>
                            {(badge) => (
                              <button
                                type="button"
                                onClick={() => setTrackDetailsOpen((v) => !v)}
                                class="qa-pill cursor-pointer hover:border-emerald-400"
                                title="View QA attestation details"
                              >
                                {badge}
                              </button>
                            )}
                          </For>
                          <Show when={shortCommit(track().baseCommit) && shortCommit(track().commit)}>
                            <button
                              type="button"
                              onClick={() => setTrackDetailsOpen((v) => !v)}
                              class="cursor-pointer rounded-full border border-line bg-bg/70 px-2 py-0.5 font-mono text-[10px] text-mute hover:border-accent"
                            >
                              {shortCommit(track().baseCommit)}..{shortCommit(track().commit)}
                            </button>
                          </Show>
                        </div>

                        <h2 class="mt-1.5 text-lg font-bold tracking-tight text-ink sm:text-xl">
                          {track().title}
                        </h2>
                        <Show when={track().summary}>
                          {(summary) => (
                            <p class="mt-1 max-w-4xl text-sm leading-relaxed text-mute">
                              {summary()}
                            </p>
                          )}
                        </Show>
                      </div>

                      <div class="flex flex-wrap items-center gap-1.5">
                        <Show when={firstCompare()}>
                          {(fc) => (
                            <button
                              type="button"
                              class="btn-icon border-rose-500/45 text-rose-300"
                              onClick={() =>
                                openCompareLightbox({
                                  entry: fc(),
                                  mode: "diff",
                                  split: 50,
                                })
                              }
                              title="Open first comparison in Pixel-Diff Bug-Hunting Mode (D)"
                            >
                              <Diff class="size-3.5" />
                              <span class="max-sm:hidden">Diff Mode</span>
                            </button>
                          )}
                        </Show>
                        <RunInGamePopover snippet={repro()} />
                        <ShareMenu
                          accent={true}
                          payload={{
                            title: track().title,
                            subtitle: track().summary?.slice(0, 140),
                            pr: track().pr,
                            domain: track().category,
                            trackId: track().id,
                            cli: repro().cli,
                            urlState: { view: "tracks", track: track().id },
                            imagePath: overview() ?? firstCompare()?.pairs[0]?.afterSrc,
                          }}
                        />
                        <Show when={overview()}>
                          {(ov) => (
                            <a
                              href={ov()}
                              target="_blank"
                              rel="noreferrer"
                              class="btn-icon"
                              title="Open full contact sheet in new tab"
                            >
                              <ExternalLink class="size-3.5" />
                              <span class="max-md:hidden">Sheet</span>
                            </a>
                          )}
                        </Show>
                      </div>
                    </div>

                    {/* Related Audio Motion Reels directly on the canonical PR card */}
                    <Show when={(props.shorts ?? []).filter((s) => s.relatedTrack === track().id).length > 0}>
                      <div class="flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5 text-xs">
                        <span class="text-mute font-medium">Motion Reels:</span>
                        <For each={(props.shorts ?? []).filter((s) => s.relatedTrack === track().id)}>
                          {(reel) => (
                            <button
                              type="button"
                              onClick={() =>
                                props.onUpdateUrl({ view: "shorts", short: reel.id }, true)
                              }
                              class="btn-icon rounded-full border-accent/40 bg-accent/8 px-2.5 py-0.5 text-[11px] text-accent"
                            >
                              <span>{reel.title}</span>
                              <span class="text-[10px] opacity-75">({reel.duration.toFixed(1)}s)</span>
                              <ArrowUpRight class="size-3" />
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Collapsible PR / QA Verification Drawer */}
                    <Collapsible open={trackDetailsOpen()} onOpenChange={setTrackDetailsOpen}>
                      <Collapsible.Content class="flex flex-col gap-2.5 rounded-xl border border-line bg-bg/75 p-3 text-xs">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <span class="font-semibold text-ink">
                            Verification &amp; Triage Details ({track().entries.length} items)
                          </span>
                          <div class="flex flex-wrap items-center gap-1.5">
                            <Show when={track().id === "mods-ui"}>
                              <a href="./layout-lab/" class="btn-icon text-accent">
                                <span>Launch Layout Lab (20)</span>
                                <ArrowUpRight class="size-3" />
                              </a>
                            </Show>
                            <button
                              type="button"
                              class="btn-icon"
                              onClick={() => void copyToClipboard(repro().cli, "CLI command copied")}
                            >
                              <Copy class="size-3" />
                              <span>Copy CLI</span>
                            </button>
                          </div>
                        </div>
                        <pre class="overflow-x-auto rounded-lg border border-line bg-card p-2 font-mono text-[11px] text-ink">
                          <code>{repro().cli}</code>
                        </pre>
                        <div class="flex flex-wrap gap-1 text-[11px] text-mute">
                          <span>Scenes:</span>
                          <For each={track().entries.slice(0, 10)}>
                            {(e) => (
                              <button
                                type="button"
                                class="cursor-pointer rounded bg-track px-1.5 py-0.5 text-ink hover:bg-accent/20 hover:text-accent"
                                onClick={() => {
                                  if (e.kind === "compare") {
                                    openCompareLightbox({ entry: e, mode: "slider", split: 50 });
                                  } else {
                                    openClipLightbox(e, null);
                                  }
                                }}
                              >
                                {e.scene ?? e.id}
                              </button>
                            )}
                          </For>
                          <Show when={track().entries.length > 10}>
                            <span class="px-1">+{track().entries.length - 10} more</span>
                          </Show>
                        </div>
                      </Collapsible.Content>
                    </Collapsible>
                  </div>

                  <div
                    class="grid grid-cols-1 gap-4"
                    classList={{
                      "xl:grid-cols-2": !compact(),
                      "md:grid-cols-2 xl:grid-cols-3": compact(),
                    }}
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
                                compact={compact()}
                                highlighted={isTargetItem()}
                                onOpenLightbox={openCompareLightbox}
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
    </div>
  );
}
