<script lang="ts">
  import ArchiveIcon from "@lucide/svelte/icons/archive";
  import BugIcon from "@lucide/svelte/icons/bug";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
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
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import {
    getProjectLabel,
    type MatrixDataset,
    type PreviewCategory,
    type ProjectId,
    type SpellItem,
    type SpellsManifest,
  } from "$lib/model.ts";
  import { buildCanonicalShareUrl, type AppView, type UrlState } from "$lib/urlState.ts";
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
    spellCount?: number;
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
    spellCount = 0,
    activeSpellId,
    onSelectSpell,
    searchInputRef = $bindable(null),
  }: Props = $props();

  let closedGroups = $state<Record<string, boolean>>({});
  function isGroupOpen(id: string): boolean {
    return !closedGroups[id];
  }
  function toggleGroup(id: string) {
    closedGroups = { ...closedGroups, [id]: !closedGroups[id] };
  }

  let SpellsListComp = $state<typeof import("./SpellsExplorerList.svelte").default | null>(null);
  $effect(() => {
    if (view !== "spells" || SpellsListComp) return;
    void import("./SpellsExplorerList.svelte").then((mod) => {
      SpellsListComp = mod.default;
    });
  });

  const activeSpellCount = $derived(spellsManifest?.spells.length ?? spellCount);

  const hasActiveFilters = $derived(
    searchQuery.trim().length > 0 ||
      activeCat !== "All" ||
      activePrFilter !== null ||
      mediaFilter !== "all",
  );

  function buildTrackHref(
    trackId: string,
    trackProject: ProjectId,
    asset?: { shortItem?: { id: string }; entry?: { id: string } },
  ): string {
    const base =
      typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "./";
    if (!urlState) {
      const qs = new URLSearchParams({ track: trackId });
      if (asset?.shortItem) qs.set("short", asset.shortItem.id);
      else if (asset?.entry) qs.set("item", `${trackId}/${asset.entry.id}`);
      return `?${qs.toString()}`;
    }
    return buildCanonicalShareUrl(base, {
      ...urlState,
      view: "compare",
      project: trackProject,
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
  <div class="@container space-y-2 border-b p-2.5">
    <div class="relative flex items-center">
      <select
        data-project-selector
        aria-label="Select project workspace"
        value={project}
        onchange={(e) => onSelectProject((e.currentTarget as HTMLSelectElement).value as ProjectId)}
        class="h-8 w-full cursor-pointer appearance-none rounded-md border border-input bg-background pr-7 pl-2.5 text-xs font-semibold text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
      >
        {#each availableProjects as proj (proj)}
          <option value={proj}>{getProjectLabel(proj)}</option>
        {/each}
      </select>
      <ChevronDownIcon class="pointer-events-none absolute right-2 size-3.5 text-muted-foreground" />
    </div>

    <div class="relative flex items-center">
      <SearchIcon class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
      <input
        bind:this={searchInputRef}
        type="search"
        value={searchQuery}
        oninput={(e) => onSearchChange((e.currentTarget as HTMLInputElement).value)}
        placeholder={view === "spells"
          ? activeSpellCount > 0
            ? `Filter ${activeSpellCount} spells...`
            : "Filter spells..."
          : "Filter tracks, #PR..."}
        class="h-8 w-full rounded-md border border-input bg-background pr-9 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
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
          if (v === "domain" || v === "pr" || v === "release" || v === "assets" || v === "timeline") {
            onGroupModeChange(v);
          }
        }}
        variant="outline"
        size="sm"
        class="grid w-full grid-cols-[1.4fr_1fr_1fr_1fr_1.6fr] @max-[250px]:grid-cols-4 bg-muted/40 p-0.5"
      >
        <ToggleGroup.Item value="domain" class="h-6 px-1 text-[11px]">Domain</ToggleGroup.Item>
        <ToggleGroup.Item value="pr" class="h-6 px-1 text-[11px]">PR</ToggleGroup.Item>
        <ToggleGroup.Item value="release" class="h-6 px-1 text-[11px]">Rel</ToggleGroup.Item>
        <ToggleGroup.Item value="assets" class="h-6 px-1 text-[11px]">Tree</ToggleGroup.Item>
        <ToggleGroup.Item value="timeline" class="@max-[250px]:col-span-4 h-6 px-1 text-[11px]">Timeline</ToggleGroup.Item>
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
            <div>
              <button
                type="button"
                aria-expanded={isGroupOpen(group.id)}
                onclick={() => toggleGroup(group.id)}
                class="flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-medium text-foreground/90 transition-colors hover:bg-accent"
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
                    <TagIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Lighting & Shadows"}
                    <SunIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Water & Atmosphere"}
                    <DropletsIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Bug Fixes"}
                    <BugIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Spells & VFX"}
                    <SparklesIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Boss & Widescreen"}
                    <MonitorIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "Transitions, Motion & Audio"}
                    <FilmIcon class="size-3.5 shrink-0 text-primary" />
                  {:else if group.category === "Dev Room & Tools"}
                    <WrenchIcon class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else if group.category === "UI, Fonts & Native Layouts"}
                    <LayoutPanelTopIcon class="size-3.5 shrink-0 text-muted-foreground" />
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
              </button>

              {#if isGroupOpen(group.id)}
                <div class="mt-0.5 space-y-0.5 pl-4">
                  {#if group.kind === "assets"}
                    {#each group.tracks as row (row.track.id)}
                      {#each row.assets as asset (asset.key)}
                        <a
                          href={buildTrackHref(row.track.id, row.track.project, asset)}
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
                        href={buildTrackHref(row.track.id, row.track.project)}
                        aria-current={activeTrackId === row.track.id ? "page" : undefined}
                        onclick={(e) => handleSpaLinkClick(e, () => onSelectTrack(row.track.id))}
                        class={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs no-underline transition-colors ${
                          activeTrackId === row.track.id
                            ? "bg-primary/15 font-medium text-primary"
                            : "text-foreground/85 hover:bg-accent hover:text-foreground"
                        }`}
                      >
                        <span class="min-w-0 flex-1 truncate">
                          {#if group.kind === "timeline"}
                            {const date = $derived(Date.parse(row.track.updatedAt ?? ""))}
                            <span class="block text-[10px] tabular-nums text-muted-foreground">
                              {#if Number.isFinite(date)}
                                <time datetime={row.track.updatedAt} title={row.track.updatedAt}>{new Date(date).toISOString().slice(0, 10)}</time>
                              {:else}
                                Undated
                              {/if}
                              · {getProjectLabel(row.track.project)}
                            </span>
                          {/if}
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
                </div>
              {/if}
            </div>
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
  {:else if view === "spells"}
    {#if SpellsListComp}
      <SpellsListComp
        {spellsManifest}
        {searchQuery}
        {activeSpellId}
        {onSelectSpell}
      />
    {:else}
      <div class="p-4 text-center text-xs text-muted-foreground">Loading spell catalog...</div>
    {/if}
  {:else}
    <div class="p-4 text-xs text-muted-foreground">
      Studio authoring workspace active. Use the tabs in the main stage to inspect layers, catalog,
      live engine stream, scaling, mods, or local disc files.
    </div>
  {/if}
</aside>
