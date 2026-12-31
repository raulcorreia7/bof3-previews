<script lang="ts">
  import { ModeWatcher } from "mode-watcher";
  import { untrack } from "svelte";
  import * as Resizable from "$lib/components/ui/resizable/index.js";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { toast } from "svelte-sonner";
  import { Toaster } from "$lib/components/ui/sonner/index.js";
  import * as Tooltip from "$lib/components/ui/tooltip/index.js";
  import {
    loadMatrixDatasets,
    loadSpellsManifest,
    type CompareGalleryData,
  } from "$lib/loader.ts";
  import {
    filterTracks,
    type MatrixDataset,
    type PreviewCategory,
    type ProjectId,
    PROJECTS,
    type ShortItem,
    type SpellItem,
    type SpellsManifest,
  } from "$lib/model.ts";
  import { buildMatrixRepro, buildSpellRepro, buildTrackRepro } from "$lib/repro.ts";
  import type { SharePayload } from "$lib/share.ts";
  import {
    autoWireStudioServer,
    buildStageSceneFromMatrix,
    buildStageSceneFromSpell,
    buildStageSceneFromTrack,
    countActiveInputs,
    discoverStudioServer,
    EMPTY_TELEMETRY,
    hasLiveEngineReady,
    loadPersistedInputs,
    savePersistedInputs,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studioInputs.ts";
  import {
    type AppView,
    createTrackSearcher,
    parseItemRef,
    readWindowUrlState,
    subscribeUrlState,
    type UrlState,
    writeWindowUrlState,
  } from "$lib/urlState.ts";
  import {
    buildCommandPaletteItems,
    cleanDisplayTitle,
    type CommandPaletteItem,
    countTracksByMedia,
    filterTracksByMedia,
    getTrackAssets,
    groupTracksForExplorer,
    matchesPrFilter,
    type MediaFilter,
  } from "$lib/workbench.ts";
  import CommandMenu from "./CommandMenu.svelte";
  import CompareWorkspace from "./CompareWorkspace.svelte";
  import ExplorerSidebar from "./ExplorerSidebar.svelte";
  import InspectorPanel from "./InspectorPanel.svelte";
  import LiveEngineViewport from "./LiveEngineViewport.svelte";
  import MatrixWorkspace from "./MatrixWorkspace.svelte";
  import type { CompareStageView, StageMediaInfo } from "./MediaCompareStage.svelte";
  import SpellsWorkspace from "./SpellsWorkspace.svelte";
  import StudioHeader from "./StudioHeader.svelte";
  import StudioInputsSheet from "./StudioInputsSheet.svelte";

  interface Props {
    initialData: CompareGalleryData;
  }

  let { initialData }: Props = $props();

  let urlState = $state<UrlState>(readWindowUrlState());
  let datasets = $state<MatrixDataset[]>([]);
  let spellsManifest = $state<SpellsManifest | null>(null);
  let matrixLoaded = $state(false);
  let spellsLoaded = $state(false);

  let leftOpen = $state(true);
  let rightOpen = $state(true);
  let focusMode = $state(untrack(() => urlState.focus));
  let mobileLeftOpen = $state(false);
  let mobileRightOpen = $state(false);
  let paletteOpen = $state(false);
  let inputsOpen = $state(false);
  let liveMode = $state(false);
  let lightboxOpen = $state(false);
  let contactGrid = $state(false);
  let showArchived = $state(false);
  let mediaFilter = $state<MediaFilter>("all");
  let stageView = $state<CompareStageView>("wipe");
  let mediaInfo = $state<StageMediaInfo | null>(null);
  let activeAssetKey = $state<string | null>(null);

  let inputs = $state<StudioInputsState>(loadPersistedInputs());
  let telemetry = $state<StreamTelemetry>({ ...EMPTY_TELEMETRY });
  let searchInputRef = $state<HTMLInputElement | null>(null);
  let StudioWorkspaceComp = $state<typeof import("./authoring/StudioAuthoringWorkspace.svelte").default | null>(null);

  $effect(() => {
    if (urlState.view !== "studio" || StudioWorkspaceComp) return;
    void import("./authoring/StudioAuthoringWorkspace.svelte").then((mod) => {
      StudioWorkspaceComp = mod.default;
    });
  });

  // Sync URL state on browser popstate / hashchange
  $effect(() => {
    return subscribeUrlState((next) => {
      urlState = next;
    });
  });

  function updateUrl(
    updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
    push = false,
  ) {
    const next =
      typeof updater === "function" ? updater(urlState) : { ...urlState, ...updater };
    urlState = next;
    writeWindowUrlState(next, push);
  }

  // Persist Studio Inputs metadata
  $effect(() => {
    savePersistedInputs(inputs);
  });

  // Silent same-origin /api/v1/* auto-discovery on non-github.io hosts
  $effect(() => {
    const host = window.location.hostname;
    if (host.endsWith(".github.io")) return;
    let cancelled = false;
    void discoverStudioServer("", { autoDetected: true }).then((server) => {
      if (cancelled || server.kind !== "connected") return;
      inputs = autoWireStudioServer(inputs, server);
    });
    return () => {
      cancelled = true;
    };
  });

  async function ensureMatrixLoaded() {
    if (matrixLoaded) return;
    try {
      datasets = await loadMatrixDatasets();
      matrixLoaded = true;
    } catch {
      /* keep empty fallback */
    }
  }

  async function ensureSpellsLoaded() {
    if (spellsLoaded) return;
    try {
      spellsManifest = await loadSpellsManifest();
      spellsLoaded = true;
    } catch {
      /* keep null fallback */
    }
  }

  // Lazy load matrix / spells when entering those views or opening Command Palette
  $effect(() => {
    if (urlState.view === "matrix" || paletteOpen) void ensureMatrixLoaded();
    if (urlState.view === "spells" || paletteOpen) void ensureSpellsLoaded();
  });

  // Available projects derived from tracks
  const availableProjects = $derived.by<ProjectId[]>(() => {
    const present = new Set<ProjectId>(initialData.tracks.map((t) => t.project));
    return PROJECTS.filter((p) => present.has(p));
  });

  // Project-isolated tracks & shorts
  const projectTracksAll = $derived(
    initialData.tracks.filter((t) => t.project === urlState.project),
  );
  const archivedCount = $derived(projectTracksAll.filter((t) => t.archived).length);
  const projectTracks = $derived(
    showArchived ? projectTracksAll : projectTracksAll.filter((t) => !t.archived),
  );
  const projectShorts = $derived(
    initialData.shorts.filter((s) => s.project === urlState.project),
  );

  // Memoized Fuse.js track searcher
  const trackSearcher = $derived(createTrackSearcher(projectTracks));

  const mediaCounts = $derived(countTracksByMedia(projectTracks, projectShorts));

  const filteredTracks = $derived.by(() => {
    let list = projectTracks;
    if (urlState.cat !== "All") list = filterTracks(list, urlState.cat);
    if (urlState.pr) list = list.filter((t) => matchesPrFilter(t.pr, urlState.pr));
    if (mediaFilter !== "all") list = filterTracksByMedia(list, projectShorts, mediaFilter);
    if (urlState.q.trim()) {
      const searched = trackSearcher(urlState.q);
      const allowed = new Set(list.map((t) => t.id));
      list = searched.filter((t) => allowed.has(t.id));
    }
    return list;
  });

  const explorerGroups = $derived(
    groupTracksForExplorer(filteredTracks, projectShorts, urlState.group),
  );

  // Resolve active track (supports ?track=, ?short=, ?item=)
  const activeTrack = $derived.by(() => {
    if (urlState.track) {
      const byId = projectTracksAll.find((t) => t.id === urlState.track);
      if (byId) return byId;
    }
    if (urlState.short) {
      const sh = projectShorts.find((s) => s.id === urlState.short);
      if (sh?.relatedTrack) {
        const byRel = projectTracksAll.find((t) => t.id === sh.relatedTrack);
        if (byRel) return byRel;
      }
    }
    if (urlState.item) {
      const parsed = parseItemRef(urlState.item);
      if (parsed) {
        const byItem = projectTracksAll.find((t) => t.id === parsed.trackId);
        if (byItem) return byItem;
      }
    }
    return explorerGroups[0]?.tracks[0]?.track ?? filteredTracks[0] ?? projectTracks[0] ?? null;
  });

  const activeTrackAssets = $derived(
    activeTrack ? getTrackAssets(activeTrack, projectShorts) : [],
  );

  // Sync activeAssetKey with track & deep-link params
  $effect(() => {
    const assets = activeTrackAssets;
    if (assets.length === 0) {
      activeAssetKey = null;
      return;
    }
    if (urlState.short) {
      const match = assets.find((a) => a.shortItem?.id === urlState.short);
      if (match) {
        activeAssetKey = match.key;
        return;
      }
    }
    if (urlState.item) {
      const ref = parseItemRef(urlState.item);
      if (ref) {
        const match = assets.find((a) => a.entry?.id === ref.entryId);
        if (match) {
          activeAssetKey = match.key;
          return;
        }
      }
    }
    if (!activeAssetKey || !assets.some((a) => a.key === activeAssetKey)) {
      activeAssetKey = assets[0]!.key;
    }
  });

  const activeAsset = $derived(
    activeTrackAssets.find((a) => a.key === activeAssetKey) ?? activeTrackAssets[0] ?? null,
  );

  // Ensure stageView is valid for active asset media type
  $effect(() => {
    if (!activeAsset) return;
    if (activeAsset.isMotion && !activeAsset.isPairedMotion) {
      stageView = "after";
    } else if (
      activeAsset.isPairedMotion &&
      !["wipe", "side", "blink", "before", "after"].includes(stageView)
    ) {
      stageView = "wipe";
    } else if (!activeAsset.isMotion && (stageView === "before" || stageView === "after")) {
      stageView = "wipe";
    }
  });

  // Matrix active state
  const projectDatasets = $derived.by(() => {
    const matching = datasets.filter((d) => d.project === urlState.project);
    return matching.length > 0 ? matching : datasets;
  });

  const activeDataset = $derived(
    projectDatasets.find((d) => d.id === urlState.ds) ?? projectDatasets[0] ?? null,
  );

  const activeMatrixScene = $derived(
    activeDataset?.scenes.find((s) => s.id === urlState.scene) ??
      activeDataset?.scenes[0] ??
      null,
  );

  const matrixPermA = $derived(urlState.a ?? activeDataset?.defaultA ?? "");
  const matrixPermB = $derived(urlState.b ?? activeDataset?.defaultB ?? "");
  const matrixScale = $derived(urlState.scale ?? activeDataset?.scales[0] ?? "1x");

  // Spells active state
  const activeSpell = $derived<SpellItem | null>(
    spellsManifest
      ? (spellsManifest.spells.find((s) => s.id === urlState.spell) ??
          spellsManifest.spells[0] ??
          null)
      : null,
  );

  const hasMatrix = $derived(urlState.project === "enhanced" || urlState.project === "assets");
  const hasSpells = $derived(urlState.project === "enhanced");

  // Active repro snippet & live stage scene payload
  const activeRepro = $derived.by(() => {
    if (urlState.view === "spells" && activeSpell) return buildSpellRepro(activeSpell);
    if (urlState.view === "matrix" && activeDataset && activeMatrixScene) {
      return buildMatrixRepro(activeDataset, activeMatrixScene, matrixPermB, matrixScale);
    }
    if (activeTrack) return buildTrackRepro(activeTrack, activeAsset?.entry);
    return null;
  });

  const activeStageScene = $derived.by(() => {
    if (urlState.view === "spells" && activeSpell) return buildStageSceneFromSpell(activeSpell);
    if (urlState.view === "matrix" && activeDataset && activeMatrixScene) {
      return buildStageSceneFromMatrix(activeDataset, activeMatrixScene, matrixPermB, matrixScale);
    }
    if (activeTrack) return buildStageSceneFromTrack(activeTrack, activeAsset);
    return null;
  });

  // Share payload for Header ShareMenu
  const sharePayload = $derived.by<SharePayload>(() => {
    if (urlState.view === "spells" && activeSpell) {
      return {
        title: activeSpell.name,
        subtitle: `${activeSpell.element} / ${activeSpell.family}`,
        domain: "Spells & VFX",
        mp4Path: activeSpell.mp4Src,
        gifPath: activeSpell.gifSrc,
        imagePath: activeSpell.afterSrc,
        cli: activeRepro?.cli,
        urlState,
      };
    }
    if (urlState.view === "matrix" && activeDataset && activeMatrixScene) {
      const scaleMap = activeMatrixScene.scales[matrixScale] ?? {};
      return {
        title: activeMatrixScene.label,
        subtitle: activeDataset.title,
        imagePath: scaleMap[matrixPermB],
        cli: activeRepro?.cli,
        urlState,
      };
    }
    return {
      title: activeAsset?.title ?? (activeTrack ? cleanDisplayTitle(activeTrack.title) : "BOF3 Previews"),
      subtitle: activeTrack ? cleanDisplayTitle(activeTrack.title) : undefined,
      pr: activeTrack?.pr,
      domain: activeTrack?.category,
      trackId: activeTrack?.id,
      mp4Path:
        activeAsset?.shortItem?.afterVideoSrc ??
        activeAsset?.entry?.afterVideoSrc ??
        activeAsset?.shortItem?.videoSrc ??
        activeAsset?.entry?.clipSrc,
      imagePath: activeAsset?.entry?.pairs[0]?.afterSrc ?? activeAsset?.thumbSrc,
      cli: activeRepro?.cli,
      urlState,
    };
  });

  // Command Palette items (cross-entity)
  const paletteItems = $derived(
    buildCommandPaletteItems({
      projects: availableProjects,
      tracks: initialData.tracks,
      shorts: initialData.shorts,
      datasets,
      spells: spellsManifest ?? undefined,
    }),
  );

  function handleSelectPaletteItem(item: CommandPaletteItem) {
    liveMode = false;
    if (item.kind === "project") {
      updateUrl({ project: item.project, view: "compare", track: null, short: null, pr: null, cat: "All" }, true);
    } else if (item.kind === "domain" && item.category) {
      updateUrl({ project: item.project, view: "compare", cat: item.category, pr: null }, true);
    } else if (item.kind === "pr" && item.prNum) {
      updateUrl({ project: item.project, view: "compare", group: "pr", pr: item.prNum, track: item.trackId ?? null }, true);
    } else if (item.kind === "release" && item.trackId) {
      updateUrl({ project: item.project, view: "compare", group: "release", track: item.trackId }, true);
    } else if (item.kind === "matrix" && item.datasetId) {
      updateUrl({ project: item.project, view: "matrix", ds: item.datasetId, scene: item.sceneId ?? null }, true);
    } else if (item.kind === "spell" && item.spellId) {
      updateUrl({ project: "enhanced", view: "spells", spell: item.spellId }, true);
    } else if (item.trackId) {
      if (item.assetKey) activeAssetKey = item.assetKey;
      updateUrl({ project: item.project, view: "compare", track: item.trackId, short: null }, true);
    }
  }

  function handleSwitchView(v: AppView) {
    liveMode = false;
    updateUrl({ view: v }, true);
  }

  function handleSelectProject(p: ProjectId) {
    liveMode = false;
    mediaFilter = "all";
    updateUrl({ project: p, view: "compare", track: null, short: null, pr: null, cat: "All", q: "" }, true);
  }

  function handleClearFilters() {
    mediaFilter = "all";
    updateUrl({ cat: "All", pr: null, q: "" });
  }

  // Centralized studio keyboard shortcuts
  $effect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        paletteOpen = !paletteOpen;
        return;
      }

      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      if (ev.key === "/") {
        ev.preventDefault();
        if (!leftOpen) leftOpen = true;
        searchInputRef?.focus();
      } else if (ev.key === "[") {
        focusMode = false;
        leftOpen = !leftOpen;
      } else if (ev.key === "]") {
        focusMode = false;
        rightOpen = !rightOpen;
      } else if (ev.key === "f" || ev.key === "F") {
        focusMode = !focusMode;
        updateUrl({ focus: focusMode });
      } else if (ev.key === "1") {
        handleSwitchView("compare");
      } else if (ev.key === "2" && hasMatrix) {
        handleSwitchView("matrix");
      } else if (ev.key === "3" && hasSpells) {
        handleSwitchView("spells");
      } else if (ev.key === "4") {
        handleSwitchView("studio");
      } else if (ev.key === "Escape") {
        if (focusMode) {
          focusMode = false;
          updateUrl({ focus: false });
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const breadcrumbDomain = $derived(
    urlState.view === "spells"
      ? "Spells & VFX"
      : urlState.view === "matrix"
        ? (activeDataset?.title ?? "Matrix")
        : (activeTrack?.category ?? ""),
  );

  const breadcrumbAsset = $derived(
    urlState.view === "spells"
      ? (activeSpell?.name ?? "")
      : urlState.view === "matrix"
        ? (activeMatrixScene?.label ?? "")
        : (activeAsset?.title ?? ""),
  );

  const showLeftDesktop = $derived(!focusMode && leftOpen);
  const showRightDesktop = $derived(!focusMode && rightOpen);

  function toggleLeft() {
    if (window.innerWidth < 1024) {
      mobileLeftOpen = !mobileLeftOpen;
    } else {
      focusMode = false;
      leftOpen = !leftOpen;
    }
  }

  function toggleRight() {
    if (window.innerWidth < 1280) {
      mobileRightOpen = !mobileRightOpen;
    } else {
      focusMode = false;
      rightOpen = !rightOpen;
    }
  }

  const matrixAfterSrc = $derived(
    activeMatrixScene?.scales[matrixScale]?.[matrixPermB],
  );
  const matrixPairLabel = $derived.by(() => {
    if (urlState.view !== "matrix" || !activeDataset) return undefined;
    const la = activeDataset.permutations.find((p) => p.id === matrixPermA)?.label ?? matrixPermA;
    const lb = activeDataset.permutations.find((p) => p.id === matrixPermB)?.label ?? matrixPermB;
    return `${la} vs ${lb}`;
  });

  function navigateToAsset(trackId: string, assetKey?: string, push = true) {
    liveMode = false;
    const track = projectTracks.find((t) => t.id === trackId) ?? activeTrack;
    const assets = track ? getTrackAssets(track, projectShorts) : activeTrackAssets;
    const asset = assetKey ? assets.find((a) => a.key === assetKey) : undefined;
    if (assetKey) activeAssetKey = assetKey;
    if (asset?.shortItem) {
      updateUrl(
        { view: "compare", track: trackId, short: asset.shortItem.id, item: null, t: null },
        push,
      );
    } else if (asset?.entry) {
      updateUrl(
        { view: "compare", track: trackId, item: `${trackId}/${asset.entry.id}`, short: null, t: null },
        push,
      );
    } else {
      updateUrl({ view: "compare", track: trackId, item: null, short: null, t: null }, push);
    }
  }

  let notifiedNewBuildSha = $state<string | null>(null);
  $effect(() => {
    if (typeof window === "undefined") return;
    const checkVersion = async () => {
      try {
        const res = await fetch(`./version.json?ts=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { sha?: string };
        if (data.sha && data.sha !== __APP_BUILD_SHA__ && data.sha !== notifiedNewBuildSha) {
          notifiedNewBuildSha = data.sha;
          toast.info(`New Studio build (${data.sha}) deployed`, {
            action: {
              label: "Reload",
              onClick: () => window.location.reload(),
            },
          });
        }
      } catch {
        // Ignore offline/dev check failures.
      }
    };
    window.addEventListener("focus", checkVersion);
    return () => window.removeEventListener("focus", checkVersion);
  });
</script>

<ModeWatcher defaultMode="dark" disableHeadScriptInjection={true} />
<Toaster position="bottom-right" />

<Tooltip.Provider delayDuration={300}>
  <div class="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-foreground">
    <StudioHeader
      project={urlState.project}
      view={urlState.view}
      {hasMatrix}
      {hasSpells}
      {breadcrumbDomain}
      {breadcrumbAsset}
      leftOpen={showLeftDesktop}
      rightOpen={showRightDesktop}
      {focusMode}
      inputsActiveCount={countActiveInputs(inputs)}
      liveEngineReady={hasLiveEngineReady(inputs)}
      studioConnected={inputs.studioServer.kind === "connected"}
      {liveMode}
      inputsDrawerOpen={inputsOpen}
      {sharePayload}
      onToggleLeft={toggleLeft}
      onToggleRight={toggleRight}
      onToggleFocus={() => {
        focusMode = !focusMode;
        updateUrl({ focus: focusMode });
      }}
      onToggleLive={() => {
        liveMode = !liveMode;
      }}
      onResetProject={() => handleSelectProject(urlState.project)}
      onClickBreadcrumbDomain={() => {
        if (urlState.view === "compare" && activeTrack) {
          updateUrl({ cat: activeTrack.category });
        }
      }}
      onClickBreadcrumbAsset={() => (lightboxOpen = true)}
      onSwitchView={handleSwitchView}
      onOpenPalette={() => (paletteOpen = true)}
      onOpenInputs={() => (inputsOpen = true)}
    />

    <!-- Desktop 3-Pane Resizable Docking Workbench -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <Resizable.PaneGroup direction="horizontal" class="size-full">
        {#if showLeftDesktop}
          <Resizable.Pane defaultSize={19} minSize={14} maxSize={32} class="hidden lg:block">
            <ExplorerSidebar
              {availableProjects}
              project={urlState.project}
              onSelectProject={handleSelectProject}
              view={urlState.view}
              searchQuery={urlState.q}
              onSearchChange={(q) => updateUrl({ q })}
              onOpenPalette={() => (paletteOpen = true)}
              {mediaFilter}
              {mediaCounts}
              onSelectMediaFilter={(f) => (mediaFilter = f)}
              groupMode={urlState.group}
              onGroupModeChange={(g) => updateUrl({ group: g })}
              activeCat={urlState.cat}
              activePrFilter={urlState.pr}
              onClearFilters={handleClearFilters}
              onSelectPrFilter={(pr) => updateUrl({ pr })}
              groups={explorerGroups}
              activeTrackId={activeTrack?.id ?? null}
              {activeAssetKey}
              {urlState}
              onSelectTrack={(trackId, assetKey) => navigateToAsset(trackId, assetKey, true)}
              {archivedCount}
              {showArchived}
              onToggleArchived={() => (showArchived = !showArchived)}
              datasets={projectDatasets}
              activeDatasetId={activeDataset?.id ?? null}
              activeMatrixSceneId={activeMatrixScene?.id ?? null}
              onSelectMatrixScene={(dsId, sceneId) => {
                liveMode = false;
                updateUrl({ ds: dsId, scene: sceneId }, true);
              }}
              {spellsManifest}
              activeSpellId={activeSpell?.id ?? null}
              onSelectSpell={(sp) => {
                liveMode = false;
                updateUrl({ spell: sp.id }, true);
              }}
              bind:searchInputRef
            />
          </Resizable.Pane>
          <Resizable.Handle class="hidden lg:flex" />
        {/if}

        <!-- Central Viewport (>= 60% desktop, 100% Focus Mode) -->
        <Resizable.Pane defaultSize={61} minSize={40} class="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <main class="flex min-h-0 flex-1 flex-col overflow-hidden">
          {#if liveMode && activeStageScene}
            <LiveEngineViewport
              {inputs}
              stageScene={activeStageScene}
              onTelemetry={(t) => (telemetry = t)}
              onOpenInputs={() => (inputsOpen = true)}
              onExitLive={() => (liveMode = false)}
            />
          {:else if urlState.view === "matrix"}
            <MatrixWorkspace
              dataset={activeDataset}
              scene={activeMatrixScene}
              permA={matrixPermA}
              permB={matrixPermB}
              scale={matrixScale}
              layout={urlState.layout}
              multiPerms={urlState.multi}
              {urlState}
              onSelectPermA={(a) => updateUrl({ a })}
              onSelectPermB={(b) => updateUrl({ b })}
              onSwapPerms={() => updateUrl({ a: matrixPermB, b: matrixPermA })}
              onSelectScale={(s) => updateUrl({ scale: s })}
              onSelectLayout={(l) => updateUrl({ layout: l })}
              onToggleMultiPerm={(id) => {
                const cur =
                  urlState.multi.length > 0
                    ? urlState.multi
                    : (activeDataset?.defaultMulti ?? []);
                const next = cur.includes(id)
                  ? cur.filter((x) => x !== id)
                  : [...cur, id];
                if (next.length > 0) updateUrl({ multi: next });
              }}
              onUpdateUrl={updateUrl}
              onMediaInfo={(info) => (mediaInfo = info)}
              {lightboxOpen}
              onLightboxOpenChange={(o) => (lightboxOpen = o)}
            />
          {:else if urlState.view === "spells"}
            <SpellsWorkspace
              manifest={spellsManifest}
              spell={activeSpell}
              {urlState}
              onUpdateUrl={updateUrl}
              onOpenLinkedTrack={(trackId, entryId) => {
                updateUrl(
                  {
                    view: "compare",
                    track: trackId,
                    item: entryId ? `${trackId}/${entryId}` : null,
                  },
                  true,
                );
              }}
              onMediaInfo={(info) => (mediaInfo = info)}
              {lightboxOpen}
              onLightboxOpenChange={(o) => (lightboxOpen = o)}
            />
          {:else if urlState.view === "studio"}
            {#if StudioWorkspaceComp}
              <StudioWorkspaceComp
                {inputs}
                activeTab={urlState.tab}
                onSelectTab={(tab) => updateUrl({ view: "studio", tab })}
                onOpenInputs={() => (inputsOpen = true)}
              />
            {:else}
              <div class="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Loading Studio Workspace...
              </div>
            {/if}
          {:else}
            <CompareWorkspace
              {activeTrack}
              shorts={projectShorts}
              {activeAssetKey}
              onSelectAssetKey={(key) => {
                if (activeTrack) {
                  navigateToAsset(activeTrack.id, key, true);
                }
              }}
              {stageView}
              onStageViewChange={(v) => (stageView = v)}
              onMediaInfo={(info) => (mediaInfo = info)}
              {contactGrid}
              onToggleContactGrid={() => (contactGrid = !contactGrid)}
              onResetFilters={handleClearFilters}
              {urlState}
              onUpdateUrl={updateUrl}
              {lightboxOpen}
              onLightboxOpenChange={(o) => (lightboxOpen = o)}
            />
          {/if}
          </main>
        </Resizable.Pane>

        {#if showRightDesktop}
          <Resizable.Handle class="hidden xl:flex" />
          <Resizable.Pane defaultSize={20} minSize={15} maxSize={32} class="hidden xl:block">
            <InspectorPanel
              project={urlState.project}
              view={urlState.view}
              {urlState}
              track={urlState.view === "compare" ? activeTrack : null}
              trackShorts={urlState.view === "compare" ? projectShorts : []}
              asset={urlState.view === "compare" ? activeAsset : null}
              dataset={activeDataset}
              matrixScene={activeMatrixScene}
              comparePairLabel={matrixPairLabel}
              {matrixAfterSrc}
              spell={activeSpell}
              {mediaInfo}
              repro={activeRepro}
              {liveMode}
              onRenderLive={() => {
                if (hasLiveEngineReady(inputs)) {
                  liveMode = !liveMode;
                } else {
                  inputsOpen = true;
                }
              }}
              onOpenLightbox={() => (lightboxOpen = true)}
              onSelectDomain={(cat: PreviewCategory) => updateUrl({ cat })}
              onSelectPr={(prNum: string) => updateUrl({ group: "pr", pr: prNum })}
              onOpenLinkedMatrix={(rel: NonNullable<ShortItem["relatedMatrix"]>) => {
                updateUrl(
                  { view: "matrix", ds: rel.ds, scene: rel.scene, a: rel.a ?? null, b: rel.b ?? null },
                  true,
                );
              }}
            />
          </Resizable.Pane>
        {/if}
      </Resizable.PaneGroup>
    </div>

    <!-- Mobile/Tablet Explorer Drawer (< 1024px) -->
    <Sheet.Root open={mobileLeftOpen} onOpenChange={(o) => (mobileLeftOpen = o)}>
      <Sheet.Content side="left" class="w-[min(86vw,340px)] bg-card p-0 pt-10">
        <ExplorerSidebar
          {availableProjects}
          project={urlState.project}
          onSelectProject={(p) => {
            handleSelectProject(p);
            mobileLeftOpen = false;
          }}
          view={urlState.view}
          searchQuery={urlState.q}
          onSearchChange={(q) => updateUrl({ q })}
          onOpenPalette={() => {
            mobileLeftOpen = false;
            paletteOpen = true;
          }}
          {mediaFilter}
          {mediaCounts}
          onSelectMediaFilter={(f) => (mediaFilter = f)}
          groupMode={urlState.group}
          onGroupModeChange={(g) => updateUrl({ group: g })}
          activeCat={urlState.cat}
          activePrFilter={urlState.pr}
          onClearFilters={handleClearFilters}
          onSelectPrFilter={(pr) => updateUrl({ pr })}
          groups={explorerGroups}
          activeTrackId={activeTrack?.id ?? null}
          {activeAssetKey}
          {urlState}
          onSelectTrack={(trackId, assetKey) => {
            navigateToAsset(trackId, assetKey, true);
            mobileLeftOpen = false;
          }}
          {archivedCount}
          {showArchived}
          onToggleArchived={() => (showArchived = !showArchived)}
          datasets={projectDatasets}
          activeDatasetId={activeDataset?.id ?? null}
          activeMatrixSceneId={activeMatrixScene?.id ?? null}
          onSelectMatrixScene={(dsId, sceneId) => {
            liveMode = false;
            updateUrl({ ds: dsId, scene: sceneId }, true);
            mobileLeftOpen = false;
          }}
          {spellsManifest}
          activeSpellId={activeSpell?.id ?? null}
          onSelectSpell={(sp) => {
            liveMode = false;
            updateUrl({ spell: sp.id }, true);
            mobileLeftOpen = false;
          }}
        />
      </Sheet.Content>
    </Sheet.Root>

    <!-- Mobile/Tablet Inspector Drawer (< 1280px) -->
    <Sheet.Root open={mobileRightOpen} onOpenChange={(o) => (mobileRightOpen = o)}>
      <Sheet.Content side="right" class="w-[min(86vw,340px)] bg-card p-0 pt-10">
        <InspectorPanel
          project={urlState.project}
          view={urlState.view}
          {urlState}
          track={urlState.view === "compare" ? activeTrack : null}
          trackShorts={urlState.view === "compare" ? projectShorts : []}
          asset={urlState.view === "compare" ? activeAsset : null}
          dataset={activeDataset}
          matrixScene={activeMatrixScene}
          comparePairLabel={matrixPairLabel}
          {matrixAfterSrc}
          spell={activeSpell}
          {mediaInfo}
          repro={activeRepro}
          {liveMode}
          onRenderLive={() => {
            mobileRightOpen = false;
            if (hasLiveEngineReady(inputs)) {
              liveMode = !liveMode;
            } else {
              inputsOpen = true;
            }
          }}
          onOpenLightbox={() => {
            mobileRightOpen = false;
            lightboxOpen = true;
          }}
          onSelectDomain={(cat: PreviewCategory) => updateUrl({ cat })}
          onSelectPr={(prNum: string) => updateUrl({ group: "pr", pr: prNum })}
          onOpenLinkedMatrix={(rel: NonNullable<ShortItem["relatedMatrix"]>) => {
            mobileRightOpen = false;
            updateUrl(
              { view: "matrix", ds: rel.ds, scene: rel.scene, a: rel.a ?? null, b: rel.b ?? null },
              true,
            );
          }}
        />
      </Sheet.Content>
    </Sheet.Root>

    <!-- Command Palette (Ctrl+K / Cmd+K) -->
    <CommandMenu
      open={paletteOpen}
      items={paletteItems}
      onOpenChange={(o) => (paletteOpen = o)}
      onSelect={handleSelectPaletteItem}
    />

    <!-- Studio Live Inputs Sheet -->
    <StudioInputsSheet
      open={inputsOpen}
      onOpenChange={(o) => (inputsOpen = o)}
      {inputs}
      {telemetry}
      onChangeInputs={(next) => (inputs = next)}
      onLaunchLive={() => (liveMode = true)}
    />
  </div>
</Tooltip.Provider>
