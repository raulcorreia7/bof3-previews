<script lang="ts">
  import { createVirtualizer } from "@tanstack/svelte-virtual";
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import ArchiveIcon from "@lucide/svelte/icons/archive";
  import BugIcon from "@lucide/svelte/icons/bug";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import DropletsIcon from "@lucide/svelte/icons/droplets";
  import FilmIcon from "@lucide/svelte/icons/film";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import Grid3x3Icon from "@lucide/svelte/icons/grid-3x3";
  import ImageIcon from "@lucide/svelte/icons/image";
  import LayersIcon from "@lucide/svelte/icons/layers";
  import LayoutPanelTopIcon from "@lucide/svelte/icons/layout-panel-top";
  import MonitorIcon from "@lucide/svelte/icons/monitor";
  import SearchIcon from "@lucide/svelte/icons/search";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import SunIcon from "@lucide/svelte/icons/sun";
  import TagIcon from "@lucide/svelte/icons/tag";
  import WrenchIcon from "@lucide/svelte/icons/wrench";
  import XIcon from "@lucide/svelte/icons/x";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Collapsible from "$lib/components/ui/collapsible/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import * as Select from "$lib/components/ui/select/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import {
    filterSpells,
    type MatrixDataset,
    type PreviewCategory,
    PROJECT_LABELS,
    type ProjectId,
    SPELL_ELEMENTS,
    SPELL_STATUSES,
    type SpellElement,
    type SpellItem,
    type SpellsManifest,
    type SpellStatus,
  } from "$lib/model.ts";
  import { buildShareUrl, type AppView, type UrlState } from "$lib/urlState.ts";
  import {
    cleanDisplayTitle,
    type ExplorerGroup,
    type GroupMode,
    type MediaFilter,
  } from "$lib/workbench.ts";

  interface Props {
    availableProjects: ProjectId[];
    project: ProjectId;
    onSelectProject: (p: ProjectId) => void;
    view: AppView;
    searchQuery: string;
    onSearchChange: (q: string) => void;
    onOpenPalette: () => void;
    mediaFilter: MediaFilter;
    mediaCounts: Record<MediaFilter, number>;
    onSelectMediaFilter: (filter: MediaFilter) => void;
    groupMode: GroupMode;
    onGroupModeChange: (mode: GroupMode) => void;
    activeCat: PreviewCategory;
    activePrFilter: string | null;
    onClearFilters: () => void;
    onSelectPrFilter: (prNum: string | null) => void;
    groups: ExplorerGroup[];
    activeTrackId: string | null;
    activeAssetKey: string | null;
    urlState?: UrlState;
    onSelectTrack: (trackId: string, assetKey?: string) => void;
    archivedCount: number;
    showArchived: boolean;
    onToggleArchived: () => void;
    datasets: MatrixDataset[];
    activeDatasetId: string | null;
    activeMatrixSceneId: string | null;
    onSelectMatrixScene: (dsId: string, sceneId: string) => void;
    spellsManifest: SpellsManifest | null;
    activeSpellId: string | null;
    onSelectSpell: (spell: SpellItem) => void;
    searchInputRef?: HTMLInputElement | null;
  }

  let {
    availableProjects,
    project,
    onSelectProject,
    view,
    searchQuery,
    onSearchChange,
    onOpenPalette,
    mediaFilter,
    mediaCounts,
    onSelectMediaFilter,
    groupMode,
    onGroupModeChange,
    activeCat,
    activePrFilter,
    onClearFilters,
    onSelectPrFilter,
    groups,
    activeTrackId,
    activeAssetKey,
    urlState,
    onSelectTrack,
    archivedCount,
    showArchived,
    onToggleArchived,
    datasets,
    activeDatasetId,
    activeMatrixSceneId,
    onSelectMatrixScene,
    spellsManifest,
    activeSpellId,
    onSelectSpell,
    searchInputRef = $bindable(null),
  }: Props = $props();

  // Collapsible open state per group
  let closedGroups = $state<Record<string, boolean>>({});
  function isGroupOpen(id: string): boolean {
    return !closedGroups[id];
  }
  function setGroupOpen(id: string, open: boolean) {
    closedGroups = { ...closedGroups, [id]: !open };
  }

  // Spells view local filters + virtualizer
  let spellElement = $state<SpellElement>("All");
  let spellStatus = $state<SpellStatus>("All");
  let spellScrollEl = $state<HTMLDivElement | null>(null);

  const filteredSpells = $derived.by(() => {
    if (!spellsManifest) return [];
    return filterSpells(spellsManifest.spells, {
      element: spellElement,
      status: spellStatus,
      q: searchQuery,
    });
  });

  const spellVirtualizer = createVirtualizer<HTMLDivElement, HTMLButtonElement>({
    count: 0,
    getScrollElement: () => spellScrollEl,
    estimateSize: () => 46,
    overscan: 10,
  });

  $effect(() => {
    const count = filteredSpells.length;
    const el = spellScrollEl;
    untrack(() => {
      get(spellVirtualizer).setOptions({
        count,
        getScrollElement: () => el,
        estimateSize: () => 46,
        overscan: 10,
      });
    });
  });

  const hasActiveFilters = $derived(
    searchQuery.trim().length > 0 ||
      activeCat !== "All" ||
      activePrFilter !== null ||
      mediaFilter !== "all",
  );

  function buildTrackHref(trackId: string, asset?: { shortItem?: { id: string }; entry?: { id: string } }): string {
    const base = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "./";
    if (!urlState) {
      const qs = new URLSearchParams({ track: trackId });
      if (asset?.shortItem) qs.set("short", asset.shortItem.id);
      else if (asset?.entry) qs.set("item", `${trackId}/${asset.entry.id}`);
      return `?${qs.toString()}`;
    }
    return buildShareUrl(base, {
      ...urlState,
      view: "compare",
      track: trackId,
      short: asset?.shortItem ? asset.shortItem.id : null,
      item: asset?.entry && !asset?.shortItem ? `${trackId}/${asset.entry.id}` : null,
      t: null,
    });
  }

  function handleSpaLinkClick(e: MouseEvent, fn: () => void) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    fn();
  }
</script>

<aside class="flex h-full min-h-0 flex-col bg-card">
  <!-- Project selector & Search -->
  <div class="space-y-2 border-b p-2.5">
    <Select.Root
      type="single"
      value={project}
      onValueChange={(val) => {
        if (val) onSelectProject(val as ProjectId);
      }}
    >
      <Select.Trigger
        data-project-selector
        class="h-8 w-full justify-between bg-background text-xs font-semibold"
      >
        <span class="truncate">{PROJECT_LABELS[project]}</span>
      </Select.Trigger>
      <Select.Content>
        {#each availableProjects as proj (proj)}
          <Select.Item value={proj} label={PROJECT_LABELS[proj]} class="text-xs">
            {PROJECT_LABELS[proj]}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>

    <div class="relative flex items-center">
      <SearchIcon class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
      <Input
        bind:ref={searchInputRef}
        type="search"
        value={searchQuery}
        oninput={(e) => onSearchChange((e.currentTarget as HTMLInputElement).value)}
        placeholder={view === "spells" ? "Filter 241 spells..." : "Filter tracks, #PR..."}
        class="h-8 bg-background pr-9 pl-8 text-xs"
      />
      {#if searchQuery}
        <button
          type="button"
          onclick={() => onSearchChange("")}
          class="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          aria-label="Clear filter"
        >
          <XIcon class="size-3.5" />
        </button>
      {:else}
        <button
          type="button"
          onclick={onOpenPalette}
          class="absolute right-1.5 hidden items-center sm:inline-flex"
          title="Open Command Palette (Ctrl+K)"
        >
          <Kbd>/</Kbd>
        </button>
      {/if}
    </div>

    {#if view === "compare"}
      <!-- Media filter pills -->
      <div class="grid grid-cols-3 gap-1">
        <Button
          variant={mediaFilter === "all" ? "secondary" : "ghost"}
          size="xs"
          class="justify-between px-2 text-[11px]"
          onclick={() => onSelectMediaFilter("all")}
        >
          <span>All</span>
          <span class="font-mono text-[10px] text-muted-foreground">{mediaCounts.all}</span>
        </Button>
        <Button
          variant={mediaFilter === "motion" ? "secondary" : "ghost"}
          size="xs"
          class="justify-between px-2 text-[11px]"
          onclick={() => onSelectMediaFilter("motion")}
        >
          <span class="inline-flex items-center gap-1"><FilmIcon class="size-3" />Clip</span>
          <span class="font-mono text-[10px] text-muted-foreground">{mediaCounts.motion}</span>
        </Button>
        <Button
          variant={mediaFilter === "stills" ? "secondary" : "ghost"}
          size="xs"
          class="justify-between px-2 text-[11px]"
          onclick={() => onSelectMediaFilter("stills")}
        >
          <span class="inline-flex items-center gap-1"><ImageIcon class="size-3" />Still</span>
          <span class="font-mono text-[10px] text-muted-foreground">{mediaCounts.stills}</span>
        </Button>
      </div>

      <!-- Grouping mode -->
      <ToggleGroup.Root
        type="single"
        value={groupMode}
        onValueChange={(v) => {
          if (v === "domain" || v === "pr" || v === "release" || v === "assets") {
            onGroupModeChange(v);
          }
        }}
        variant="outline"
        size="sm"
        class="grid w-full grid-cols-4 bg-muted/40 p-0.5"
      >
        <ToggleGroup.Item value="domain" class="h-6 px-1 text-[11px]">Domain</ToggleGroup.Item>
        <ToggleGroup.Item value="pr" class="h-6 px-1 text-[11px]">PR</ToggleGroup.Item>
        <ToggleGroup.Item value="release" class="h-6 px-1 text-[11px]">Rel</ToggleGroup.Item>
        <ToggleGroup.Item value="assets" class="h-6 px-1 text-[11px]">Tree</ToggleGroup.Item>
      </ToggleGroup.Root>

      {#if hasActiveFilters}
        <div class="flex flex-wrap items-center justify-between gap-1 pt-0.5">
          <div class="flex flex-wrap items-center gap-1">
            {#if activeCat !== "All"}
              <Badge variant="secondary" class="text-[10px]">{activeCat}</Badge>
            {/if}
            {#if activePrFilter}
              <Badge variant="secondary" class="gap-1 font-mono text-[10px]">
                #{activePrFilter}
                <button
                  type="button"
                  onclick={() => onSelectPrFilter(null)}
                  aria-label="Clear PR filter"
                >
                  <XIcon class="size-2.5" />
                </button>
              </Badge>
            {/if}
          </div>
          <Button variant="link" size="xs" class="h-5 px-1 text-[11px]" onclick={onClearFilters}>
            Reset
          </Button>
        </div>
      {/if}
    {:else if view === "spells"}
      <div class="grid grid-cols-2 gap-1.5">
        <Select.Root
          type="single"
          value={spellElement}
          onValueChange={(v) => {
            if (v) spellElement = v as SpellElement;
          }}
        >
          <Select.Trigger class="h-7 w-full bg-background text-[11px]">
            <span class="truncate">
              {spellElement === "All" ? "Element: All" : spellElement}
            </span>
          </Select.Trigger>
          <Select.Content>
            {#each SPELL_ELEMENTS as el (el)}
              <Select.Item value={el} label={el} class="text-xs">{el}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>

        <Select.Root
          type="single"
          value={spellStatus}
          onValueChange={(v) => {
            if (v) spellStatus = v as SpellStatus;
          }}
        >
          <Select.Trigger class="h-7 w-full bg-background text-[11px]">
            <span class="truncate">
              {spellStatus === "All" ? "Status: All" : spellStatus}
            </span>
          </Select.Trigger>
          <Select.Content>
            {#each SPELL_STATUSES as st (st)}
              <Select.Item value={st} label={st} class="text-xs">{st}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
      </div>
      <div class="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Audited spells</span>
        <span class="font-mono">{filteredSpells.length} / {spellsManifest?.spells.length ?? 0}</span>
      </div>
    {/if}
  </div>

  <!-- Tree / List Content -->
  {#if view === "compare"}
    <div class="studio-scroll flex-1 overflow-y-auto p-1.5">
      {#if groups.length === 0}
        <div class="flex flex-col items-center justify-center gap-2 px-3 py-10 text-center">
          <p class="text-xs text-muted-foreground">No tracks match the current filter.</p>
          <Button variant="outline" size="xs" onclick={onClearFilters}>Clear filters</Button>
        </div>
      {:else}
        <div class="space-y-1">
          {#each groups as group (group.id)}
            <Collapsible.Root
              open={isGroupOpen(group.id)}
              onOpenChange={(open) => setGroupOpen(group.id, open)}
            >
              <Collapsible.Trigger
                class="flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-medium text-foreground/90 transition-colors hover:bg-accent"
              >
                <span class="flex min-w-0 items-center gap-1.5">
                  <ChevronRightIcon
                    class={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                      isGroupOpen(group.id) ? "rotate-90" : ""
                    }`}
                  />
                  {#if group.kind === "pr"}
                    {#if group.pr}
                      <GitPullRequestIcon class="size-3.5 shrink-0 text-primary" />
                    {:else}
                      <TagIcon class="size-3.5 shrink-0 text-muted-foreground" />
                    {/if}
                  {:else if group.kind === "release"}
                    <TagIcon class="size-3.5 shrink-0 text-amber-400" />
                  {:else if group.category === "Lighting & Shadows"}
                    <SunIcon class="size-3.5 shrink-0 text-amber-400" />
                  {:else if group.category === "Water & Atmosphere"}
                    <DropletsIcon class="size-3.5 shrink-0 text-sky-400" />
                  {:else if group.category === "Bug Fixes"}
                    <BugIcon class="size-3.5 shrink-0 text-rose-400" />
                  {:else if group.category === "Spells & VFX"}
                    <SparklesIcon class="size-3.5 shrink-0 text-amber-400" />
                  {:else if group.category === "Boss & Widescreen"}
                    <MonitorIcon class="size-3.5 shrink-0 text-indigo-400" />
                  {:else if group.category === "Transitions, Motion & Audio"}
                    <FilmIcon class="size-3.5 shrink-0 text-primary" />
                  {:else if group.category === "Dev Room & Tools"}
                    <WrenchIcon class="size-3.5 shrink-0 text-cyan-400" />
                  {:else if group.category === "UI, Fonts & Native Layouts"}
                    <LayoutPanelTopIcon class="size-3.5 shrink-0 text-emerald-400" />
                  {:else if group.category === "Modern Assets"}
                    <LayersIcon class="size-3.5 shrink-0 text-primary" />
                  {:else}
                    <FolderOpenIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {/if}
                  <span class="truncate">{group.label}</span>
                </span>
                <span class="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {group.kind === "assets"
                    ? group.tracks.reduce((sum, r) => sum + r.assets.length, 0)
                    : group.tracks.length}
                </span>
              </Collapsible.Trigger>

              <Collapsible.Content class="mt-0.5 space-y-0.5 pl-4">
                {#if group.kind === "assets"}
                  {#each group.tracks as row (row.track.id)}
                    {#each row.assets as asset (asset.key)}
                      <a
                        href={buildTrackHref(row.track.id, asset)}
                        onclick={(e) => handleSpaLinkClick(e, () => onSelectTrack(row.track.id, asset.key))}
                        class={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1 text-left text-xs no-underline transition-colors ${
                          activeTrackId === row.track.id && activeAssetKey === asset.key
                            ? "bg-primary/15 font-medium text-primary"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground"
                        }`}
                      >
                        <span class="flex min-w-0 items-center gap-1.5">
                          {#if asset.isMotion}
                            <FilmIcon class="size-3 shrink-0" />
                          {:else}
                            <ImageIcon class="size-3 shrink-0" />
                          {/if}
                          <span class="truncate">{asset.title}</span>
                        </span>
                      </a>
                    {/each}
                  {/each}
                {:else}
                  {#each group.tracks as row (row.track.id)}
                    <a
                      href={buildTrackHref(row.track.id)}
                      onclick={(e) => handleSpaLinkClick(e, () => onSelectTrack(row.track.id))}
                      class={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs no-underline transition-colors ${
                        activeTrackId === row.track.id
                          ? "bg-primary/15 font-medium text-primary"
                          : "text-foreground/85 hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      <span class="min-w-0 flex-1 truncate">
                        {cleanDisplayTitle(row.track.title)}
                      </span>
                      <span class="flex shrink-0 items-center gap-1 font-mono text-[10px] text-muted-foreground">
                        {#if row.motionCount > 0}
                          <FilmIcon class="size-3 text-primary/80" />
                        {/if}
                        <span>{row.assets.length}</span>
                      </span>
                    </a>
                  {/each}
                {/if}
              </Collapsible.Content>
            </Collapsible.Root>
          {/each}
        </div>
      {/if}

      {#if archivedCount > 0}
        <div class="mt-3 border-t pt-2">
          <Button
            variant="ghost"
            size="xs"
            class="w-full justify-between text-[11px] text-muted-foreground"
            onclick={onToggleArchived}
          >
            <span class="inline-flex items-center gap-1.5">
              <ArchiveIcon class="size-3.5" />
              <span>{showArchived ? "Hide archived" : "Show archived"}</span>
            </span>
            <span class="font-mono text-[10px]">{archivedCount}</span>
          </Button>
        </div>
      {/if}
    </div>
  {:else if view === "matrix"}
    <div class="studio-scroll flex-1 overflow-y-auto p-1.5">
      <div class="space-y-2">
        {#each datasets as ds (ds.id)}
          <div class="space-y-0.5">
            <div class="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-foreground/90">
              <span class="flex min-w-0 items-center gap-1.5">
                <Grid3x3Icon class="size-3.5 shrink-0 text-primary" />
                <span class="truncate">{ds.title}</span>
              </span>
              <span class="font-mono text-[10px] text-muted-foreground">{ds.scenes.length}</span>
            </div>
            <div class="space-y-0.5 pl-3">
              {#each ds.scenes as sc (sc.id)}
                <button
                  type="button"
                  onclick={() => onSelectMatrixScene(ds.id, sc.id)}
                  class={`flex w-full flex-col rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    activeDatasetId === ds.id && activeMatrixSceneId === sc.id
                      ? "bg-primary/15 font-medium text-primary"
                      : "text-foreground/85 hover:bg-accent"
                  }`}
                >
                  <span class="truncate">{sc.label}</span>
                  {#if sc.subtitle}
                    <span class="truncate text-[10px] text-muted-foreground">{sc.subtitle}</span>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <!-- Virtualized 241-spell Explorer list -->
    <div bind:this={spellScrollEl} class="studio-scroll flex-1 overflow-y-auto p-1.5">
      {#if !spellsManifest}
        <div class="p-4 text-center text-xs text-muted-foreground">Loading spell catalog...</div>
      {:else if filteredSpells.length === 0}
        <div class="p-4 text-center text-xs text-muted-foreground">No matching spells.</div>
      {:else}
        <div
          class="relative w-full"
          style={`height: ${$spellVirtualizer.getTotalSize()}px;`}
        >
          {#each $spellVirtualizer.getVirtualItems() as vRow (vRow.key)}
            {#if filteredSpells[vRow.index]}
              <button
                type="button"
                onclick={() => onSelectSpell(filteredSpells[vRow.index]!)}
                style={`position: absolute; top: 0; left: 0; width: 100%; height: ${vRow.size}px; transform: translateY(${vRow.start}px);`}
                class={`flex items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors ${
                  activeSpellId === filteredSpells[vRow.index]!.id
                    ? "bg-primary/15 font-medium text-primary"
                    : "text-foreground/85 hover:bg-accent"
                }`}
              >
                <div class="min-w-0 flex-1">
                  <div class="truncate">
                    {#if filteredSpells[vRow.index]!.abilityId !== null}
                      <span class="mr-1 font-mono text-[10px] text-muted-foreground">
                        {String(filteredSpells[vRow.index]!.abilityId).padStart(3, "0")}
                      </span>
                    {/if}
                    <span>{filteredSpells[vRow.index]!.name}</span>
                  </div>
                  <div class="truncate text-[10px] text-muted-foreground">
                    {filteredSpells[vRow.index]!.element} / {filteredSpells[vRow.index]!.family}
                  </div>
                </div>
                <Badge
                  variant={filteredSpells[vRow.index]!.status === "Fixed" ? "default" : "secondary"}
                  class="shrink-0 text-[10px]"
                >
                  {filteredSpells[vRow.index]!.status === "Fixed" ? "Fixed" : "OK"}
                </Badge>
              </button>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</aside>
