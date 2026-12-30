import { Select } from "@kobalte/core/select";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Grid3x3,
  HardDrive,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-solid";
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  Match,
  onCleanup,
  onMount,
  Show,
  Suspense,
  Switch,
} from "solid-js";
import { applyMode, type Mode, saveMode, storedMode, watchSystemScheme } from "../theme/apply.ts";
import { Badge, Button, Kbd, SegmentedControl, type SegmentedOption, Tooltip } from "../ui/index.ts";
import type { CompareStageView, StageMediaInfo } from "./CompareStage.tsx";
import {
  filterTracks,
  type MatrixDataset,
  type PreviewCategory,
  type PreviewEntry,
  type PreviewTrack,
  PROJECT_LABELS,
  type ProjectId,
  PROJECTS,
  type ShortItem,
  type SpellsManifest,
} from "./model.ts";
import { buildMatrixRepro, buildSpellRepro, buildTrackRepro } from "./repro.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import {
  autoWireStudioServer,
  type Bof3StageScenePayload,
  buildStageSceneFromMatrix,
  buildStageSceneFromSpell,
  buildStageSceneFromTrack,
  ByteRangeStreamHost,
  countActiveInputs,
  discoverStudioServer,
  EMPTY_INPUTS_STATE,
  formatStreamTelemetry,
  hasLiveEngineReady,
  loadPersistedInputs,
  savePersistedInputs,
  type StreamTelemetry,
  type StudioInputsState,
} from "./studioInputs.ts";
import { StudioInspector } from "./StudioInspector.tsx";
import { StudioSidebar } from "./StudioSidebar.tsx";
import { copyToClipboard, ToastHost } from "./toast.tsx";
import { TracksView } from "./TracksView.tsx";

const CommandPalette = lazy(() =>
  import("./CommandPalette.tsx").then((m) => ({ default: m.CommandPalette })),
);
const LightboxModal = lazy(() =>
  import("./LightboxModal.tsx").then((m) => ({ default: m.LightboxModal })),
);
const LiveEngineViewport = lazy(() =>
  import("./LiveEngineViewport.tsx").then((m) => ({ default: m.LiveEngineViewport })),
);
const MatrixView = lazy(() =>
  import("./MatrixView.tsx").then((m) => ({ default: m.MatrixView })),
);
const SpellsExplorer = lazy(() =>
  import("./SpellsExplorer.tsx").then((m) => ({ default: m.SpellsExplorer })),
);
const StudioInputsDrawer = lazy(() =>
  import("./StudioInputsDrawer.tsx").then((m) => ({ default: m.StudioInputsDrawer })),
);
import {
  type AppView,
  buildShareUrl,
  parseItemRef,
  readWindowUrlState,
  resolveAbsoluteAssetUrl,
  searchTracks,
  subscribeUrlState,
  type UrlState,
  type ViewMode,
  writeWindowUrlState,
} from "./urlState.ts";
import {
  buildCommandPaletteItems,
  cleanDisplayTitle,
  type CommandPaletteItem,
  countTracksByMedia,
  filterTracksByMedia,
  getTrackAssets,
  type GroupMode,
  groupTracksForExplorer,
  matchesPrFilter,
  type MediaFilter,
  sortTracksChronologically,
} from "./workbench.ts";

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

export function PreviewsApp(props: {
  shorts: ShortItem[];
  datasets: MatrixDataset[];
  tracks: PreviewTrack[];
  spells?: SpellsManifest;
}) {
  const initialUrl = readWindowUrlState();
  const [themeMode, setThemeModeState] = createSignal<Mode>(storedMode());
  const [urlState, setUrlState] = createSignal<UrlState>(initialUrl);

  // Studio Workbench panel & layout state
  const [desktopLeftOpen, setDesktopLeftOpen] = createSignal(true);
  const [desktopRightOpen, setDesktopRightOpen] = createSignal(true);
  const [mobileLeftOpen, setMobileLeftOpen] = createSignal(false);
  const [mobileRightOpen, setMobileRightOpen] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(initialUrl.focus);
  const [paletteOpen, setPaletteOpen] = createSignal(false);

  // Studio Inputs & Live Realtime Web Rendering state (zero bundled copyrighted files)
  const initialInputs = loadPersistedInputs();
  const [inputsState, setInputsState] = createSignal<StudioInputsState>(initialInputs);
  const streamHost = new ByteRangeStreamHost(initialInputs);
  const [streamTelemetry, setStreamTelemetry] = createSignal<StreamTelemetry>(
    streamHost.getTelemetry(),
  );
  const [inputsDrawerOpen, setInputsDrawerOpen] = createSignal(false);
  const [liveMode, setLiveMode] = createSignal(false);

  const updateInputsState = (updater: (prev: StudioInputsState) => StudioInputsState) => {
    setInputsState((prev) => {
      const next = updater(prev);
      savePersistedInputs(next);
      streamHost.updateState(next);
      setStreamTelemetry(streamHost.getTelemetry());
      return next;
    });
  };

  const resetInputsState = () => {
    updateInputsState(() => ({ ...EMPTY_INPUTS_STATE }));
  };

  // Breakpoint signals: left docks at >= 1024px, right docks at >= 1280px
  const [isLg, setIsLg] = createSignal(
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  const [isXl, setIsXl] = createSignal(
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1280px)").matches : true,
  );

  // Explorer filter & selection state
  const [mediaFilter, setMediaFilter] = createSignal<MediaFilter>("all");
  const [showArchived, setShowArchived] = createSignal(false);
  const [debugGrid, setDebugGrid] = createSignal(false);
  const [activeAssetKey, setActiveAssetKey] = createSignal<string | null>(null);
  const [stageView, setStageView] = createSignal<CompareStageView>("wipe");
  const [stageMediaInfo, setStageMediaInfo] = createSignal<StageMediaInfo | null>(null);

  // Spell sidebar filter state (shared between Explorer & SpellsExplorer)
  const [spellElement, setSpellElement] = createSignal<string>("All");
  const [spellStatus, setSpellStatus] = createSignal<string>("All");
  const [spellLightbox, setSpellLightbox] = createSignal<{
    entry: PreviewEntry;
    mode: ViewMode;
  } | null>(null);

  let openActiveLightboxFn: (() => void) | null = null;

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

  // Dynamically derive available projects from manifests
  const availableProjects = createMemo<ProjectId[]>(() => {
    const present = new Set<ProjectId>();
    for (const t of props.tracks) if (!t.archived) present.add(t.project);
    for (const d of props.datasets) present.add(d.project);
    return PROJECTS.filter((p) => present.has(p));
  });

  // Resolve legacy ?short=<id> or ?track=<id> or ?ds=<id> to owning project automatically
  const resolvedProject = createMemo<ProjectId>(() => {
    const st = urlState();
    if (st.track) {
      const foundTrack = props.tracks.find((t) => t.id === st.track);
      if (foundTrack) return foundTrack.project;
    }
    if (st.short) {
      const foundShort = props.shorts.find((s) => s.id === st.short);
      if (foundShort) return foundShort.project;
    }
    if (st.view === "matrix" && st.ds) {
      const foundDs = props.datasets.find((d) => d.id === st.ds);
      if (foundDs) return foundDs.project;
    }
    return availableProjects().includes(st.project)
      ? st.project
      : (availableProjects()[0] ?? "enhanced");
  });

  const projectShorts = createMemo(() =>
    props.shorts.filter((s) => s.project === resolvedProject()),
  );
  const projectTracks = createMemo(() =>
    sortTracksChronologically(
      props.tracks.filter((t) => t.project === resolvedProject()),
      projectShorts(),
    ),
  );
  const projectDatasets = createMemo(() =>
    props.datasets.filter((d) => d.project === resolvedProject()),
  );
  const projectHasSpells = createMemo(
    () => resolvedProject() === "enhanced" && Boolean(props.spells),
  );

  const effectiveView = createMemo<AppView>(() => {
    const v = urlState().view;
    if (v === "matrix" && projectDatasets().length === 0) return "compare";
    if (v === "spells" && !projectHasSpells()) return "compare";
    return v;
  });

  // Active Compare track pool (respects archived toggle & deep links)
  const archivedTracks = createMemo(() => projectTracks().filter((t) => Boolean(t.archived)));

  const isDirectlyTargetedArchived = createMemo(() => {
    const st = urlState();
    const itemRef = parseItemRef(st.item);
    return archivedTracks().some((t) => t.id === st.track || t.id === itemRef?.trackId);
  });

  const activePoolTracks = createMemo(() => {
    if (showArchived() || isDirectlyTargetedArchived()) return projectTracks();
    return projectTracks().filter((t) => !t.archived);
  });

  const mediaCounts = createMemo(() => countTracksByMedia(activePoolTracks(), projectShorts()));

  const filteredTracks = createMemo(() => {
    const byCat = filterTracks(activePoolTracks(), urlState().cat);
    const byPr = urlState().pr
      ? byCat.filter((t) => matchesPrFilter(t.pr, urlState().pr))
      : byCat;
    const byMedia = filterTracksByMedia(byPr, projectShorts(), mediaFilter());
    return searchTracks(byMedia, urlState().q);
  });

  const explorerGroups = createMemo(() =>
    groupTracksForExplorer(filteredTracks(), projectShorts(), urlState().group),
  );

  const activeTrack = createMemo<PreviewTrack | null>(() => {
    const list = filteredTracks();
    if (list.length === 0) return null;
    const st = urlState();
    if (st.track) {
      const found = list.find((t) => t.id === st.track);
      if (found) return found;
      const inAll = projectTracks().find((t) => t.id === st.track);
      if (inAll && !st.q && st.cat === "All" && !st.pr && mediaFilter() === "all") return inAll;
    }
    if (st.short) {
      const sh = projectShorts().find((s) => s.id === st.short);
      if (sh?.relatedTrack) {
        const found = list.find((t) => t.id === sh.relatedTrack);
        if (found) return found;
      }
    }
    return list[0] ?? null;
  });

  const activeTrackAssets = createMemo(() => {
    const t = activeTrack();
    return t ? getTrackAssets(t, projectShorts()) : [];
  });

  const activeAsset = createMemo(() => {
    const list = activeTrackAssets();
    if (list.length === 0) return null;
    const key = activeAssetKey();
    if (key) {
      const exact = list.find((a) => a.key === key);
      if (exact) return exact;
    }
    const shortId = urlState().short;
    if (shortId) {
      const byShort = list.find((a) => a.shortItem?.id === shortId);
      if (byShort) return byShort;
    }
    return list[0] ?? null;
  });

  // Sync default stageView & activeAssetKey when switching tracks
  createEffect(() => {
    const t = activeTrack();
    if (!t) return;
    const list = getTrackAssets(t, projectShorts());
    const curKey = activeAssetKey();
    const stillValid = curKey && list.some((a) => a.key === curKey);
    if (!stillValid) {
      const shortMatch = urlState().short
        ? list.find((a) => a.shortItem?.id === urlState().short)
        : undefined;
      const chosen = shortMatch ?? list[0] ?? null;
      setActiveAssetKey(chosen?.key ?? null);
      if (chosen) {
        setStageView(chosen.isPairedMotion ? "side" : chosen.isStillPair ? "wipe" : "after");
      }
    }
  });

  // Active Matrix context (for Breadcrumb & Right Inspector)
  const activeDataset = createMemo<MatrixDataset | null>(() => {
    const list = projectDatasets();
    if (list.length === 0) return null;
    return list.find((d) => d.id === urlState().ds) ?? list[0] ?? null;
  });

  const activeMatrixScene = createMemo(() => {
    const ds = activeDataset();
    if (!ds) return null;
    return ds.scenes.find((s) => s.id === urlState().scene) ?? ds.scenes[0] ?? null;
  });

  const activeMatrixScale = createMemo(() => {
    const ds = activeDataset();
    const sc = activeMatrixScene();
    if (!ds || !sc) return "1x";
    const req = urlState().scale;
    if (req && sc.scales[req]) return req;
    return ds.scales.find((s) => Boolean(sc.scales[s])) ?? "1x";
  });

  const activeMatrixPair = createMemo(() => {
    const ds = activeDataset();
    const sc = activeMatrixScene();
    if (!ds || !sc) return null;
    const map = sc.scales[activeMatrixScale()] ?? {};
    const avail = ds.permutations.filter((p) => Boolean(map[p.id]));
    const aId =
      (urlState().a && avail.some((p) => p.id === urlState().a) ? urlState().a : null) ??
      (avail.some((p) => p.id === ds.defaultA) ? ds.defaultA : avail[0]?.id ?? null);
    const bId =
      (urlState().b && avail.some((p) => p.id === urlState().b) ? urlState().b : null) ??
      (avail.some((p) => p.id === ds.defaultB)
        ? ds.defaultB
        : (avail[avail.length - 1]?.id ?? aId));
    const labelOf = (id: string | null) =>
      ds.permutations.find((p) => p.id === id)?.label ?? id ?? "";
    return {
      aId,
      bId,
      label: aId && bId ? `${labelOf(aId)} vs ${labelOf(bId)}` : "",
      beforeSrc: aId ? map[aId] : undefined,
      afterSrc: bId ? map[bId] : undefined,
    };
  });

  // Active Spell context (for Breadcrumb & Right Inspector)
  const activeSpell = createMemo(() => {
    if (!props.spells) return null;
    const req = urlState().spell;
    if (req) {
      const exact = props.spells.spells.find((s) => s.id === req);
      if (exact) return exact;
    }
    return props.spells.spells[0] ?? null;
  });

  // Active Repro snippet for Right Studio Inspector
  const activeRepro = createMemo(() => {
    const v = effectiveView();
    if (v === "spells") {
      const sp = activeSpell();
      return sp ? buildSpellRepro(sp) : null;
    }
    if (v === "matrix") {
      const ds = activeDataset();
      const sc = activeMatrixScene();
      const pair = activeMatrixPair();
      return ds && sc ? buildMatrixRepro(ds, sc, pair?.bId ?? null, activeMatrixScale()) : null;
    }
    const t = activeTrack();
    if (!t) return null;
    return buildTrackRepro(t, activeAsset()?.entry);
  });

  // Active live stage payload (automatically synced for any Track, Matrix Scene, or Spell 0..215)
  const activeStagePayload = createMemo<Bof3StageScenePayload | null>(() => {
    const v = effectiveView();
    if (v === "spells") {
      const sp = activeSpell();
      return sp ? buildStageSceneFromSpell(sp) : null;
    }
    if (v === "matrix") {
      const ds = activeDataset();
      const sc = activeMatrixScene();
      const pair = activeMatrixPair();
      return ds && sc
        ? buildStageSceneFromMatrix(ds, sc, pair?.bId ?? null, activeMatrixScale())
        : null;
    }
    const t = activeTrack();
    return t ? buildStageSceneFromTrack(t, activeAsset()) : null;
  });

  const activeComparePairLabel = createMemo<string | undefined>(() => {
    const v = effectiveView();
    if (v === "matrix") return activeMatrixPair()?.label || undefined;
    if (v === "spells") {
      const sp = activeSpell();
      return sp ? `${sp.beforeLabel} vs ${sp.afterLabel}` : undefined;
    }
    const a = activeAsset();
    if (!a) return undefined;
    if (a.entry?.pairs[0]) return a.entry.pairs[0].label;
    const bLbl = a.entry?.beforeLabel ?? a.shortItem?.beforeLabel;
    const aLbl = a.entry?.afterLabel ?? a.shortItem?.afterLabel;
    if (bLbl && aLbl) return `${bLbl} vs ${aLbl}`;
    return undefined;
  });

  // Share payload for Top Toolbar Share button
  const toolbarSharePayload = createMemo(() => {
    const v = effectiveView();
    if (v === "spells" && activeSpell()) {
      const sp = activeSpell()!;
      return {
        title: `${sp.name} (${sp.element})`,
        pr: "#282",
        domain: "Spells & VFX",
        urlState: { project: "enhanced" as const, view: "spells" as const, spell: sp.id },
        gifPath: sp.gifSrc,
        imagePath: sp.afterSrc,
        beforeImagePath: sp.beforeSrc,
      };
    }
    if (v === "matrix" && activeDataset()) {
      const ds = activeDataset()!;
      const pair = activeMatrixPair();
      return {
        title: `${ds.title}: ${activeMatrixScene()?.label ?? ""}`,
        domain: "Compare Matrix",
        pairLabel: pair?.label,
        urlState: { ...urlState(), project: resolvedProject(), view: "matrix" as const },
        imagePath: pair?.afterSrc,
        beforeImagePath: pair?.beforeSrc,
      };
    }
    const t = activeTrack();
    const a = activeAsset();
    const mp4 =
      a?.kind === "short"
        ? (a.shortItem?.afterVideoSrc ?? a.shortItem?.videoSrc)
        : (a?.entry?.afterVideoSrc ??
          (a?.entry?.clipSrc && /\.(mp4|webm|ogg)$/i.test(a.entry.clipSrc)
            ? a.entry.clipSrc
            : undefined));
    const beforeMp4 =
      a?.kind === "short" ? a.shortItem?.beforeVideoSrc : a?.entry?.beforeVideoSrc;
    const gif = a?.shortItem?.gifSrc ?? a?.entry?.gifSrc;
    const img =
      a?.entry?.pairs[0]?.afterSrc ??
      (a?.entry?.clipSrc && !/\.(mp4|webm|ogg|gif)$/i.test(a.entry.clipSrc)
        ? a.entry.clipSrc
        : undefined);
    const beforeImg = a?.entry?.pairs[0]?.beforeSrc;

    return {
      title: a ? `${cleanDisplayTitle(t?.title ?? "")}: ${a.title}` : PROJECT_LABELS[resolvedProject()],
      pr: t?.pr,
      domain: t?.category,
      trackId: t?.id,
      cli: activeRepro()?.cli,
      urlState: { ...urlState(), project: resolvedProject(), view: "compare" as const, track: t?.id ?? null },
      mp4Path: mp4,
      beforeMp4Path: beforeMp4,
      gifPath: gif,
      imagePath: img ?? t?.overviewImage,
      beforeImagePath: beforeImg,
    };
  });

  // Command Palette items (cross-project instant jump)
  const paletteItems = createMemo(() =>
    buildCommandPaletteItems({
      projects: availableProjects(),
      tracks: props.tracks,
      shorts: props.shorts,
      datasets: props.datasets,
      spells: props.spells,
    }),
  );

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

  const switchProject = (project: ProjectId) => {
    setMediaFilter("all");
    setDebugGrid(false);
    setActiveAssetKey(null);
    updateUrlState(
      {
        project,
        view: "compare",
        group: "domain",
        pr: null,
        cat: "All",
        q: "",
        track: null,
        short: null,
        item: null,
        ds: null,
        scene: null,
        spell: null,
      },
      true,
    );
  };

  const switchView = (nextView: AppView) => {
    setDebugGrid(false);
    updateUrlState(
      (prev) => ({
        ...prev,
        project: resolvedProject(),
        view: nextView,
        item: nextView === "compare" ? prev.item : null,
      }),
      true,
    );
  };

  const selectTrackAndAsset = (trackId: string, assetKey?: string) => {
    const targetTrack = props.tracks.find((t) => t.id === trackId);
    batch(() => {
      setDebugGrid(false);
      updateUrlState({
        project: targetTrack?.project ?? resolvedProject(),
        view: "compare",
        track: trackId,
        short: null,
        item: null,
      });
      setActiveAssetKey(assetKey ?? null);
      if (assetKey && targetTrack) {
        const asset = getTrackAssets(targetTrack, props.shorts).find((a) => a.key === assetKey);
        if (asset) {
          setStageView(asset.isPairedMotion ? "side" : asset.isStillPair ? "wipe" : "after");
        }
      }
    });
  };

  const handlePaletteSelect = (item: CommandPaletteItem) => {
    setFocusMode(false);
    setDebugGrid(false);
    if (item.kind === "project") {
      switchProject(item.project);
      return;
    }
    if (item.kind === "domain" && item.category) {
      setMediaFilter("all");
      updateUrlState(
        {
          project: item.project,
          view: "compare",
          group: "domain",
          pr: null,
          cat: item.category,
          q: "",
          track: null,
          short: null,
          item: null,
        },
        true,
      );
      return;
    }
    if (item.kind === "pr" && item.prNum) {
      setMediaFilter("all");
      updateUrlState(
        {
          project: item.project,
          view: "compare",
          group: "pr",
          pr: item.prNum,
          cat: "All",
          q: "",
          track: item.trackId ?? null,
          short: null,
          item: null,
        },
        true,
      );
      return;
    }
    if (item.kind === "release") {
      setMediaFilter("all");
      updateUrlState(
        {
          project: item.project,
          view: "compare",
          group: "release",
          pr: null,
          cat: "All",
          q: "",
          track: item.trackId ?? null,
          short: null,
          item: null,
        },
        true,
      );
      return;
    }
    if ((item.kind === "track" || item.kind === "scene") && item.trackId) {
      const targetTrack = props.tracks.find((t) => t.id === item.trackId);
      batch(() => {
        setMediaFilter("all");
        if (targetTrack?.archived) setShowArchived(true);
        updateUrlState(
          {
            project: item.project,
            view: "compare",
            pr: null,
            cat: "All",
            q: "",
            track: item.trackId,
            short: null,
            item: null,
          },
          true,
        );
        setActiveAssetKey(item.assetKey ?? null);
        if (item.assetKey && targetTrack) {
          const asset = getTrackAssets(targetTrack, props.shorts).find(
            (a) => a.key === item.assetKey,
          );
          if (asset) {
            setStageView(asset.isPairedMotion ? "side" : asset.isStillPair ? "wipe" : "after");
          }
        }
      });
      return;
    }
    if (item.kind === "matrix" && item.datasetId) {
      updateUrlState(
        {
          project: item.project,
          view: "matrix",
          ds: item.datasetId,
          scene: item.sceneId ?? null,
          item: null,
        },
        true,
      );
      return;
    }
    if (item.kind === "spell" && item.spellId) {
      updateUrlState(
        {
          project: "enhanced",
          view: "spells",
          spell: item.spellId,
          item: null,
        },
        true,
      );
    }
  };

  const toggleLeftSidebar = () => {
    if (focusMode()) {
      setFocusMode(false);
      if (isLg()) setDesktopLeftOpen(true);
      else setMobileLeftOpen(true);
      return;
    }
    if (isLg()) setDesktopLeftOpen((v) => !v);
    else {
      setMobileRightOpen(false);
      setMobileLeftOpen((v) => !v);
    }
  };

  const toggleRightInspector = () => {
    if (focusMode()) {
      setFocusMode(false);
      if (isXl()) setDesktopRightOpen(true);
      else setMobileRightOpen(true);
      return;
    }
    if (isXl()) setDesktopRightOpen((v) => !v);
    else {
      setMobileLeftOpen(false);
      setMobileRightOpen((v) => !v);
    }
  };

  const toggleFocusMode = () => {
    setFocusMode((prev) => {
      const next = !prev;
      if (next) {
        setMobileLeftOpen(false);
        setMobileRightOpen(false);
      }
      return next;
    });
  };

  const leftSidebarActive = () =>
    !focusMode() && (isLg() ? desktopLeftOpen() : mobileLeftOpen());
  const rightInspectorActive = () =>
    !focusMode() && (isXl() ? desktopRightOpen() : mobileRightOpen());

  // Breadcrumb segments
  const breadcrumbDomain = () => {
    const v = effectiveView();
    if (v === "matrix") return "Matrix";
    if (v === "spells") return "Spells & VFX";
    return activeTrack()?.category ?? "Compare";
  };

  const breadcrumbAsset = () => {
    const v = effectiveView();
    if (v === "matrix") return activeMatrixScene()?.label ?? activeDataset()?.title ?? "";
    if (v === "spells") return activeSpell()?.name ?? "";
    return activeAsset()?.title ?? (activeTrack() ? cleanDisplayTitle(activeTrack()!.title) : "");
  };

  onMount(() => {
    const unsub = subscribeUrlState((next) => setUrlState(next));

    // Zero-config same-origin Studio Server auto-discovery (skip on static GitHub Pages host)
    const isStaticGithubPages =
      typeof window !== "undefined" && window.location.hostname.endsWith(".github.io");
    if (!isStaticGithubPages) {
      void discoverStudioServer("", { autoDetected: true }).then((detected) => {
        if (detected.kind === "connected") {
          updateInputsState((prev) =>
            prev.studioServer.kind === "connected" ? prev : autoWireStudioServer(prev, detected),
          );
        }
      });
    }

    const mqLg = window.matchMedia("(min-width: 1024px)");
    const mqXl = window.matchMedia("(min-width: 1280px)");
    const onMqLg = (e: MediaQueryListEvent) => {
      setIsLg(e.matches);
      if (e.matches) setMobileLeftOpen(false);
    };
    const onMqXl = (e: MediaQueryListEvent) => {
      setIsXl(e.matches);
      if (e.matches) setMobileRightOpen(false);
    };
    mqLg.addEventListener("change", onMqLg);
    mqXl.addEventListener("change", onMqXl);

    const onKeyDown = (event: KeyboardEvent) => {
      // Ctrl+K / Cmd+K opens Command Palette anywhere
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Escape") {
        if (mobileLeftOpen()) {
          event.preventDefault();
          setMobileLeftOpen(false);
          return;
        }
        if (mobileRightOpen()) {
          event.preventDefault();
          setMobileRightOpen(false);
          return;
        }
        if (!document.querySelector('[role="dialog"]') && focusMode()) {
          event.preventDefault();
          setFocusMode(false);
          return;
        }
      }

      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (event.key === "/") {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === "[") {
        event.preventDefault();
        toggleLeftSidebar();
      } else if (event.key === "]") {
        event.preventDefault();
        toggleRightInspector();
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        toggleFocusMode();
      } else if (event.key === "1") {
        event.preventDefault();
        switchView("compare");
      } else if (event.key === "2" && projectDatasets().length > 0) {
        event.preventDefault();
        switchView("matrix");
      } else if (event.key === "3" && projectHasSpells()) {
        event.preventDefault();
        switchView("spells");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      unsub();
      mqLg.removeEventListener("change", onMqLg);
      mqXl.removeEventListener("change", onMqXl);
      window.removeEventListener("keydown", onKeyDown);
    });
  });

  const viewNavOptions = createMemo<SegmentedOption<AppView>[]>(() => {
    const opts: SegmentedOption<AppView>[] = [
      {
        value: "compare",
        label: "Compare",
        title: "Compare tracks and motion (1)",
        icon: () => <SlidersHorizontal class="size-3.5" />,
      },
    ];
    if (projectDatasets().length > 0) {
      opts.push({
        value: "matrix",
        label: "Matrix",
        title: "Compare matrix and aspect ratios (2)",
        icon: () => <Grid3x3 class="size-3.5" />,
      });
    }
    if (projectHasSpells()) {
      opts.push({
        value: "spells",
        label: "Spells",
        title: "Inspect 241 spell effects (3)",
        icon: () => <Sparkles class="size-3.5" />,
      });
    }
    return opts;
  });

  // Reusable Project Selector (@kobalte/core/select, enhanced default)
  const renderProjectSelector = () => (
    <Select<ProjectId>
      options={availableProjects()}
      value={resolvedProject()}
      onChange={(next) => {
        if (next && next !== resolvedProject()) switchProject(next);
      }}
      itemComponent={(itemProps) => (
        <Select.Item
          item={itemProps.item}
          class="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-ink outline-none transition-colors data-[highlighted]:bg-accent/15 data-[highlighted]:text-accent data-[selected]:font-semibold sm:min-h-0"
        >
          <Select.ItemLabel class="whitespace-nowrap">
            {PROJECT_LABELS[itemProps.item.rawValue]}
          </Select.ItemLabel>
          <Select.ItemIndicator>
            <Check class="size-3.5 shrink-0 text-accent" />
          </Select.ItemIndicator>
        </Select.Item>
      )}
    >
      <Select.Trigger
        aria-label="Project selector"
        data-project-selector=""
        class="studio-btn flex h-8 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink shadow-[var(--inset-highlight)] transition-colors hover:border-line-strong hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Select.Value<ProjectId> class="truncate">
          {(state) => PROJECT_LABELS[state.selectedOption()]}
        </Select.Value>
        <Select.Icon class="shrink-0 text-mute">
          <ChevronDown class="size-3.5" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content class="z-50 min-w-[12rem] rounded-xl border border-line-strong bg-panel/98 p-1 shadow-[var(--inset-highlight),0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-md">
          <Select.Listbox class="outline-none" />
        </Select.Content>
      </Select.Portal>
    </Select>
  );

  const sidebarProps = () => ({
    projectSelector: renderProjectSelector(),
    view: effectiveView(),
    hasMatrix: projectDatasets().length > 0,
    hasSpells: projectHasSpells(),
    searchQuery: urlState().q,
    onSearchChange: (q: string) =>
      updateUrlState({ project: resolvedProject(), q }),
    onOpenPalette: () => setPaletteOpen(true),
    mediaFilter: mediaFilter(),
    mediaCounts: mediaCounts(),
    onSelectMediaFilter: (f: MediaFilter) => setMediaFilter(f),
    onSwitchView: switchView,
    groupMode: urlState().group,
    onGroupModeChange: (mode: GroupMode) =>
      updateUrlState({
        project: resolvedProject(),
        view: "compare",
        group: mode,
        pr: mode === "pr" ? urlState().pr : null,
      }),
    activeCat: urlState().cat,
    activePrFilter: urlState().pr,
    onClearFilters: () => {
      setMediaFilter("all");
      updateUrlState({
        project: resolvedProject(),
        view: "compare",
        cat: "All",
        pr: null,
        q: "",
      });
    },
    onSelectPrFilter: (prNum: string | null) =>
      updateUrlState(
        {
          project: resolvedProject(),
          view: "compare",
          group: "pr",
          pr: prNum,
          track: null,
        },
        true,
      ),
    groups: explorerGroups(),
    activeTrackId: activeTrack()?.id ?? null,
    activeAssetKey: activeAsset()?.key ?? null,
    onSelectTrack: selectTrackAndAsset,
    archivedCount: archivedTracks().length,
    showArchived: showArchived(),
    onToggleArchived: () => setShowArchived((v) => !v),
    inputsActiveCount: countActiveInputs(inputsState()),
    liveEngineReady: hasLiveEngineReady(inputsState()),
    streamTelemetryText: formatStreamTelemetry(streamTelemetry()),
    onOpenInputs: () => setInputsDrawerOpen(true),
    datasets: projectDatasets(),
    activeDatasetId: activeDataset()?.id ?? null,
    activeMatrixSceneId: activeMatrixScene()?.id ?? null,
    onSelectMatrix: (datasetId: string, sceneId?: string) =>
      updateUrlState(
        {
          project: resolvedProject(),
          view: "matrix",
          ds: datasetId,
          scene: sceneId ?? null,
        },
        true,
      ),
    spellsManifest: props.spells,
    activeSpellId: activeSpell()?.id ?? null,
    spellElement: spellElement(),
    spellStatus: spellStatus(),
    onSpellElementChange: setSpellElement,
    onSpellStatusChange: setSpellStatus,
    onSelectSpell: (spellId: string) =>
      updateUrlState({ project: "enhanced", view: "spells", spell: spellId }),
  });

  const inspectorProps = () => ({
    project: resolvedProject(),
    view: effectiveView(),
    urlState: urlState(),
    track: activeTrack(),
    trackShorts: projectShorts(),
    asset: activeAsset(),
    stageView: stageView(),
    onStageViewChange: setStageView,
    dataset: activeDataset(),
    matrixScene: activeMatrixScene(),
    comparePairLabel: activeComparePairLabel(),
    matrixAfterSrc: effectiveView() === "matrix" ? activeMatrixPair()?.afterSrc : undefined,
    matrixBeforeSrc: effectiveView() === "matrix" ? activeMatrixPair()?.beforeSrc : undefined,
    spell: activeSpell(),
    mediaInfo: stageMediaInfo(),
    repro: activeRepro(),
    liveMode: liveMode(),
    onRenderLive: () => setLiveMode((v) => !v),
    onOpenLightbox: () => openActiveLightboxFn?.(),
    onSelectDomain: (cat: PreviewCategory) => {
      updateUrlState({
        project: resolvedProject(),
        view: "compare",
        group: "domain",
        pr: null,
        cat,
      });
    },
    onSelectPr: (prNum: string) => {
      if (isLg()) setDesktopLeftOpen(true);
      updateUrlState(
        {
          project: resolvedProject(),
          view: "compare",
          group: "pr",
          pr: prNum,
          cat: "All",
        },
        true,
      );
    },
    onOpenLinkedMatrix: (rel: NonNullable<ShortItem["relatedMatrix"]>) => {
      const targetDs = props.datasets.find((d) => d.id === rel.ds);
      updateUrlState(
        {
          project: targetDs?.project ?? resolvedProject(),
          view: "matrix",
          ds: rel.ds,
          scene: rel.scene,
          a: rel.a ?? null,
          b: rel.b ?? null,
        },
        true,
      );
    },
  });

  return (
    <div class="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Slim 48px Sticky Studio Top Toolbar (wraps cleanly on narrow phones with 0px overflow) */}
      <header class="sticky top-0 z-30 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-line bg-panel/94 px-2 py-1 shadow-[inset_0_-1px_0_var(--line-subtle)] backdrop-blur-md md:h-12 md:flex-nowrap md:py-0 sm:px-3">
        {/* Left: Explorer Toggle + Brand + Interactive Breadcrumb */}
        <div class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <Tooltip label="Toggle Explorer" shortcut="[">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleLeftSidebar}
              aria-pressed={leftSidebarActive()}
              aria-label={leftSidebarActive() ? "Hide Explorer sidebar" : "Show Explorer sidebar"}
            >
              <Show when={leftSidebarActive()} fallback={<PanelLeftOpen class="size-4" />}>
                <PanelLeftClose class="size-4" />
              </Show>
            </Button>
          </Tooltip>

          <button
            type="button"
            onClick={() => switchProject(resolvedProject())}
            class="touch-target inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-left text-xs font-semibold tracking-tight text-ink whitespace-nowrap transition-colors hover:text-accent sm:text-[13px]"
          >
            <span
              class="inline-flex size-5 shrink-0 items-center justify-center rounded-md border border-accent/40 bg-accent/14 font-mono text-[10px] font-bold text-accent"
              aria-hidden="true"
            >
              B3
            </span>
            <span>BOF3 Previews</span>
          </button>

          {/* Interactive Studio Breadcrumb: Project / Domain / Asset */}
          <nav
            aria-label="Workspace breadcrumb"
            class="hidden min-w-0 items-center gap-1 overflow-hidden text-xs text-mute lg:flex"
          >
            <span class="text-line-strong">/</span>
            <button
              type="button"
              onClick={() => switchProject(resolvedProject())}
              class="shrink-0 cursor-pointer truncate rounded-md px-1.5 py-0.5 text-ink/85 transition-colors hover:bg-surface hover:text-accent"
              title="Reset to project overview"
            >
              {PROJECT_LABELS[resolvedProject()]}
            </button>

            <ChevronRight class="size-3 shrink-0 text-mute/60" />
            <button
              type="button"
              onClick={() => {
                if (effectiveView() === "compare" && activeTrack()) {
                  updateUrlState({
                    project: resolvedProject(),
                    view: "compare",
                    group: "domain",
                    pr: null,
                    cat: activeTrack()!.category,
                  });
                } else {
                  switchView(effectiveView());
                }
              }}
              class="max-w-[10rem] shrink-0 cursor-pointer truncate rounded-md px-1.5 py-0.5 transition-colors hover:bg-surface hover:text-ink"
              title={`Filter to ${breadcrumbDomain()}`}
            >
              {breadcrumbDomain()}
            </button>

            <Show when={breadcrumbAsset()}>
              {(assetTitle) => (
                <>
                  <ChevronRight class="size-3 shrink-0 text-mute/60" />
                  <button
                    type="button"
                    onClick={() => openActiveLightboxFn?.()}
                    class="min-w-0 cursor-pointer truncate rounded-md px-1.5 py-0.5 font-medium text-ink transition-colors hover:bg-surface hover:text-accent"
                    title={`${assetTitle()} (click for fullscreen)`}
                  >
                    {assetTitle()}
                  </button>
                </>
              )}
            </Show>
          </nav>
        </div>

        {/* Center: View Mode Switcher (Compare | Matrix | Spells) */}
        <nav class="order-last w-full shrink-0 md:order-none md:w-auto" aria-label="View navigation">
          <SegmentedControl
            options={viewNavOptions()}
            value={effectiveView()}
            onChange={switchView}
            ariaLabel="Workspace view"
            size="sm"
            tone="accent"
            responsiveFullWidth
          />
        </nav>

        {/* Right: Command Palette, Inputs, Focus Mode (F), Inspector (]), Share, Theme */}
        <div class="flex shrink-0 items-center gap-1">
          <Tooltip label="Command Palette" shortcut="Ctrl+K">
            <Button
              variant="ghost"
              size="sm"
              class="px-2"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Command Palette"
            >
              <Search class="size-3.5" />
              <Kbd class="max-xl:hidden">Ctrl+K</Kbd>
            </Button>
          </Tooltip>

          <Tooltip label="Studio Inputs & Live Runtime">
            <Button
              variant="ghost"
              size="sm"
              class="hidden px-2 sm:inline-flex"
              onClick={() => setInputsDrawerOpen(true)}
              aria-pressed={inputsDrawerOpen() || hasLiveEngineReady(inputsState())}
              aria-label="Open Studio Inputs"
            >
              <HardDrive class="size-3.5" />
              <span class="max-md:hidden">Inputs</span>
              <Show when={countActiveInputs(inputsState()) > 0}>
                <Badge
                  variant={hasLiveEngineReady(inputsState()) ? "success" : "accent"}
                  size="xs"
                  pill
                  class="px-1.5"
                >
                  {countActiveInputs(inputsState())}
                </Badge>
              </Show>
            </Button>
          </Tooltip>

          <Tooltip label={focusMode() ? "Exit Focus Mode" : "Focus Mode"} shortcut="F">
            <Button
              variant="ghost"
              size="sm"
              class="hidden px-2 md:inline-flex"
              onClick={toggleFocusMode}
              aria-pressed={focusMode()}
              aria-label={focusMode() ? "Exit Focus Mode" : "Enter Focus Mode"}
            >
              <Show when={focusMode()} fallback={<Maximize2 class="size-3.5" />}>
                <Minimize2 class="size-3.5" />
              </Show>
              <span class="max-lg:hidden">{focusMode() ? "Exit Focus" : "Focus"}</span>
            </Button>
          </Tooltip>

          <Tooltip label="Toggle Inspector" shortcut="]">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleRightInspector}
              aria-pressed={rightInspectorActive()}
              aria-label={rightInspectorActive() ? "Hide Inspector panel" : "Show Inspector panel"}
            >
              <Show when={rightInspectorActive()} fallback={<PanelRightOpen class="size-4" />}>
                <PanelRightClose class="size-4" />
              </Show>
            </Button>
          </Tooltip>

          <ShareMenu compact={true} payload={toolbarSharePayload()} />

          <Tooltip label={`Theme: ${THEME_LABEL[themeMode()]}`}>
            <Button
              variant="ghost"
              size="icon"
              onClick={cycleTheme}
              aria-label={`Cycle theme (current: ${THEME_LABEL[themeMode()]})`}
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
            </Button>
          </Tooltip>
        </div>
      </header>

      {/* Main 3-Pane Studio Workbench Body */}
      <div class="relative flex min-h-0 flex-1">
        {/* Docked Left Studio Explorer Sidebar (Desktop >= 1024px) */}
        <Show when={!focusMode() && isLg() && desktopLeftOpen()}>
          <aside
            aria-label="Studio Explorer"
            class="sticky top-12 hidden h-[calc(100dvh-3rem)] w-[268px] shrink-0 border-r border-line lg:block"
          >
            <StudioSidebar {...sidebarProps()} />
          </aside>
        </Show>

        {/* Slide-Over Left Studio Explorer Drawer (< 1024px Mobile/Tablet) */}
        <Show when={!focusMode() && !isLg() && mobileLeftOpen()}>
          <div class="fixed inset-0 z-40 flex lg:hidden">
            <div
              class="fixed inset-0 bg-black/65 backdrop-blur-xs"
              onClick={() => setMobileLeftOpen(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-label="Studio Explorer"
              class="relative z-10 h-full w-[min(86vw,292px)] max-w-full border-r border-line shadow-2xl"
            >
              <StudioSidebar
                {...sidebarProps()}
                onCloseDrawer={() => setMobileLeftOpen(false)}
              />
            </aside>
          </div>
        </Show>

        {/* Central Cinema Comparison Viewport OR Live Realtime Engine Canvas */}
        <main id="content" class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
          <Show
            when={!liveMode()}
            fallback={
              <Suspense
                fallback={
                  <div class="flex flex-1 items-center justify-center p-8 text-xs text-mute">
                    Loading live engine viewport...
                  </div>
                }
              >
                <LiveEngineViewport
                  inputs={inputsState()}
                  streamHost={streamHost}
                  telemetry={streamTelemetry()}
                  stagePayload={activeStagePayload()}
                  onTelemetryChange={setStreamTelemetry}
                  onOpenInputs={() => setInputsDrawerOpen(true)}
                  onExitLive={() => setLiveMode(false)}
                />
              </Suspense>
            }
          >
            <Switch>
              <Match when={effectiveView() === "compare"}>
                <TracksView
                  project={resolvedProject()}
                  allTracks={props.tracks}
                  activeTrack={activeTrack()}
                  shorts={projectShorts()}
                  activeAssetKey={activeAsset()?.key ?? null}
                  onSelectAssetKey={(key) => {
                    setActiveAssetKey(key);
                    const asset = activeTrackAssets().find((a) => a.key === key);
                    if (asset) {
                      setStageView(
                        asset.isPairedMotion ? "side" : asset.isStillPair ? "wipe" : "after",
                      );
                    }
                  }}
                  stageView={stageView()}
                  onStageViewChange={setStageView}
                  onMediaInfo={setStageMediaInfo}
                  debugGrid={debugGrid()}
                  onToggleDebugGrid={() => setDebugGrid((v) => !v)}
                  onRenderLive={() => setLiveMode(true)}
                  onRegisterOpenLightbox={(fn) => {
                    openActiveLightboxFn = fn;
                  }}
                  onResetFilters={() => {
                    setMediaFilter("all");
                    updateUrlState({
                      project: resolvedProject(),
                      view: "compare",
                      cat: "All",
                      pr: null,
                      q: "",
                      track: null,
                    });
                  }}
                  urlState={urlState()}
                  onUpdateUrl={updateUrlState}
                />
              </Match>

              <Match when={effectiveView() === "matrix"}>
                <Suspense
                  fallback={
                    <div class="flex flex-1 items-center justify-center p-8 text-xs text-mute">
                      Loading Matrix view...
                    </div>
                  }
                >
                  <MatrixView
                    datasets={projectDatasets()}
                    urlState={urlState()}
                    onUpdateUrl={updateUrlState}
                    onMediaInfo={setStageMediaInfo}
                    onRenderLive={() => setLiveMode(true)}
                    onRegisterOpenLightbox={(fn) => {
                      openActiveLightboxFn = fn;
                    }}
                  />
                </Suspense>
              </Match>

              <Match when={effectiveView() === "spells" && props.spells}>
                <Suspense
                  fallback={
                    <div class="flex flex-1 items-center justify-center p-8 text-xs text-mute">
                      Loading Spells Explorer...
                    </div>
                  }
                >
                  <SpellsExplorer
                    manifest={props.spells!}
                    selectedSpellId={urlState().spell}
                    searchQuery={urlState().q}
                    element={spellElement()}
                    status={spellStatus()}
                    onSelectSpell={(spellId) =>
                      updateUrlState({
                        project: "enhanced",
                        view: "spells",
                        spell: spellId,
                      })
                    }
                    onOpenLightbox={(entry, mode) => setSpellLightbox({ entry, mode })}
                    onMediaInfo={setStageMediaInfo}
                    onRenderLive={() => setLiveMode(true)}
                    onRegisterOpenLightbox={(fn) => {
                      openActiveLightboxFn = fn;
                    }}
                  />
                </Suspense>
              </Match>
            </Switch>
          </Show>

          {/* Calm Minimal Studio Footer inside viewport column */}
          <footer class="mt-auto border-t border-line/70 bg-panel/45 px-4 py-2.5 text-[11px] text-mute">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p>Captured straight from the game engine. Not affiliated with Capcom.</p>
              <nav class="flex flex-wrap gap-x-4 gap-y-1" aria-label="Project links">
                <For each={FOOTER_LINKS}>
                  {(link) => (
                    <a class="text-ink/90 hover:text-accent hover:underline" href={link.href}>
                      {link.label}
                    </a>
                  )}
                </For>
              </nav>
            </div>
          </footer>
        </main>

        {/* Docked Right Studio Inspector (Desktop >= 1280px) */}
        <Show when={!focusMode() && isXl() && desktopRightOpen()}>
          <aside
            aria-label="Studio Inspector"
            class="sticky top-12 hidden h-[calc(100dvh-3rem)] w-[272px] shrink-0 border-l border-line xl:block"
          >
            <StudioInspector {...inspectorProps()} />
          </aside>
        </Show>

        {/* Slide-Over Right Studio Inspector Drawer (< 1280px when opened on demand) */}
        <Show when={!focusMode() && !isXl() && mobileRightOpen()}>
          <div class="fixed inset-0 z-40 flex justify-end xl:hidden">
            <div
              class="fixed inset-0 bg-black/65 backdrop-blur-xs"
              onClick={() => setMobileRightOpen(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-label="Studio Inspector"
              class="relative z-10 h-full w-[min(88vw,300px)] max-w-full border-l border-line shadow-2xl"
            >
              <StudioInspector
                {...inspectorProps()}
                onCloseDrawer={() => setMobileRightOpen(false)}
              />
            </aside>
          </div>
        </Show>
      </div>

      {/* Command Palette (Ctrl+K / Cmd+K / /) */}
      <Show when={paletteOpen()}>
        <Suspense>
          <CommandPalette
            open={paletteOpen()}
            items={paletteItems()}
            onClose={() => setPaletteOpen(false)}
            onSelect={handlePaletteSelect}
          />
        </Suspense>
      </Show>

      {/* Studio Inputs Drawer (Engine, Zero-Copy Disc, Mods & Saves) */}
      <Show when={inputsDrawerOpen()}>
        <Suspense>
          <StudioInputsDrawer
            open={inputsDrawerOpen()}
            state={inputsState()}
            telemetry={streamTelemetry()}
            onClose={() => setInputsDrawerOpen(false)}
            onUpdateState={updateInputsState}
            onResetAll={resetInputsState}
          />
        </Suspense>
      </Show>

      {/* Spell Lightbox when opened from Spells tab */}
      <Show when={spellLightbox()}>
        {(target) => (
          <Suspense>
            <LightboxModal
              track={{
                id: "spell-vfx",
                project: "enhanced",
                title: "Spells & VFX",
                category: "Spells & VFX",
                entries: [target().entry],
              }}
              entry={target().entry}
              mode={target().mode}
              pairId={null}
              split={50}
              pixel={true}
              initialTime={null}
              onClose={() => setSpellLightbox(null)}
              onNavigate={() => {}}
              onChangeMode={(mode) =>
                setSpellLightbox((prev) => (prev ? { ...prev, mode } : null))
              }
              onChangePair={() => {}}
              onChangeSplit={() => {}}
              onTogglePixel={() => {}}
              onCopyExactLink={() =>
                void copyToClipboard(
                  buildShareUrl(window.location.href, {
                    project: "enhanced",
                    view: "spells",
                    spell: urlState().spell,
                  }),
                  "Studio link copied",
                )
              }
              onCopyRawUrl={(src) =>
                void copyToClipboard(
                  resolveAbsoluteAssetUrl(window.location.href, src),
                  "Image URL copied",
                )
              }
            />
          </Suspense>
        )}
      </Show>

      <ToastHost />
    </div>
  );
}
