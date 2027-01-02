<script lang="ts">
  import { ModeWatcher } from "mode-watcher";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import * as Resizable from "$lib/components/ui/resizable/index.js";
  import { Toaster } from "$lib/components/ui/sonner/index.js";
  import {
    getAppBaseUrl,
    loadMatrixDatasets,
    loadSpellsManifest,
    type CompareGalleryData,
  } from "$lib/loader.ts";
  import {
    filterTracks,
    type MatrixDataset,
    type PreviewCategory,
    type PreviewTrack,
    type ProjectId,
    PROJECTS,
    type ShortItem,
    type SpellItem,
    type SpellsManifest,
  } from "$lib/model.ts";
  import type { SharePayload } from "$lib/share.ts";
  import {
    autoWireStudioServer,
    defaultStudioServerBase,
    StudioApiClient,
    loadPersistedInputs,
    savePersistedInputs,
  } from "$lib/studio/discovery.ts";
  import {
    type Bof3StageScenePayload,
    EMPTY_TELEMETRY,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studio/types.ts";
  import {
    type AppView,
    parseItemRef,
    readWindowUrlState,
    subscribeUrlState,
    switchProjectUrlState,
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
  import CompareWorkspace from "./CompareWorkspace.svelte";
  import ExplorerSidebar from "./ExplorerSidebar.svelte";
  import InspectorPanel from "./InspectorPanel.svelte";
  import type { CompareStageView, StageMediaInfo } from "./MediaCompareStage.svelte";
  import StudioHeader from "./StudioHeader.svelte";

  interface Props {
    initialData: CompareGalleryData;
  }

  let { initialData }: Props = $props();

  let urlState = $state<UrlState>(readWindowUrlState());
  let datasets = $state<MatrixDataset[]>([]);
  let spellsManifest = $state<SpellsManifest | null>(null);
  let matrixLoaded = $state(false);
  let spellsLoaded = $state(false);

  const editing = $derived(urlState.view === "studio" && urlState.tab === "engine");
  let leftOpen = $derived(!editing);
  let rightOpen = $derived(!editing);
  let focusMode = $state(untrack(() => urlState.focus));
  let mobileLeftOpen = $state(false);
  let mobileRightOpen = $state(false);
  const starterScript = "--!strict\nreturn 1 + 1\n";
  let draft = $state.raw<import("$lib/studio/workspaces/editorClient.ts").StudioDraft>({
    script: starterScript, savedScript: starterScript, changes: [], cursor: 0, saved: 0,
  });

  $effect(() => {
    if (draft.script === draft.savedScript && draft.cursor === draft.saved) return;
    function protect(ev: BeforeUnloadEvent) {
      ev.preventDefault();
      ev.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  });

  let editorPanel = $state<import("$lib/studio/types.ts").EditorPanel>("Field");
  let paletteOpen = $state(false);
  let inputsOpen = $state(false);
  let liveMode = $state(untrack(() => urlState.play));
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

  // Lazy-loaded workspaces, overlays, and search engine (0 bytes in initial Compare boot)
  let StudioWorkspaceComp = $state<
    typeof import("./authoring/StudioAuthoringWorkspace.svelte").default | null
  >(null);
  let MatrixWorkspaceComp = $state<typeof import("./MatrixWorkspace.svelte").default | null>(null);
  let SpellsWorkspaceComp = $state<typeof import("./SpellsWorkspace.svelte").default | null>(null);
  let LiveViewportComp = $state<typeof import("./LiveEngineViewport.svelte").default | null>(null);
  let InputsSheetComp = $state<typeof import("./StudioInputsSheet.svelte").default | null>(null);
  let CommandMenuComp = $state<typeof import("./CommandMenu.svelte").default | null>(null);
  let MobileDrawerComp = $state<typeof import("./MobileDrawerSheet.svelte").default | null>(null);
  let searchMod = $state<typeof import("$lib/search.ts") | null>(null);
  let protocolMod = $state<typeof import("$lib/studio/protocol.ts") | null>(null);

  $effect(() => {
    if (urlState.view !== "studio" || StudioWorkspaceComp) return;
    void import("./authoring/StudioAuthoringWorkspace.svelte").then((mod) => {
      StudioWorkspaceComp = mod.default;
    });
  });

  $effect(() => {
    if (urlState.view !== "matrix" || MatrixWorkspaceComp) return;
    void import("./MatrixWorkspace.svelte").then((mod) => {
      MatrixWorkspaceComp = mod.default;
    });
  });

  $effect(() => {
    if (urlState.view !== "spells" || SpellsWorkspaceComp) return;
    void import("./SpellsWorkspace.svelte").then((mod) => {
      SpellsWorkspaceComp = mod.default;
    });
  });

  $effect(() => {
    if (!liveMode) return;
    if (!LiveViewportComp) {
      void import("./LiveEngineViewport.svelte").then((mod) => {
        LiveViewportComp = mod.default;
      });
    }
    if (!protocolMod) {
      void import("$lib/studio/protocol.ts").then((mod) => {
        protocolMod = mod;
      });
    }
  });

  $effect(() => {
    if (!inputsOpen || InputsSheetComp) return;
    void import("./StudioInputsSheet.svelte").then((mod) => {
      InputsSheetComp = mod.default;
    });
  });

  $effect(() => {
    if (!paletteOpen || CommandMenuComp) return;
    void import("./CommandMenu.svelte").then((mod) => {
      CommandMenuComp = mod.default;
    });
  });

  $effect(() => {
    if ((!mobileLeftOpen && !mobileRightOpen) || MobileDrawerComp) return;
    void import("./MobileDrawerSheet.svelte").then((mod) => {
      MobileDrawerComp = mod.default;
    });
  });

  $effect(() => {
    if (!urlState.q.trim() || searchMod) return;
    void import("$lib/search.ts").then((mod) => {
      searchMod = mod;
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

  // Persist ONLY explicit "user" Studio Inputs overrides (never poisons on "auto" or "query")
  $effect(() => {
    savePersistedInputs(inputs);
  });

  // Silently auto-restore shared OPFS disc cache (bof3-disc-cache/v1) or granted bof3-web-handles
  // via dynamic import so initial Compare boot keeps 0 bytes of folderStore.ts/streamHost.ts.
  $effect(() => {
    let cancelled = false;
    // Discovery and local restore run concurrently. Only an explicit choice outranks a saved local disc.
    const canRestore = () => inputs.disc.kind === "none" || (inputs.disc.kind === "url" && inputs.disc.origin === "auto");
    if (!untrack(canRestore)) return;
    void Promise.all([
      import("$lib/studio/folderStore.ts"),
      import("$lib/studio/streamHost.ts"),
    ]).then(async ([folderMod, streamMod]) => {
      if (cancelled || !canRestore()) return;
      const restored = await folderMod.restorePersistedDiscCache();
      if (cancelled || !canRestore()) return;
      if (restored.source === "opfs") {
        const meta = folderMod.toOpfsCacheMeta(restored.manifest);
        if (restored.manifest.kind === "folder") {
          const scan = streamMod.scanLocalFolderFiles(restored.files, {
            folderName: restored.manifest.name,
            createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
          });
          inputs = streamMod.applyLocalFolderScan(inputs, scan, meta);
        } else {
          inputs = {
            ...inputs,
            disc: streamMod.attachDiscFiles(restored.files, meta),
          };
        }
      } else if (restored.source === "handle-folder" && restored.files.length > 0) {
        const scan = streamMod.scanLocalFolderFiles(restored.files, {
          folderName: restored.folderName,
          createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
        });
        inputs = streamMod.applyLocalFolderScan(inputs, scan);
      } else if (restored.source === "handle-files" && restored.files.length > 0) {
        inputs = {
          ...inputs,
          disc: streamMod.attachDiscFiles(restored.files),
        };
      }
    });
    return () => {
      cancelled = true;
    };
  });

  // A URL override owns this session. A stale saved server can fall back to this host.
  $effect(() => {
    let cancelled = false;
    let initial = untrack(() => inputs.studioServer);
    const superseded = () => cancelled || inputs.studioServer !== initial;

    async function connect() {
      const { hostname, origin } = window.location;
      let base = defaultStudioServerBase(window.isSecureContext, origin);
      if (initial.kind === "connected" && initial.url) {
        const server = await new StudioApiClient({ baseUrl: initial.url }).discover({ origin: initial.origin ?? "user" });
        if (superseded()) return;
        if (server.kind === "connected") {
          inputs = autoWireStudioServer(inputs, server);
          return;
        }
        if (initial.origin === "query") return;

        inputs.studioServer = { kind: "none" };
        initial = inputs.studioServer;
        if (origin === "null") return;
        base = "";
      }
      if (hostname.endsWith(".github.io")) return;
      const server = await new StudioApiClient({ baseUrl: base }).discover({ autoDetected: true, origin: "auto" });
      if (!superseded() && server.kind === "connected") inputs = autoWireStudioServer(inputs, server);
    }

    void connect();
    return () => {
      cancelled = true;
    };
  });

  function preventFileNavigation(event: DragEvent) {
    if (!event.defaultPrevented && event.dataTransfer?.types.includes("Files")) {
      event.preventDefault();
    }
  }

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

  $effect(() => {
    if (urlState.view === "matrix" || paletteOpen) void ensureMatrixLoaded();
    if (urlState.view === "spells" || paletteOpen) void ensureSpellsLoaded();
  });

  // Lightweight inline helpers to avoid importing streamHost.ts/protocol.ts at boot
  const inputsActiveCount = $derived.by(() => {
    let count = inputs.mods.length + inputs.saves.length;
    if (inputs.studioServer.kind === "connected") count += 1;
    if (inputs.engine.kind !== "none") count += 1;
    if (inputs.disc.kind !== "none") count += 1;
    return count;
  });

  const liveEngineReady = $derived.by(() => {
    const hasEngine = Boolean(
      inputs.engine.kind === "url"
        ? inputs.engine.url
        : inputs.engine.kind === "local"
          ? inputs.engine.entryUrl
          : inputs.studioServer.kind === "connected"
            ? inputs.studioServer.engineUrl
            : undefined,
    );
    const hasDisc =
      inputs.disc.kind !== "none" ||
      (inputs.studioServer.kind === "connected" &&
        Boolean(inputs.studioServer.hasDisc || inputs.studioServer.discUrl));
    return hasEngine && hasDisc;
  });

  // Available projects derived from tracks, matrix datasets, and spells
  const availableProjects = $derived.by<ProjectId[]>(() => {
    const present = new Set<ProjectId>(initialData.tracks.map((t) => t.project));
    for (const p of initialData.matrixProjects) present.add(p);
    for (const p of initialData.spellProjects) present.add(p);
    const ordered = PROJECTS.filter((p) => present.has(p));
    for (const p of present) {
      if (!ordered.includes(p)) ordered.push(p);
    }
    return ordered;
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

  // Runtime catalog guard: align non-explicit track project or clear stale cross-project params
  $effect(() => {
    if (urlState.view !== "compare") return;
    const patch: Partial<UrlState> = {};
    let dirty = false;
    if (urlState.track && !projectTracksAll.some((t) => t.id === urlState.track)) {
      const hasExplicitProject =
        typeof window !== "undefined" && new URLSearchParams(window.location.search).has("project");
      const globalMatch = !hasExplicitProject
        ? initialData.tracks.find((t) => t.id === urlState.track)
        : undefined;
      if (globalMatch && globalMatch.project !== urlState.project) {
        updateUrl({ project: globalMatch.project }, false);
        return;
      }
      patch.track = null;
      dirty = true;
    }
    if (urlState.item) {
      const ref = parseItemRef(urlState.item);
      if (!ref || !projectTracksAll.some((t) => t.id === ref.trackId)) {
        patch.item = null;
        dirty = true;
      }
    }
    if (urlState.short && !projectShorts.some((s) => s.id === urlState.short)) {
      patch.short = null;
      dirty = true;
    }
    if (dirty) updateUrl(patch, false);
  });

  function simpleTrackFilter(tracks: PreviewTrack[], query: string): PreviewTrack[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return tracks;
    return tracks.filter(
      (t) =>
        t.id.toLowerCase().includes(needle) ||
        t.title.toLowerCase().includes(needle) ||
        (t.pr ?? "").toLowerCase().includes(needle) ||
        t.category.toLowerCase().includes(needle) ||
        t.entries.some((e) => e.title.toLowerCase().includes(needle)),
    );
  }

  const trackSearcher = $derived(
    searchMod ? searchMod.createTrackSearcher(projectTracks) : null,
  );

  const mediaCounts = $derived(countTracksByMedia(projectTracks, projectShorts));

  const filteredTracks = $derived.by(() => {
    let list = projectTracks;
    if (urlState.cat !== "All") list = filterTracks(list, urlState.cat);
    if (urlState.pr) list = list.filter((t) => matchesPrFilter(t.pr, urlState.pr));
    if (mediaFilter !== "all") list = filterTracksByMedia(list, projectShorts, mediaFilter);
    if (urlState.q.trim()) {
      const searched = trackSearcher
        ? trackSearcher(urlState.q)
        : simpleTrackFilter(list, urlState.q);
      const allowed = new Set(list.map((t) => t.id));
      list = searched.filter((t) => allowed.has(t.id));
    }
    return list;
  });

  const explorerGroups = $derived(
    groupTracksForExplorer(filteredTracks, projectShorts, urlState.group),
  );

  // Resolve active track (supports ?track=, ?short=, ?item=, /p/<slug>/)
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
    if (urlState.mode === "fade" && (activeAsset.isPairedMotion || (!activeAsset.isMotion && activeAsset.isStillPair))) {
      stageView = "fade";
      return;
    }
    if (stageView === "fade" || (stageView === "triple" && !activeAsset.hasVanilla)) {
      stageView = "wipe";
      return;
    }
    if (activeAsset.isMotion && !activeAsset.isPairedMotion) {
      stageView = "after";
    } else if (
      activeAsset.isPairedMotion &&
      !["wipe", "side", "triple", "blink", "before", "after"].includes(stageView)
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

  const matrixProjectSet = $derived.by(() => {
    const set = new Set<ProjectId>(initialData.matrixProjects);
    for (const ds of datasets) set.add(ds.project);
    return set;
  });

  const spellProjectSet = $derived.by(() => {
    const set = new Set<ProjectId>(initialData.spellProjects);
    if (spellsManifest) {
      for (const p of spellsManifest.projects) set.add(p);
    }
    return set;
  });

  const hasMatrix = $derived(matrixProjectSet.has(urlState.project));
  const hasSpells = $derived(spellProjectSet.has(urlState.project));
  const spellCount = $derived(spellsManifest?.spells.length ?? initialData.spellCount);

  // Active live stage scene payload (computed lazily only when protocolMod is loaded)
  const activeStageScene = $derived.by<Bof3StageScenePayload | null>(() => {
    if (!protocolMod) return null;
    if (urlState.view === "spells" && activeSpell) {
      return protocolMod.buildStageSceneFromSpell(activeSpell);
    }
    if (urlState.view === "matrix" && activeDataset && activeMatrixScene) {
      return protocolMod.buildStageSceneFromMatrix(
        activeDataset,
        activeMatrixScene,
        matrixPermB,
        matrixScale,
      );
    }
    if (activeTrack) return protocolMod.buildStageSceneFromTrack(activeTrack, activeAsset);
    return null;
  });

  const nativeEditor = $derived(inputs.studioServer.kind === "connected" && inputs.studioServer.nativeEditor);
  const selectedArea = $derived.by(() => {
    if (activeAsset?.entry?.repro?.area !== undefined) return activeAsset.entry.repro.area;
    const scene = activeAsset?.entry?.scene;
    const match = scene && /^area[_/](\d+)$/i.exec(scene);
    return match ? Number(match[1]) : undefined;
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
        urlState,
      };
    }
    if (urlState.view === "matrix" && activeDataset && activeMatrixScene) {
      const scaleMap = activeMatrixScene.scales[matrixScale] ?? {};
      return {
        title: activeMatrixScene.label,
        subtitle: activeDataset.title,
        imagePath: scaleMap[matrixPermB],
        urlState,
      };
    }
    return {
      title: activeAsset?.title ?? (activeTrack ? cleanDisplayTitle(activeTrack.title) : "BOF3 Studio"),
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
      urlState,
    };
  });

  // Command Palette items (computed only when palette is open)
  const paletteItems = $derived(
    paletteOpen
      ? buildCommandPaletteItems({
          projects: availableProjects,
          tracks: initialData.tracks,
          shorts: initialData.shorts,
          datasets,
          spells: spellsManifest ?? undefined,
        })
      : [],
  );

  function handleSelectPaletteItem(item: CommandPaletteItem) {
    liveMode = false;
    if (item.kind === "project") {
      updateUrl((prev) => switchProjectUrlState(prev, item.project), true);
    } else if (item.kind === "domain" && item.category) {
      updateUrl(
        {
          project: item.project,
          view: "compare",
          cat: item.category,
          pr: null,
          track: null,
          item: null,
          short: null,
          pair: null,
          t: null,
        },
        true,
      );
    } else if (item.kind === "pr" && item.prNum) {
      updateUrl(
        {
          project: item.project,
          view: "compare",
          group: "pr",
          pr: item.prNum,
          track: item.trackId ?? null,
          item: null,
          short: null,
          pair: null,
          t: null,
        },
        true,
      );
    } else if (item.kind === "release" && item.trackId) {
      updateUrl(
        {
          project: item.project,
          view: "compare",
          group: "release",
          track: item.trackId,
          item: null,
          short: null,
          pair: null,
          t: null,
        },
        true,
      );
    } else if (item.kind === "matrix" && item.datasetId) {
      updateUrl(
        { project: item.project, view: "matrix", ds: item.datasetId, scene: item.sceneId ?? null },
        true,
      );
    } else if (item.kind === "spell" && item.spellId) {
      updateUrl({ project: item.project, view: "spells", spell: item.spellId }, true);
    } else if (item.trackId) {
      if (item.assetKey) activeAssetKey = item.assetKey;
      updateUrl(
        {
          project: item.project,
          view: "compare",
          track: item.trackId,
          short: null,
          item: null,
          pair: null,
          t: null,
        },
        true,
      );
    }
  }

  function handleSwitchView(v: AppView) {
    liveMode = false;
    updateUrl({ view: v, play: false, ...(v === "studio" && nativeEditor ? { tab: "engine" } : {}) }, true);
  }

  function handleSelectProject(p: ProjectId) {
    liveMode = false;
    mediaFilter = "all";
    contactGrid = false;
    updateUrl((prev) => switchProjectUrlState(prev, p), true);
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
    urlState.view === "studio"
      ? ""
      : urlState.view === "spells"
        ? "Spells & VFX"
        : urlState.view === "matrix"
          ? "Matrix"
          : (activeTrack?.category ?? ""),
  );

  const breadcrumbTrack = $derived(
    urlState.view === "studio"
      ? ""
      : urlState.view === "matrix"
        ? (activeDataset?.title ?? "")
        : urlState.view === "compare" && activeTrack
          ? cleanDisplayTitle(activeTrack.title)
          : "",
  );

  const breadcrumbAsset = $derived(
    urlState.view === "studio"
      ? ""
      : urlState.view === "spells"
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
    const track = projectTracksAll.find((t) => t.id === trackId) ?? activeTrack;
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
    const base = getAppBaseUrl();
    const checkVersion = async () => {
      try {
        const res = await fetch(`${base}version.json?ts=${Date.now()}`, { cache: "no-store" });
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

<svelte:window ondragover={preventFileNavigation} ondrop={preventFileNavigation} />

<ModeWatcher defaultMode="dark" disableHeadScriptInjection={true} />
<Toaster position="bottom-right" />

<div class="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-foreground">
  <StudioHeader
    project={urlState.project}
    view={urlState.view}
    {hasMatrix}
    {hasSpells}
    {breadcrumbDomain}
    {breadcrumbTrack}
    {breadcrumbAsset}
    leftOpen={showLeftDesktop}
    rightOpen={showRightDesktop}
    {focusMode}
    {inputsActiveCount}
    {liveEngineReady}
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
      if (!liveMode && !liveEngineReady) {
        inputsOpen = true;
        return;
      }
      liveMode = !liveMode;
    }}
    onResetProject={() => {
      contactGrid = false;
      lightboxOpen = false;
      handleSelectProject(urlState.project);
    }}
    onClickBreadcrumbDomain={() => {
      if (urlState.view === "studio") {
        updateUrl({ view: "studio", tab: "overview" }, true);
      } else if (urlState.view === "compare" && activeTrack) {
        contactGrid = false;
        focusMode = false;
        leftOpen = true;
        updateUrl({ cat: activeTrack.category, track: null, item: null, short: null }, true);
      } else if (urlState.view === "spells") {
        updateUrl({ q: "" });
      }
    }}
    onClickBreadcrumbTrack={() => {
      if (urlState.view === "compare" && activeTrack) {
        if (activeTrackAssets.length > 1) {
          contactGrid = !contactGrid;
        } else {
          navigateToAsset(activeTrack.id, undefined, true);
        }
      }
    }}
    onClickBreadcrumbAsset={() => {
      if (urlState.view !== "studio") lightboxOpen = true;
    }}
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
            {spellCount}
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
          {#if liveMode}
            {#if LiveViewportComp && activeStageScene}
              <LiveViewportComp
                {inputs}
                stageScene={activeStageScene}
                onTelemetry={(t) => (telemetry = t)}
                onChangeInputs={(next) => (inputs = next)}
                onOpenInputs={() => (inputsOpen = true)}
                onExitLive={() => (liveMode = false)}
              />
            {:else}
              <div class="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Loading Live Engine Viewport...
              </div>
            {/if}
          {:else if urlState.view === "matrix"}
            {#if MatrixWorkspaceComp}
              <MatrixWorkspaceComp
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
            {:else}
              <div class="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Loading Comparison Matrix...
              </div>
            {/if}
          {:else if urlState.view === "spells"}
            {#if SpellsWorkspaceComp}
              <SpellsWorkspaceComp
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
            {:else}
              <div class="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Loading Spell Audit...
              </div>
            {/if}
          {:else if urlState.view === "studio"}
            {#if StudioWorkspaceComp}
              <StudioWorkspaceComp
                tracks={initialData.tracks}
                bind:draft
                bind:editorPanel
                {inputs}
                suggestedArea={urlState.track || urlState.item ? selectedArea : undefined}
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
              onEdit={() => { editorPanel = "Field"; }}
              suggestedArea={nativeEditor ? selectedArea : undefined}
              {activeTrack}
              shorts={projectShorts}
              {activeAssetKey}
              onSelectAssetKey={(key) => {
                if (activeTrack) {
                  navigateToAsset(activeTrack.id, key, true);
                }
              }}
              {stageView}
              onStageViewChange={(v) => {
                stageView = v;
                if (v === "fade" || urlState.mode === "fade") {
                  updateUrl({ mode: v === "fade" ? "fade" : "slider" });
                }
              }}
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
            {liveMode}
            onRenderLive={() => {
              if (liveEngineReady) {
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

  <!-- Lazy Mobile/Tablet Explorer & Inspector Drawers (0 bytes on desktop boot) -->
  {#if mobileLeftOpen && MobileDrawerComp}
    <MobileDrawerComp open={mobileLeftOpen} side="left" onOpenChange={(o) => (mobileLeftOpen = o)}>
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
        {spellCount}
        activeSpellId={activeSpell?.id ?? null}
        onSelectSpell={(sp) => {
          liveMode = false;
          updateUrl({ spell: sp.id }, true);
          mobileLeftOpen = false;
        }}
      />
    </MobileDrawerComp>
  {/if}

  {#if mobileRightOpen && MobileDrawerComp}
    <MobileDrawerComp open={mobileRightOpen} side="right" onOpenChange={(o) => (mobileRightOpen = o)}>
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
        {liveMode}
        onRenderLive={() => {
          mobileRightOpen = false;
          if (liveEngineReady) {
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
    </MobileDrawerComp>
  {/if}

  <!-- Lazy Command Palette (0 bytes at initial boot) -->
  {#if paletteOpen && CommandMenuComp}
    <CommandMenuComp
      open={paletteOpen}
      items={paletteItems}
      onOpenChange={(o) => (paletteOpen = o)}
      onEdit={nativeEditor ? (panel) => {
        editorPanel = panel;
        handleSwitchView("studio");
      } : undefined}
      onSelect={handleSelectPaletteItem}
    />
  {/if}

  <!-- Lazy Studio Live Inputs Sheet (0 bytes at initial boot) -->
  {#if inputsOpen && InputsSheetComp}
    <InputsSheetComp
      open={inputsOpen}
      onOpenChange={(o) => (inputsOpen = o)}
      {inputs}
      {telemetry}
      onChangeInputs={(next) => (inputs = next)}
      onLaunchLive={() => (liveMode = true)}
    />
  {/if}
</div>
