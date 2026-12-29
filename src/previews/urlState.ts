import Fuse from "fuse.js";
import {
  CATEGORIES,
  type PreviewCategory,
  type PreviewEntry,
  type PreviewTrack,
  type ProjectId,
  PROJECTS,
} from "./model.ts";

export const APP_VIEWS = ["compare", "matrix", "spells"] as const;
export type AppView = (typeof APP_VIEWS)[number];

export const MATRIX_LAYOUTS = ["slider", "grid"] as const;
export type MatrixLayout = (typeof MATRIX_LAYOUTS)[number];

export const VIEW_MODES = ["slider", "side", "toggle", "onion", "diff", "zoom"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const EXPLORER_GROUPS = ["domain", "pr", "release", "assets"] as const;
export type ExplorerGroupMode = (typeof EXPLORER_GROUPS)[number];

const APP_VIEW_SET = new Set<string>(APP_VIEWS);
const PROJECT_SET = new Set<string>(PROJECTS);
const MATRIX_LAYOUT_SET = new Set<string>(MATRIX_LAYOUTS);
const VIEW_MODE_SET = new Set<string>(VIEW_MODES);
const EXPLORER_GROUP_SET = new Set<string>(EXPLORER_GROUPS);
const CATEGORY_SET = new Set<string>(CATEGORIES);

export interface UrlState {
  project: ProjectId;
  view: AppView;
  // Studio Explorer grouping & PR deep-link
  group: ExplorerGroupMode;
  pr: string | null;
  // Legacy short deep-link parameter (auto-resolved to owning track/project)
  short: string | null;
  // Matrix view params
  ds: string | null;
  scene: string | null;
  a: string | null;
  b: string | null;
  scale: string | null;
  layout: MatrixLayout;
  multi: string[];
  // Compare & Spells view params
  cat: PreviewCategory;
  q: string;
  track: string | null;
  spell: string | null;
  focus: boolean;
  item: string | null;
  mode: ViewMode;
  pair: string | null;
  split: number;
  t: number | null;
  pixel: boolean;
}

export const DEFAULT_URL_STATE: UrlState = {
  project: "enhanced",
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
  pair: null,
  split: 50,
  t: null,
  pixel: false,
};

export interface ItemRef {
  trackId: string;
  entryId: string;
  renderIndex?: number;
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
  const trackId = trimmed.slice(0, slash);
  const rest = trimmed.slice(slash + 1);
  const renderMarker = ":render:";
  const renderIdxPos = rest.indexOf(renderMarker);
  if (renderIdxPos > 0) {
    const entryId = rest.slice(0, renderIdxPos);
    const idx = Number.parseInt(rest.slice(renderIdxPos + renderMarker.length), 10);
    if (Number.isInteger(idx) && idx >= 0) {
      return { trackId, entryId, renderIndex: idx };
    }
  }
  return { trackId, entryId: rest };
}

export function formatItemRef(trackId: string, entryId: string, renderIndex?: number): string {
  if (renderIndex !== undefined && Number.isInteger(renderIndex) && renderIndex >= 0) {
    return `${trackId}/${entryId}:render:${renderIndex}`;
  }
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

function inferProjectFromParams(
  explicit: string | null,
  track: string | null,
  short: string | null,
  ds: string | null,
): ProjectId {
  if (explicit && PROJECT_SET.has(explicit)) return explicit as ProjectId;
  if (track === "openbof3-v130-craft-feel" || short === "openbof3-v130-craft-feel") {
    return "openbof3";
  }
  if (track === "modern-assets" || short === "wave4-materials" || ds === "wave4") {
    return "assets";
  }
  return "enhanced";
}

export function parseUrlState(search: string, hash = ""): UrlState {
  const params = new URLSearchParams(search);

  const rawCat = params.get("cat");
  const rawDomain = params.get("domain")?.toLowerCase();
  const cat: PreviewCategory = rawDomain === "spells"
    ? "Spells & VFX"
    : rawCat && CATEGORY_SET.has(rawCat)
      ? (rawCat as PreviewCategory)
      : "All";

  const q = params.get("q") ?? "";

  const rawTrack = params.get("track")?.trim() || null;
  const cleanHash = hash.replace(/^#/, "").trim() || null;
  const track = rawTrack ?? cleanHash;
  const spell = params.get("spell")?.trim() || null;

  const rawFocus = params.get("focus");
  const focus = rawFocus === "1" || rawFocus === "true";

  const rawItem = params.get("item")?.trim() || null;
  const item = parseItemRef(rawItem) ? rawItem : null;

  const rawMode = params.get("mode");
  const mode: ViewMode = rawMode && VIEW_MODE_SET.has(rawMode) ? (rawMode as ViewMode) : "slider";

  const pair = params.get("pair")?.trim() || null;

  const rawSplit = params.get("split");
  const split = rawSplit !== null && rawSplit.trim() !== ""
    ? clampSplit(Number(rawSplit))
    : 50;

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

  const rawPr = params.get("pr")?.trim().replace(/^#/, "") || null;
  const rawGroup = params.get("group")?.trim().toLowerCase();
  const group: ExplorerGroupMode = rawGroup && EXPLORER_GROUP_SET.has(rawGroup)
    ? (rawGroup as ExplorerGroupMode)
    : rawPr
      ? "pr"
      : "domain";
  const pr = rawPr;

  const short = params.get("short")?.trim() || null;
  const ds = params.get("ds")?.trim() || null;
  const scene = params.get("scene")?.trim() || null;
  const a = params.get("a")?.trim() || null;
  const b = params.get("b")?.trim() || null;
  const scale = params.get("scale")?.trim() || null;

  const rawLayout = params.get("layout");
  const layout: MatrixLayout = rawLayout && MATRIX_LAYOUT_SET.has(rawLayout)
    ? (rawLayout as MatrixLayout)
    : "slider";

  const rawMulti = params.get("multi")?.trim() ?? "";
  const multi = rawMulti
    ? rawMulti.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  const project = inferProjectFromParams(params.get("project"), track, short, ds);

  // Determine view with 100% backwards-compatibility for legacy ?view=shorts / ?view=tracks / ?ds= / ?spell=
  const rawView = params.get("view");
  let view: AppView;
  if (rawView && APP_VIEW_SET.has(rawView)) {
    view = rawView as AppView;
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
    mode,
    pair,
    split,
    t,
    pixel,
  };
}

export function serializeUrlState(partial: Partial<UrlState>): string {
  const state: UrlState = { ...DEFAULT_URL_STATE, ...partial };
  const params = new URLSearchParams();

  if (state.project !== "enhanced") params.set("project", state.project);
  if (state.view !== "compare") params.set("view", state.view);

  if (state.view === "matrix") {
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
  } else if (state.view === "spells") {
    if (state.spell) params.set("spell", state.spell);
    if (state.item) params.set("item", state.item);
    if (state.mode !== "slider") params.set("mode", state.mode);
    if (state.pixel) params.set("pixel", "1");
  } else {
    // compare view
    if (state.group && state.group !== "domain") params.set("group", state.group);
    if (state.pr) params.set("pr", state.pr.replace(/^#/, ""));
    if (state.cat !== "All") params.set("cat", state.cat);
    if (state.q.trim() !== "") params.set("q", state.q.trim());
    if (state.track) params.set("track", state.track);
    if (state.short) params.set("short", state.short);
    if (state.focus && state.track) params.set("focus", "1");
    if (state.item) params.set("item", state.item);
    if (state.mode !== "slider") params.set("mode", state.mode);
    if (state.pair) params.set("pair", state.pair);
    const split = clampSplit(state.split);
    if (split !== 50) params.set("split", String(split));
    if (state.t !== null && Number.isFinite(state.t) && state.t > 0) {
      params.set("t", String(Math.round(state.t * 10) / 10));
    }
    if (state.pixel) params.set("pixel", "1");
  }

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function buildShareUrl(baseHref: string, state: Partial<UrlState>): string {
  const url = new URL(baseHref);
  url.search = serializeUrlState(state);
  url.hash = "";
  return url.toString();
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
    return parseUrlState(window.location.search, window.location.hash);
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

interface SearchableEntry {
  trackId: string;
  trackPr: string;
  trackTitle: string;
  trackSummary: string;
  entryId: string;
  title: string;
  category: string;
  scene: string;
  preset: string;
  metricsText: string;
  settingsText: string;
  entry: PreviewEntry;
}

export function searchTracks(tracks: PreviewTrack[], query: string): PreviewTrack[] {
  const trimmed = query.trim();
  if (!trimmed) return tracks;

  const docs: SearchableEntry[] = [];
  for (const track of tracks) {
    for (const entry of track.entries) {
      docs.push({
        trackId: track.id,
        trackPr: track.pr ?? "",
        trackTitle: track.title,
        trackSummary: track.summary ?? "",
        entryId: entry.id,
        title: entry.title,
        category: entry.category,
        scene: entry.scene ?? "",
        preset: entry.preset ?? "",
        metricsText: entry.metrics.map((m) => `${m.label} ${m.value}`).join(" "),
        settingsText: entry.settings.map((s) => `${s.label} ${s.value}`).join(" "),
        entry,
      });
    }
  }

  const fuse = new Fuse(docs, {
    keys: [
      { name: "trackPr", weight: 2.6 },
      { name: "title", weight: 2.2 },
      { name: "trackTitle", weight: 2.0 },
      { name: "scene", weight: 1.8 },
      { name: "preset", weight: 1.4 },
      { name: "category", weight: 1.3 },
      { name: "trackId", weight: 1.5 },
      { name: "entryId", weight: 1.4 },
      { name: "trackSummary", weight: 1.0 },
      { name: "metricsText", weight: 0.9 },
      { name: "settingsText", weight: 0.7 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    minMatchCharLength: 2,
  });

  const results = fuse.search(trimmed);
  const matchedByTrack = new Map<string, Set<string>>();
  for (const result of results) {
    const { trackId, entryId } = result.item;
    let set = matchedByTrack.get(trackId);
    if (!set) {
      set = new Set();
      matchedByTrack.set(trackId, set);
    }
    set.add(entryId);
  }

  const out: PreviewTrack[] = [];
  for (const track of tracks) {
    const matchedIds = matchedByTrack.get(track.id);
    if (!matchedIds || matchedIds.size === 0) continue;
    const entries = track.entries.filter((entry) => matchedIds.has(entry.id));
    if (entries.length > 0) {
      out.push({ ...track, entries });
    }
  }
  return out;
}
