import {
  CATEGORIES,
  type PreviewCategory,
  type ProjectId,
} from "./model.ts";
import {
  DEFAULT_PROJECT,
  inferProjectForDatasetId,
  inferProjectForTrackId,
  isKnownProject,
  isProjectExclusiveTracks,
} from "./siteConfig.ts";

export const APP_VIEWS = ["compare", "matrix", "spells", "studio"] as const;
export type AppView = (typeof APP_VIEWS)[number];

export const MATRIX_LAYOUTS = ["slider", "grid"] as const;
export type MatrixLayout = (typeof MATRIX_LAYOUTS)[number];

export const VIEW_MODES = ["slider", "side", "toggle", "onion", "diff", "zoom", "fade", "vwipe", "triple", "blink", "before", "after", "loop"] as const;
export type FadeAlgorithm = "optical" | "oklab" | "feathered";
export type ViewMode = (typeof VIEW_MODES)[number];

export const EXPLORER_GROUPS = ["domain", "pr", "release", "assets", "timeline"] as const;
export type ExplorerGroupMode = (typeof EXPLORER_GROUPS)[number];

const APP_VIEW_SET = new Set<string>(APP_VIEWS);
const MATRIX_LAYOUT_SET = new Set<string>(MATRIX_LAYOUTS);
const VIEW_MODE_SET = new Set<string>(VIEW_MODES);
const EXPLORER_GROUP_SET = new Set<string>(EXPLORER_GROUPS);
const CATEGORY_SET = new Set<string>(CATEGORIES);

export interface UrlState {
  project: ProjectId;
  view: AppView;
  group: ExplorerGroupMode;
  pr: string | null;
  short: string | null;
  ds: string | null;
  scene: string | null;
  a: string | null;
  b: string | null;
  scale: string | null;
  layout: MatrixLayout;
  multi: string[];
  cat: PreviewCategory;
  q: string;
  track: string | null;
  spell: string | null;
  focus: boolean;
  item: string | null;
  mode: ViewMode;
  fadeAlgo: FadeAlgorithm;
  fadePos: number;
  pair: string | null;
  split: number;
  t: number | null;
  pixel: boolean;
  tab: string | null;
  play: boolean;
}

export const DEFAULT_URL_STATE: UrlState = {
  project: DEFAULT_PROJECT,
  view: "compare",
  group: "domain",
  pr: null,
  short: null,
  ds: null,
  scene: null,
  a: null,
  b: null,
  scale: null,
  layout: "slider",
  multi: [],
  cat: "All",
  q: "",
  track: null,
  spell: null,
  focus: false,
  item: null,
  mode: "slider",
  fadeAlgo: "optical",
  fadePos: 0,
  pair: null,
  split: 50,
  t: null,
  pixel: false,
  tab: null,
  play: false,
};

export interface ItemRef {
  trackId: string;
  entryId: string;
}

export function clampSplit(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function parseItemRef(raw: string | null): ItemRef | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const slash = trimmed.indexOf("/");
  if (slash <= 0 || slash === trimmed.length - 1) return null;
  return {
    trackId: trimmed.slice(0, slash),
    entryId: trimmed.slice(slash + 1),
  };
}

export function formatItemRef(trackId: string, entryId: string): string {
  return `${trackId}/${entryId}`;
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

/**
 * Cleanly transitions URL state to a target project, clearing every project-scoped
 * track, item, short, matrix, spell, and filter parameter so no cross-project state leaks.
 */
export function switchProjectUrlState(prev: UrlState, nextProject: ProjectId): UrlState {
  return {
    ...prev,
    project: nextProject,
    view: "compare",
    group: "domain",
    pr: null,
    short: null,
    ds: null,
    scene: null,
    a: null,
    b: null,
    scale: null,
    multi: [],
    cat: "All",
    q: "",
    track: null,
    spell: null,
    focus: false,
    item: null,
    pair: null,
    t: null,
    tab: null,
    play: false,
  };
}

function isTrackCompatibleWithExplicitProject(trackId: string, project: ProjectId): boolean {
  const known = inferProjectForTrackId(trackId);
  if (known !== null) return known === project;
  if (isProjectExclusiveTracks(project)) return false;
  return true;
}

function inferProjectFromParams(
  explicit: string | null,
  track: string | null,
  itemTrackId: string | null,
  short: string | null,
  ds: string | null,
): ProjectId {
  if (isKnownProject(explicit)) return explicit;
  const fromTrack =
    inferProjectForTrackId(track) ??
    inferProjectForTrackId(itemTrackId) ??
    inferProjectForTrackId(short);
  if (fromTrack) return fromTrack;
  const fromDs = inferProjectForDatasetId(ds);
  if (fromDs) return fromDs;
  return DEFAULT_PROJECT;
}

interface ParsedPathRoute {
  view?: AppView;
  track?: string;
  tab?: string;
  play?: boolean;
}

function parseCleanPathRoute(pathname: string): ParsedPathRoute {
  if (!pathname) return {};
  const clean = pathname.replace(/\/index\.html$/i, "").replace(/\/+$/, "");
  const trackMatch = /(?:^|\/)p\/([^/]+)$/.exec(clean);
  if (trackMatch?.[1]) {
    try {
      return { view: "compare", track: decodeURIComponent(trackMatch[1]) };
    } catch {
      return { view: "compare", track: trackMatch[1] };
    }
  }
  const studioMatch = /(?:^|\/)studio\/([^/]+)$/.exec(clean);
  if (studioMatch?.[1]) {
    try {
      return { view: "studio", tab: decodeURIComponent(studioMatch[1]) };
    } catch {
      return { view: "studio", tab: studioMatch[1] };
    }
  }
  if (/(?:^|\/)studio$/.test(clean)) {
    return { view: "studio", tab: "overview" };
  }
  if (/(?:^|\/)play$/.test(clean)) {
    return { view: "compare", play: true };
  }
  return {};
}

export function stripCanonicalRouteFromPathname(pathname: string): string {
  const clean = pathname.replace(/\/index\.html$/i, "");
  const stripped = clean
    .replace(/\/p\/[^/]+\/?$/, "/")
    .replace(/\/studio\/[^/]+\/?$/, "/")
    .replace(/\/studio\/?$/, "/")
    .replace(/\/play\/?$/, "/");
  return stripped.endsWith("/") ? stripped : `${stripped}/`;
}

function parseComparisonMode(params: URLSearchParams) {
  const algorithm = params.get("fadeAlgo");
  const rawMode = params.get("mode");
  const mode: ViewMode = rawMode && VIEW_MODE_SET.has(rawMode) ? (rawMode as ViewMode) : "slider";

  return {
    mode,
    fadeAlgo: mode === "fade" && (algorithm === "oklab" || algorithm === "feathered") ? algorithm : "optical",
    fadePos: mode === "fade" ? clampFade(Number(params.get("fadePos"))) : 0,
  } as const;
}

export function parseUrlState(search: string, hash = "", pathname = ""): UrlState {
  const params = new URLSearchParams(search);
  const pathRoute = parseCleanPathRoute(pathname);

  const rawCat = params.get("cat");
  const rawDomain = params.get("domain")?.toLowerCase();
  const cat: PreviewCategory =
    rawDomain === "spells"
      ? "Spells & VFX"
      : rawCat && CATEGORY_SET.has(rawCat)
        ? (rawCat as PreviewCategory)
        : "All";

  const q = params.get("q") ?? "";

  const rawTrack = params.get("track")?.trim() || null;
  const cleanHash = hash.replace(/^#/, "").trim() || null;
  let track = rawTrack ?? pathRoute.track ?? cleanHash;
  const spell = params.get("spell")?.trim() || null;

  const rawFocus = params.get("focus");
  const focus = rawFocus === "1" || rawFocus === "true";

  const shot = params.get("shot")?.trim();
  const rawItem = params.get("item")?.trim() || (track && shot ? formatItemRef(track, shot) : null);
  let item = parseItemRef(rawItem) ? rawItem : null;

  const pair = params.get("pair")?.trim() || null;

  const rawSplit = params.get("split");
  const split = rawSplit !== null && rawSplit.trim() !== "" ? clampSplit(Number(rawSplit)) : 50;

  const rawT = params.get("t");
  let t: number | null = null;
  if (rawT !== null && rawT.trim() !== "") {
    const parsedT = Number(rawT);
    if (Number.isFinite(parsedT) && parsedT >= 0) {
      t = Math.round(parsedT * 10) / 10;
    }
  }

  const rawPixel = params.get("pixel");
  const pixel = rawPixel === "1" || rawPixel === "true";
  const tab = params.get("tab")?.trim() || pathRoute.tab || null;
  const rawPlay = params.get("play");
  const play = pathRoute.play === true || rawPlay === "1" || rawPlay === "true";

  const rawPr = params.get("pr")?.trim().replace(/^#/, "") || null;
  const rawGroup = params.get("group")?.trim().toLowerCase();
  const group: ExplorerGroupMode =
    rawGroup && EXPLORER_GROUP_SET.has(rawGroup)
      ? (rawGroup as ExplorerGroupMode)
      : rawPr
        ? "pr"
        : "domain";
  const pr = rawPr;

  let short = params.get("short")?.trim() || null;
  const ds = params.get("ds")?.trim() || null;
  const scene = params.get("scene")?.trim() || null;
  const a = params.get("a")?.trim() || null;
  const b = params.get("b")?.trim() || null;
  const scale = params.get("scale")?.trim() || null;

  const rawLayout = params.get("layout");
  const layout: MatrixLayout =
    rawLayout && MATRIX_LAYOUT_SET.has(rawLayout) ? (rawLayout as MatrixLayout) : "slider";

  const rawMulti = params.get("multi")?.trim() ?? "";
  const multi = rawMulti ? rawMulti.split(",").map((s) => s.trim()).filter(Boolean) : [];

  const explicitProject = params.get("project");
  const itemRef = parseItemRef(item);
  const project = inferProjectFromParams(explicitProject, track, itemRef?.trackId ?? null, short, ds);

  // Sanitize cross-project & cross-track mismatches
  if (isKnownProject(explicitProject)) {
    if (track && !isTrackCompatibleWithExplicitProject(track, project)) {
      track = null;
    }
    if (itemRef && !isTrackCompatibleWithExplicitProject(itemRef.trackId, project)) {
      item = null;
    }
    if (short && !isTrackCompatibleWithExplicitProject(short, project)) {
      short = null;
    }
  }
  if (track && item) {
    const parsed = parseItemRef(item);
    if (parsed && parsed.trackId !== track) {
      item = null;
    }
  }

  const rawView = params.get("view");
  let view: AppView;
  if (rawView && APP_VIEW_SET.has(rawView)) {
    view = rawView as AppView;
  } else if (pathRoute.view) {
    view = pathRoute.view;
  } else if (rawView === "shorts" || rawView === "tracks") {
    view = spell || rawDomain === "spells" ? "spells" : "compare";
  } else if (spell || rawDomain === "spells") {
    view = "spells";
  } else if (ds || scene || a || b) {
    view = "matrix";
  } else {
    view = "compare";
  }

  return {
    project,
    view,
    group,
    pr,
    short,
    ds,
    scene,
    a,
    b,
    scale,
    layout,
    multi,
    cat,
    q,
    track,
    spell,
    focus,
    item,
    ...parseComparisonMode(params),
    pair,
    split,
    t,
    pixel,
    tab,
    play,
  };
}

function setStudioSelection(params: URLSearchParams, state: UrlState) {
  if (state.tab !== "engine" || !state.track) return;
  params.set("track", state.track);
  if (state.item) params.set("item", state.item);
}

function clampFade(value: number): number {
  return Number.isFinite(value) ? Math.min(2, Math.max(0, value)) : 0;
}

function setComparison(params: URLSearchParams, state: UrlState) {
  if (state.short) params.set("short", state.short);
  if (state.focus && state.track) params.set("focus", "1");
  if (state.item) params.set("item", state.item);
  if (state.mode !== "slider") params.set("mode", state.mode);
  if (state.mode === "fade") {
    params.set("fadeAlgo", state.fadeAlgo);
    params.set("fadePos", String(clampFade(state.fadePos)));
  }
  if (state.pair) params.set("pair", state.pair);
  const split = clampSplit(state.split);
  if (split !== 50) params.set("split", String(split));
  if (state.t !== null && Number.isFinite(state.t) && state.t > 0) {
    params.set("t", String(Math.round(state.t * 10) / 10));
  }
  if (state.pixel) params.set("pixel", "1");
}

function setMatrixSelection(params: URLSearchParams, state: UrlState) {
  if (state.ds) params.set("ds", state.ds);
  if (state.scene) params.set("scene", state.scene);
  if (state.layout !== "slider") params.set("layout", state.layout);
  if (state.layout === "grid") {
    if (state.multi.length > 0) params.set("multi", state.multi.join(","));
  } else {
    if (state.a) params.set("a", state.a);
    if (state.b) params.set("b", state.b);
    const split = clampSplit(state.split);
    if (split !== 50) params.set("split", String(split));
  }
  if (state.scale && state.scale !== "1x") params.set("scale", state.scale);
  if (state.pixel) params.set("pixel", "1");
}

function setSpellsSelection(params: URLSearchParams, state: UrlState) {
  if (state.spell) params.set("spell", state.spell);
  if (state.item) params.set("item", state.item);
  if (state.mode !== "slider") params.set("mode", state.mode);
  if (state.pixel) params.set("pixel", "1");
}

function setCompareSelection(params: URLSearchParams, state: UrlState) {
  if (state.group && state.group !== "domain") params.set("group", state.group);
  if (state.pr) params.set("pr", state.pr.replace(/^#/, ""));
  if (state.cat !== "All") params.set("cat", state.cat);
  if (state.q.trim() !== "") params.set("q", state.q.trim());
  if (state.track) params.set("track", state.track);
  setComparison(params, state);
  if (state.play) params.set("play", "1");
}

function selectionParams(state: UrlState): URLSearchParams {
  const params = new URLSearchParams();

  if (state.project !== DEFAULT_PROJECT) params.set("project", state.project);
  if (state.view !== "compare") params.set("view", state.view);
  if (state.play && state.view !== "compare") params.set("play", "1");

  if (state.view === "matrix") {
    setMatrixSelection(params, state);
  } else if (state.view === "spells") {
    setSpellsSelection(params, state);
  } else if (state.view === "studio") {
    setStudioSelection(params, state);
    if (state.tab && state.tab !== "overview") params.set("tab", state.tab);
  } else {
    setCompareSelection(params, state);
  }

  return params;
}

export function serializeUrlState(partial: Partial<UrlState>): string {
  const qs = selectionParams({ ...DEFAULT_URL_STATE, ...partial }).toString();
  return qs ? `?${qs}` : "";
}

export function buildShareUrl(baseHref: string, state: Partial<UrlState>): string {
  const url = new URL(baseHref);
  url.pathname = stripCanonicalRouteFromPathname(url.pathname);
  url.search = serializeUrlState(state);
  url.hash = "";
  return url.toString();
}

/**
 * Produces clean pre-rendered landing URLs (`/p/<slug>/`, `/studio/<tab>/`, `/play/`)
 * so shared links get per-track OpenGraph covers instead of query soup.
 */
export function buildCanonicalShareUrl(baseHref: string, partial: Partial<UrlState>): string {
  const state: UrlState = { ...DEFAULT_URL_STATE, ...partial };
  const url = new URL(baseHref);
  const rootPath = stripCanonicalRouteFromPathname(url.pathname);
  url.hash = "";

  if (state.play) {
    url.pathname = `${rootPath}play/`;
    url.search = "";
    return url.toString();
  }

  if (state.view === "studio") {
    const tab = (state.tab || "overview").replace(/[^a-z0-9_-]/gi, "");
    url.pathname = `${rootPath}studio/${encodeURIComponent(tab || "overview")}/`;
    url.search = "";
    setStudioSelection(url.searchParams, state);
    return url.toString();
  }

  if (
    state.view === "compare" &&
    state.track &&
    !state.q.trim() &&
    state.cat === "All" &&
    !state.pr
  ) {
    url.pathname = `${rootPath}p/${encodeURIComponent(state.track)}/`;
    const params = new URLSearchParams();
    if (state.group === "timeline") params.set("group", state.group);
    setComparison(params, state);
    url.search = params.toString();
    return url.toString();
  }

  return buildShareUrl(baseHref, state);
}

export function resolveAbsoluteAssetUrl(baseHref: string, assetPath: string): string {
  try {
    return new URL(assetPath, baseHref).toString();
  } catch {
    return assetPath;
  }
}

export function readWindowUrlState(): UrlState {
  try {
    return parseUrlState(window.location.search, window.location.hash, window.location.pathname);
  } catch {
    return { ...DEFAULT_URL_STATE };
  }
}

export function writeWindowUrlState(state: UrlState, push = false): void {
  try {
    const nextUrl = buildShareUrl(window.location.href, state);
    if (nextUrl === window.location.href) return;
    if (push) {
      window.history.pushState(null, "", nextUrl);
    } else {
      window.history.replaceState(null, "", nextUrl);
    }
  } catch {
    /* ignore history restriction in sandboxed environments */
  }
}

export function subscribeUrlState(listener: (state: UrlState) => void): () => void {
  const onChange = () => listener(readWindowUrlState());
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
}
