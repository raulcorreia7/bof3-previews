import { Collapsible } from "@kobalte/core/collapsible";
import {
  Archive,
  Bug,
  ChevronRight,
  Droplets,
  ExternalLink,
  Film,
  FolderOpen,
  GitPullRequest,
  Grid3x3,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutPanelTop,
  Monitor,
  Search,
  Sparkles,
  Sun,
  Tag,
  Wrench,
  X,
} from "lucide-solid";
import { createMemo, createSignal, For, type JSX, Match, Show, Switch } from "solid-js";
import { Badge, Button, Kbd, Panel, SegmentedControl } from "../ui/index.ts";
import {
  filterSpells,
  type MatrixDataset,
  type PreviewCategory,
  SPELL_ELEMENTS,
  SPELL_STATUSES,
  type SpellItem,
  type SpellsManifest,
} from "./model.ts";
import type { AppView } from "./urlState.ts";
import {
  cleanDisplayTitle,
  type ExplorerGroup,
  type GroupMode,
  type MediaFilter,
} from "./workbench.ts";

function DomainIcon(props: { category?: PreviewCategory }) {
  switch (props.category) {
    case "Lighting & Shadows":
      return <Sun class="size-3.5 shrink-0 text-amber-300" />;
    case "Water & Atmosphere":
      return <Droplets class="size-3.5 shrink-0 text-sky-400" />;
    case "Bug Fixes":
      return <Bug class="size-3.5 shrink-0 text-rose-300" />;
    case "Spells & VFX":
      return <Sparkles class="size-3.5 shrink-0 text-amber-300" />;
    case "Boss & Widescreen":
      return <Monitor class="size-3.5 shrink-0 text-indigo-300" />;
    case "Transitions, Motion & Audio":
      return <Film class="size-3.5 shrink-0 text-accent" />;
    case "Dev Room & Tools":
      return <Wrench class="size-3.5 shrink-0 text-cyan-300" />;
    case "UI, Fonts & Native Layouts":
      return <LayoutPanelTop class="size-3.5 shrink-0 text-emerald-300" />;
    case "Modern Assets":
      return <Layers class="size-3.5 shrink-0 text-accent" />;
    default:
      return <FolderOpen class="size-3.5 shrink-0 text-mute" />;
  }
}

function GroupIcon(props: { group: ExplorerGroup }) {
  if (props.group.kind === "pr") {
    return props.group.pr ? (
      <GitPullRequest class="size-3.5 shrink-0 text-accent" />
    ) : (
      <Tag class="size-3.5 shrink-0 text-mute" />
    );
  }
  if (props.group.kind === "release") {
    return <Tag class="size-3.5 shrink-0 text-amber-300" />;
  }
  return <DomainIcon category={props.group.category} />;
}

export interface StudioSidebarProps {
  projectSelector: JSX.Element;
  view: AppView;
  hasMatrix: boolean;
  hasSpells: boolean;
  // Compare Explorer state
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenPalette: () => void;
  mediaFilter: MediaFilter;
  mediaCounts: Record<MediaFilter, number>;
  onSelectMediaFilter: (filter: MediaFilter) => void;
  onSwitchView: (view: AppView) => void;
  groupMode: GroupMode;
  onGroupModeChange: (mode: GroupMode) => void;
  activeCat: PreviewCategory;
  activePrFilter: string | null;
  onClearFilters: () => void;
  onSelectPrFilter: (prNum: string | null) => void;
  groups: ExplorerGroup[];
  activeTrackId: string | null;
  activeAssetKey: string | null;
  onSelectTrack: (trackId: string, assetKey?: string) => void;
  archivedCount: number;
  showArchived: boolean;
  onToggleArchived: () => void;
  // Studio Inputs status indicator
  inputsActiveCount?: number;
  liveEngineReady?: boolean;
  streamTelemetryText?: string;
  onOpenInputs?: () => void;
  // Matrix Explorer state
  datasets: MatrixDataset[];
  activeDatasetId: string | null;
  activeMatrixSceneId: string | null;
  onSelectMatrix: (datasetId: string, sceneId?: string) => void;
  // Spells Explorer state
  spellsManifest?: SpellsManifest;
  activeSpellId: string | null;
  spellElement: string;
  spellStatus: string;
  onSpellElementChange: (el: string) => void;
  onSpellStatusChange: (status: string) => void;
  onSelectSpell: (spellId: string) => void;
  // Optional mobile drawer close callback
  onCloseDrawer?: () => void;
  searchInputRef?: (el: HTMLInputElement) => void;
}

const GROUP_OPTIONS: { value: GroupMode; label: string }[] = [
  { value: "domain", label: "Domain" },
  { value: "pr", label: "PR" },
  { value: "release", label: "Release" },
  { value: "assets", label: "Assets" },
];

export function StudioSidebar(props: StudioSidebarProps) {
  const [collapsedMap, setCollapsedMap] = createSignal<Record<string, boolean>>({});

  const isGroupOpen = (group: ExplorerGroup) => {
    const explicit = collapsedMap()[group.id];
    if (explicit !== undefined) return !explicit;
    if (group.kind === "assets") {
      if (props.searchQuery.trim().length > 0) return true;
      return group.trackId === props.activeTrackId;
    }
    return true;
  };

  const toggleGroup = (groupId: string, currentlyOpen: boolean) => {
    setCollapsedMap((prev) => ({ ...prev, [groupId]: currentlyOpen }));
  };

  const filteredSpells = createMemo<SpellItem[]>(() => {
    if (!props.spellsManifest) return [];
    return filterSpells(props.spellsManifest.spells, {
      q: props.searchQuery,
      element: props.spellElement,
      status: props.spellStatus,
    });
  });

  const filteredDatasets = createMemo(() => {
    const q = props.searchQuery.trim().toLowerCase();
    if (!q) return props.datasets;
    return props.datasets
      .map((ds) => {
        const dsMatch = `${ds.id} ${ds.title} ${ds.summary}`.toLowerCase().includes(q);
        if (dsMatch) return ds;
        const scenes = ds.scenes.filter((s) =>
          `${s.id} ${s.label} ${s.subtitle ?? ""}`.toLowerCase().includes(q),
        );
        return scenes.length > 0 ? { ...ds, scenes } : null;
      })
      .filter((d): d is MatrixDataset => d !== null);
  });

  const hasActiveFilter = () =>
    props.activeCat !== "All" ||
    Boolean(props.activePrFilter) ||
    props.mediaFilter !== "all" ||
    props.searchQuery.trim().length > 0;

  return (
    <Panel>
      {/* Top Pinned Explorer Header: Project Selector + Search + Media Pills + Grouping */}
      <div class="shrink-0 space-y-2.5 border-b border-line-subtle px-3 py-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">{props.projectSelector}</div>
          <Show when={props.onCloseDrawer}>
            {(close) => (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => close()()}
                aria-label="Close Explorer sidebar"
              >
                <X class="size-4" />
              </Button>
            )}
          </Show>
        </div>

        {/* Instant Fuzzy Search Input */}
        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
          <input
            ref={props.searchInputRef}
            type="search"
            value={props.searchQuery}
            onInput={(e) => props.onSearchChange(e.currentTarget.value)}
            placeholder={
              props.view === "spells"
                ? "Filter 241 spells..."
                : props.view === "matrix"
                  ? "Filter datasets & scenes..."
                  : "Filter tracks, PRs, scenes..."
            }
            aria-label="Filter Explorer items"
            class="h-8 w-full rounded-lg border border-line bg-bg pr-14 pl-8 text-xs text-ink shadow-[inset_0_1px_2px_rgba(0,0,0,0.25)] placeholder:text-mute/80 transition-colors focus:border-accent focus:outline-none"
          />
          <Show
            when={props.searchQuery}
            fallback={
              <button
                type="button"
                onClick={props.onOpenPalette}
                title="Open Command Palette (Ctrl+K or /)"
                class="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer transition-opacity hover:opacity-100"
              >
                <Kbd>Ctrl+K</Kbd>
              </button>
            }
          >
            <button
              type="button"
              onClick={() => props.onSearchChange("")}
              aria-label="Clear Explorer search"
              class="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1 text-mute hover:text-ink"
            >
              <X class="size-3.5" />
            </button>
          </Show>
        </div>

        {/* Compact Media Filter Pills: All | Motion | Stills | Matrix | Spells */}
        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Media filter">
          <Button
            variant="subtle"
            size="xs"
            onClick={() => {
              if (props.view !== "compare") props.onSwitchView("compare");
              props.onSelectMediaFilter("all");
            }}
            aria-pressed={props.view === "compare" && props.mediaFilter === "all"}
          >
            <span>All</span>
            <span class="font-mono text-[10px] opacity-75 tabular-nums">
              {props.mediaCounts.all}
            </span>
          </Button>

          <Button
            variant="subtle"
            size="xs"
            onClick={() => {
              if (props.view !== "compare") props.onSwitchView("compare");
              props.onSelectMediaFilter("motion");
            }}
            aria-pressed={props.view === "compare" && props.mediaFilter === "motion"}
          >
            <Film class="size-3" />
            <span>Motion</span>
            <span class="font-mono text-[10px] opacity-75 tabular-nums">
              {props.mediaCounts.motion}
            </span>
          </Button>

          <Button
            variant="subtle"
            size="xs"
            onClick={() => {
              if (props.view !== "compare") props.onSwitchView("compare");
              props.onSelectMediaFilter("stills");
            }}
            aria-pressed={props.view === "compare" && props.mediaFilter === "stills"}
          >
            <ImageIcon class="size-3" />
            <span>Stills</span>
            <span class="font-mono text-[10px] opacity-75 tabular-nums">
              {props.mediaCounts.stills}
            </span>
          </Button>

          <Show when={props.hasMatrix}>
            <Button
              variant="subtle"
              size="xs"
              onClick={() => props.onSwitchView("matrix")}
              aria-pressed={props.view === "matrix"}
            >
              <Grid3x3 class="size-3" />
              <span>Matrix</span>
            </Button>
          </Show>

          <Show when={props.hasSpells}>
            <Button
              variant="subtle"
              size="xs"
              onClick={() => props.onSwitchView("spells")}
              aria-pressed={props.view === "spells"}
            >
              <Sparkles class="size-3" />
              <span>Spells</span>
            </Button>
          </Show>
        </div>

        {/* 4-Way Grouping Mode Switcher (Compare view) */}
        <Show when={props.view === "compare"}>
          <SegmentedControl
            options={GROUP_OPTIONS}
            value={props.groupMode}
            onChange={props.onGroupModeChange}
            ariaLabel="Group Explorer by"
            size="xs"
            tone="surface"
            fullWidth
          />
        </Show>

        {/* Active Domain / PR Filter Pill Banner */}
        <Show
          when={
            props.view === "compare" &&
            (props.activeCat !== "All" || Boolean(props.activePrFilter))
          }
        >
          <div class="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] text-accent">
            <span class="truncate font-medium">
              {props.activePrFilter
                ? `Filtered: PR #${props.activePrFilter}`
                : `Domain: ${props.activeCat}`}
            </span>
            <button
              type="button"
              onClick={props.onClearFilters}
              class="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors hover:bg-accent/20"
              aria-label="Reset Explorer filters"
            >
              Reset
            </button>
          </div>
        </Show>
      </div>

      {/* Scrollable Explorer Tree */}
      <div class="toc-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <Switch>
          {/* COMPARE TREE (By Domain / By PR / By Release / Assets) */}
          <Match when={props.view === "compare"}>
            <Show
              when={props.groups.length > 0}
              fallback={
                <div class="px-2 py-8 text-center text-xs text-mute">
                  <p>No items match the current filter.</p>
                  <Show when={hasActiveFilter()}>
                    <Button variant="secondary" size="sm" class="mt-2.5" onClick={props.onClearFilters}>
                      Reset filters
                    </Button>
                  </Show>
                </div>
              }
            >
              <div class="flex flex-col gap-1.5">
                <For each={props.groups}>
                  {(group) => {
                    const open = () => isGroupOpen(group);
                    return (
                      <Collapsible
                        open={open()}
                        onOpenChange={(nextOpen) => toggleGroup(group.id, !nextOpen)}
                      >
                        <div class="flex items-center gap-0.5 rounded-md px-1 py-0.5 transition-colors hover:bg-surface/75">
                          <Collapsible.Trigger class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 text-left text-[11px] font-semibold tracking-tight text-mute transition-colors hover:text-ink">
                            <ChevronRight
                              class="size-3 shrink-0 text-mute/75 transition-transform duration-150"
                              classList={{ "rotate-90": open() }}
                            />
                            <GroupIcon group={group} />
                            <span class="min-w-0 flex-1 truncate">{group.label}</span>
                            <span class="shrink-0 rounded bg-track/90 px-1.5 py-0.25 font-mono text-[10px] font-medium text-mute tabular-nums">
                              {group.kind === "assets" ? group.itemCount : group.tracks.length}
                            </span>
                          </Collapsible.Trigger>

                          {/* Clickable PR deep-link filter + GitHub PR link in By PR mode */}
                          <Show when={group.kind === "pr" && group.prNum}>
                            {(prNum) => (
                              <div class="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    props.onSelectPrFilter(
                                      props.activePrFilter === prNum() ? null : prNum(),
                                    );
                                  }}
                                  title={`Deep-link filter to PR #${prNum()}`}
                                  aria-label={`Filter to PR #${prNum()}`}
                                  class="cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors"
                                  classList={{
                                    "bg-accent/20 text-accent font-semibold":
                                      props.activePrFilter === prNum(),
                                    "text-mute hover:bg-track hover:text-ink":
                                      props.activePrFilter !== prNum(),
                                  }}
                                >
                                  Pin
                                </button>
                                <Show when={group.prUrl}>
                                  {(url) => (
                                    <a
                                      href={url()}
                                      target="_blank"
                                      rel="noreferrer"
                                      title={`Open ${group.label} on GitHub`}
                                      aria-label={`Open ${group.label} on GitHub`}
                                      class="rounded p-1 text-mute transition-colors hover:bg-track hover:text-accent"
                                    >
                                      <ExternalLink class="size-3" />
                                    </a>
                                  )}
                                </Show>
                              </div>
                            )}
                          </Show>
                        </div>

                        <Collapsible.Content class="mt-0.5 pl-2.5">
                          <Show
                            when={group.kind !== "assets"}
                            fallback={
                              <ul class="flex flex-col gap-0.5 border-l border-line-subtle pl-2">
                                <For each={group.tracks[0]?.assets ?? []}>
                                  {(asset) => {
                                    const isActive = () =>
                                      props.activeTrackId === group.trackId &&
                                      props.activeAssetKey === asset.key;
                                    return (
                                      <li>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (group.trackId) {
                                              props.onSelectTrack(group.trackId, asset.key);
                                            }
                                            props.onCloseDrawer?.();
                                          }}
                                          class="touch-target relative flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border px-2 py-1 text-left text-xs transition-colors"
                                          classList={{
                                            "border-accent/35 bg-accent/14 font-medium text-accent shadow-[var(--inset-highlight)]":
                                              isActive(),
                                            "border-transparent text-ink/85 hover:bg-surface/80 hover:text-ink":
                                              !isActive(),
                                          }}
                                        >
                                          <Show
                                            when={asset.isMotion}
                                            fallback={
                                              <ImageIcon class="size-3 shrink-0 text-mute" />
                                            }
                                          >
                                            <Film class="size-3 shrink-0 text-accent" />
                                          </Show>
                                          <span class="min-w-0 flex-1 truncate">{asset.title}</span>
                                        </button>
                                      </li>
                                    );
                                  }}
                                </For>
                              </ul>
                            }
                          >
                            <ul class="flex flex-col gap-0.5 border-l border-line-subtle pl-2">
                              <For each={group.tracks}>
                                {(row) => {
                                  const isActive = () => props.activeTrackId === row.track.id;
                                  return (
                                    <li>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          props.onSelectTrack(row.track.id);
                                          props.onCloseDrawer?.();
                                        }}
                                        class="touch-target relative flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs transition-colors"
                                        classList={{
                                          "border-accent/35 bg-accent/14 font-medium text-accent shadow-[var(--inset-highlight)]":
                                            isActive(),
                                          "border-transparent text-ink/85 hover:bg-surface/80 hover:text-ink":
                                            !isActive(),
                                        }}
                                      >
                                        <span class="min-w-0 flex-1 truncate">
                                          <Show when={group.kind !== "pr" && row.track.pr}>
                                            <span class="mr-1.5 font-mono text-[10px] font-semibold text-accent/90 tabular-nums">
                                              {row.track.pr}
                                            </span>
                                          </Show>
                                          {cleanDisplayTitle(row.track.title)}
                                        </span>
                                        <span class="flex shrink-0 items-center gap-1">
                                          <Show when={row.motionCount > 0}>
                                            <span
                                              title={`${row.motionCount} live motion clip${row.motionCount === 1 ? "" : "s"}`}
                                              class="text-accent"
                                            >
                                              <Film class="size-3" />
                                            </span>
                                          </Show>
                                          <span class="rounded bg-track/90 px-1.25 py-0.25 font-mono text-[10px] text-mute tabular-nums">
                                            {row.assetCount}
                                          </span>
                                        </span>
                                      </button>
                                    </li>
                                  );
                                }}
                              </For>
                            </ul>
                          </Show>
                        </Collapsible.Content>
                      </Collapsible>
                    );
                  }}
                </For>
              </div>
            </Show>
          </Match>

          {/* MATRIX DATASETS & SCENES TREE */}
          <Match when={props.view === "matrix"}>
            <div class="flex flex-col gap-1.5">
              <For each={filteredDatasets()}>
                {(ds) => {
                  const isActiveDs = () => props.activeDatasetId === ds.id;
                  return (
                    <Collapsible defaultOpen={true}>
                      <div class="flex items-center rounded-md px-1 py-0.5 hover:bg-surface/75">
                        <Collapsible.Trigger class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 text-left text-[11px] font-semibold tracking-tight text-mute hover:text-ink">
                          <Grid3x3 class="size-3.5 shrink-0 text-accent" />
                          <span class="min-w-0 flex-1 truncate">{ds.title}</span>
                          <span class="shrink-0 rounded bg-track/90 px-1.5 py-0.25 font-mono text-[10px] tabular-nums">
                            {ds.scenes.length}
                          </span>
                        </Collapsible.Trigger>
                      </div>
                      <Collapsible.Content class="mt-0.5 pl-2.5">
                        <ul class="flex flex-col gap-0.5 border-l border-line-subtle pl-2">
                          <For each={ds.scenes}>
                            {(scene) => {
                              const selected = () =>
                                isActiveDs() && props.activeMatrixSceneId === scene.id;
                              return (
                                <li>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      props.onSelectMatrix(ds.id, scene.id);
                                      props.onCloseDrawer?.();
                                    }}
                                    class="touch-target flex w-full cursor-pointer flex-col rounded-md border px-2 py-1.5 text-left text-xs transition-colors"
                                    classList={{
                                      "border-accent/35 bg-accent/14 font-medium text-accent":
                                        selected(),
                                      "border-transparent text-ink/85 hover:bg-surface/80 hover:text-ink":
                                        !selected(),
                                    }}
                                  >
                                    <span class="truncate">{scene.label}</span>
                                    <Show when={scene.subtitle}>
                                      {(sub) => (
                                        <span class="truncate text-[10px] text-mute">{sub()}</span>
                                      )}
                                    </Show>
                                  </button>
                                </li>
                              );
                            }}
                          </For>
                        </ul>
                      </Collapsible.Content>
                    </Collapsible>
                  );
                }}
              </For>
            </div>
          </Match>

          {/* SPELLS TREE */}
          <Match when={props.view === "spells" && props.spellsManifest}>
            <div class="flex flex-col gap-2">
              <div
                class="flex flex-wrap gap-1 px-1"
                role="group"
                aria-label="Filter spells by element"
              >
                <For each={SPELL_ELEMENTS}>
                  {(el) => (
                    <Button
                      variant="subtle"
                      size="xs"
                      class="h-6 px-1.5 text-[10px]"
                      onClick={() => props.onSpellElementChange(el)}
                      aria-pressed={props.spellElement === el}
                    >
                      {el}
                    </Button>
                  )}
                </For>
              </div>
              <div class="px-1">
                <select
                  value={props.spellStatus}
                  onChange={(e) => props.onSpellStatusChange(e.currentTarget.value)}
                  aria-label="Filter spells by review status"
                  class="h-8 w-full rounded-lg border border-line bg-bg px-2 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  <For each={SPELL_STATUSES}>
                    {(st) => <option value={st}>{st === "All" ? "All Statuses" : st}</option>}
                  </For>
                </select>
              </div>
              <div class="px-1 font-mono text-[10px] font-medium text-mute tabular-nums">
                Showing {filteredSpells().length} of {props.spellsManifest?.spells.length ?? 0}{" "}
                spells
              </div>
              <ul class="flex flex-col gap-0.5">
                <For each={filteredSpells()}>
                  {(sp) => {
                    const selected = () => props.activeSpellId === sp.id;
                    return (
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            props.onSelectSpell(sp.id);
                            props.onCloseDrawer?.();
                          }}
                          class="touch-target flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs transition-colors"
                          classList={{
                            "border-accent/35 bg-accent/14 font-medium text-accent": selected(),
                            "border-transparent text-ink/85 hover:bg-surface/80 hover:text-ink":
                              !selected(),
                          }}
                        >
                          <span class="min-w-0 flex-1 truncate">
                            <Show when={sp.abilityId !== null}>
                              <span class="mr-1.5 font-mono text-[10px] text-accent/90 tabular-nums">
                                {String(sp.abilityId).padStart(3, "0")}
                              </span>
                            </Show>
                            {sp.name}
                          </span>
                          <span
                            class="size-2 shrink-0 rounded-full"
                            classList={{
                              "bg-emerald-400": sp.status === "Verified" || sp.status === "Fixed",
                              "bg-amber-400": sp.status === "Anomaly / Needs Review",
                            }}
                            title={sp.status}
                          />
                        </button>
                      </li>
                    );
                  }}
                </For>
              </ul>
            </div>
          </Match>
        </Switch>
      </div>

      {/* Bottom Explorer Status: Archived Toggle + Studio Inputs Indicator */}
      <div class="shrink-0 space-y-1.5 border-t border-line-subtle bg-bg/35 px-3 py-2.5">
        <Show when={props.view === "compare" && props.archivedCount > 0}>
          <Button
            variant="subtle"
            size="sm"
            fullWidth
            class="justify-between text-[11px]"
            onClick={props.onToggleArchived}
            aria-pressed={props.showArchived}
          >
            <span class="inline-flex items-center gap-1.5">
              <Archive class="size-3.5" />
              <span>Archived tracks</span>
            </span>
            <span class="font-mono text-[10px] tabular-nums">{props.archivedCount}</span>
          </Button>
        </Show>

        <Show when={props.onOpenInputs}>
          {(openInputs) => (
            <button
              type="button"
              onClick={() => openInputs()()}
              class="studio-btn flex w-full cursor-pointer flex-col items-stretch gap-1 rounded-lg border px-2.5 py-2 text-left text-[11px] shadow-[var(--inset-highlight)] transition-[background-color,border-color,transform] duration-120 active:scale-[0.985]"
              classList={{
                "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/65":
                  Boolean(props.liveEngineReady),
                "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-elevated":
                  !props.liveEngineReady,
              }}
            >
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 font-medium text-ink">
                  <HardDrive class="size-3.5 text-accent" />
                  <span>Studio Inputs</span>
                </span>
                <Badge
                  variant={props.liveEngineReady ? "success" : "subtle"}
                  size="xs"
                  pill
                >
                  {props.liveEngineReady
                    ? "Live Ready"
                    : (props.inputsActiveCount ?? 0) > 0
                      ? `${props.inputsActiveCount} attached`
                      : "Attach"}
                </Badge>
              </div>
              <Show when={(props.inputsActiveCount ?? 0) > 0 && props.streamTelemetryText}>
                {(tel) => (
                  <span class="truncate font-mono text-[10px] text-mute tabular-nums">{tel()}</span>
                )}
              </Show>
            </button>
          )}
        </Show>
      </div>
    </Panel>
  );
}
