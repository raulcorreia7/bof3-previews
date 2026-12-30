import Fuse from "fuse.js";
import {
  type MatrixDataset,
  type PreviewCategory,
  type PreviewEntry,
  type PreviewTrack,
  PROJECT_LABELS,
  type ProjectId,
  type ShortItem,
  type SpellsManifest,
} from "./model.ts";
import type { ExplorerGroupMode } from "./urlState.ts";

export type MediaFilter = "all" | "motion" | "stills";
export type GroupMode = ExplorerGroupMode;

export interface TrackAssetItem {
  key: string;
  kind: "entry" | "short";
  title: string;
  isMotion: boolean;
  isPairedMotion: boolean;
  isStillPair: boolean;
  thumbSrc?: string;
  resolution?: string;
  duration?: number;
  hasAudio: boolean;
  audioNote?: string;
  summary?: string;
  pr?: string;
  relatedMatrix?: ShortItem["relatedMatrix"];
  entry?: PreviewEntry;
  entryIndex?: number;
  shortItem?: ShortItem;
}

export interface ExplorerTrackRow {
  track: PreviewTrack;
  assetCount: number;
  motionCount: number;
  stillCount: number;
  hasPairedMotion: boolean;
  release: string;
  assets: TrackAssetItem[];
}

export interface ExplorerGroup {
  id: string;
  label: string;
  kind: GroupMode;
  category?: PreviewCategory;
  pr?: string;
  prNum?: string;
  prUrl?: string;
  repo?: string;
  updatedAt?: string;
  release?: string;
  trackId?: string;
  itemCount: number;
  tracks: ExplorerTrackRow[];
}

export interface ParsedPrRef {
  repo: string;
  repoShort: string;
  num: string;
  label: string;
  url?: string;
}

export interface PrLinkInfo {
  label: string;
  num: string;
  url: string;
  repo?: string;
}

export interface PrMilestoneInfo {
  label: string;
  isPr: boolean;
  prNum?: string;
  prUrl?: string;
  release?: string;
}

export function cleanDisplayTitle(raw: string): string {
  return raw
    .replace(/\s+\/\s+/g, " / ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s*[\u2014\u2013]\s*/g, " - ")
    .trim();
}

export function isMotionUrl(src?: string): boolean {
  return Boolean(src && /\.(mp4|webm|ogg|gif)$/i.test(src));
}

export function isVideoUrl(src?: string): boolean {
  return Boolean(src && /\.(mp4|webm|ogg)$/i.test(src));
}

export function entryHasMotion(entry: PreviewEntry): boolean {
  return (
    isMotionUrl(entry.clipSrc) ||
    isMotionUrl(entry.beforeVideoSrc) ||
    isMotionUrl(entry.afterVideoSrc) ||
    isMotionUrl(entry.gifSrc)
  );
}

export function entryHasStills(entry: PreviewEntry): boolean {
  if (entry.pairs.length > 0) return true;
  if (entry.renders.length > 0) return true;
  if (entry.clipSrc && !isMotionUrl(entry.clipSrc)) return true;
  return false;
}

function normalizeAssetKey(src?: string): string {
  return (src ?? "").replace(/^\.\//, "").replace(/^\/+/, "");
}

function findDurationMetric(entry: PreviewEntry): number | undefined {
  for (const m of entry.metrics) {
    if (m.key === "duration_s" || m.key === "duration") {
      const n = Number(m.value.replace(/[^0-9.]/g, ""));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return undefined;
}

/**
 * Unified, deduplicated ordered list of visual assets inside a track:
 * - Any ShortItem linked to the track not already embedded in track.entries is prepended.
 * - Any embedded entry matching a ShortItem enriches itself with duration/summary/relatedMatrix.
 */
export function getTrackAssets(track: PreviewTrack, shorts: ShortItem[] = []): TrackAssetItem[] {
  const relatedShorts = shorts.filter((s) => s.relatedTrack === track.id);
  const shortByVideo = new Map<string, ShortItem>();
  for (const sh of relatedShorts) {
    shortByVideo.set(normalizeAssetKey(sh.videoSrc), sh);
    if (sh.afterVideoSrc) shortByVideo.set(normalizeAssetKey(sh.afterVideoSrc), sh);
  }

  const matchedShortIds = new Set<string>();
  const entryAssets: TrackAssetItem[] = track.entries.map((entry, idx) => {
    const matchedShort =
      shortByVideo.get(normalizeAssetKey(entry.afterVideoSrc)) ??
      shortByVideo.get(normalizeAssetKey(entry.clipSrc));
    if (matchedShort) matchedShortIds.add(matchedShort.id);

    const motion = entryHasMotion(entry);
    const pairedMotion = Boolean(entry.beforeVideoSrc && entry.afterVideoSrc);
    const stillPair = entry.pairs.length > 0;
    const thumbSrc =
      entry.posterSrc ??
      matchedShort?.posterSrc ??
      entry.pairs[0]?.afterSrc ??
      (!motion ? entry.clipSrc : undefined) ??
      entry.renders[0]?.src;

    return {
      key: `entry:${entry.id}`,
      kind: "entry",
      title: cleanDisplayTitle(entry.title),
      isMotion: motion,
      isPairedMotion: pairedMotion,
      isStillPair: stillPair,
      thumbSrc,
      resolution: entry.resolution ?? matchedShort?.resolution,
      duration: matchedShort?.duration ?? findDurationMetric(entry),
      hasAudio: Boolean(entry.hasAudio ?? matchedShort?.hasAudio),
      audioNote: entry.audioNote ?? matchedShort?.audioNote,
      summary: matchedShort?.summary,
      pr: track.pr ?? matchedShort?.pr,
      relatedMatrix: matchedShort?.relatedMatrix,
      entry,
      entryIndex: idx,
      shortItem: matchedShort,
    };
  });

  const extraShortAssets: TrackAssetItem[] = [];
  for (const sh of relatedShorts) {
    if (matchedShortIds.has(sh.id)) continue;
    extraShortAssets.push({
      key: `short:${sh.id}`,
      kind: "short",
      title: cleanDisplayTitle(sh.title),
      isMotion: true,
      isPairedMotion: Boolean(sh.beforeVideoSrc && sh.afterVideoSrc),
      isStillPair: false,
      thumbSrc: sh.posterSrc,
      resolution: sh.resolution,
      duration: sh.duration,
      hasAudio: Boolean(sh.hasAudio),
      audioNote: sh.audioNote,
      summary: sh.summary,
      pr: sh.pr ?? track.pr,
      relatedMatrix: sh.relatedMatrix,
      shortItem: sh,
    });
  }

  return [...extraShortAssets, ...entryAssets];
}

export function trackHasMotion(track: PreviewTrack, shorts: ShortItem[] = []): boolean {
  if (shorts.some((s) => s.relatedTrack === track.id)) return true;
  return track.entries.some(entryHasMotion);
}

export function trackHasStills(track: PreviewTrack): boolean {
  return track.entries.some(entryHasStills);
}

export function filterTracksByMedia(
  tracks: PreviewTrack[],
  shorts: ShortItem[],
  media: MediaFilter,
): PreviewTrack[] {
  if (media === "all") return tracks;
  if (media === "motion") return tracks.filter((t) => trackHasMotion(t, shorts));
  return tracks.filter((t) => trackHasStills(t));
}

export function countTracksByMedia(
  tracks: PreviewTrack[],
  shorts: ShortItem[],
): Record<MediaFilter, number> {
  let motion = 0;
  let stills = 0;
  for (const t of tracks) {
    if (trackHasMotion(t, shorts)) motion += 1;
    if (trackHasStills(t)) stills += 1;
  }
  return { all: tracks.length, motion, stills };
}

const PUBLIC_PR_REPOS: Record<string, { repo: string; urlBase?: string }> = {
  enhanced: { repo: "bof3-enhanced", urlBase: "https://github.com/raulcorreia7/bof3-enhanced/pull/" },
  "bof3-enhanced": { repo: "bof3-enhanced", urlBase: "https://github.com/raulcorreia7/bof3-enhanced/pull/" },
  decomp: { repo: "bof3-decomp", urlBase: "https://github.com/raulcorreia7/bof3-decomp/pull/" },
  "bof3-decomp": { repo: "bof3-decomp", urlBase: "https://github.com/raulcorreia7/bof3-decomp/pull/" },
  classic: { repo: "bof3-classic", urlBase: "https://github.com/raulcorreia7/bof3-classic/pull/" },
  "bof3-classic": { repo: "bof3-classic", urlBase: "https://github.com/raulcorreia7/bof3-classic/pull/" },
  tools: { repo: "bof3-tools", urlBase: "https://github.com/raulcorreia7/bof3-tools/pull/" },
  "bof3-tools": { repo: "bof3-tools", urlBase: "https://github.com/raulcorreia7/bof3-tools/pull/" },
  modpacks: { repo: "bof3-modpacks", urlBase: "https://github.com/raulcorreia7/bof3-modpacks/pull/" },
  "bof3-modpacks": { repo: "bof3-modpacks", urlBase: "https://github.com/raulcorreia7/bof3-modpacks/pull/" },
  previews: { repo: "bof3-previews", urlBase: "https://github.com/raulcorreia7/bof3-previews/pull/" },
  "bof3-previews": { repo: "bof3-previews", urlBase: "https://github.com/raulcorreia7/bof3-previews/pull/" },
  openbof3: { repo: "openbof3" },
  assets: { repo: "bof3-assets" },
  studio: { repo: "bof3-studio" },
  bof3: { repo: "bof3", urlBase: "https://github.com/raulcorreia7/bof3/pull/" },
};

function defaultRepoForProject(project?: ProjectId, explicitRepo?: string): string {
  if (explicitRepo) {
    const mapped = PUBLIC_PR_REPOS[explicitRepo.trim().toLowerCase()];
    if (mapped) return mapped.repo;
    return explicitRepo.trim().toLowerCase();
  }
  switch (project) {
    case "openbof3":
      return "openbof3";
    case "assets":
      return "bof3-assets";
    case "studio":
      return "bof3-studio";
    default:
      return "bof3-enhanced";
  }
}

export function parsePrRefs(
  pr?: string,
  project?: ProjectId,
  explicitRepo?: string,
): ParsedPrRef[] {
  if (!pr) return [];
  const refs: ParsedPrRef[] = [];
  const fallbackRepo = defaultRepoForProject(project, explicitRepo);
  for (const match of pr.matchAll(/(?:([a-z0-9_-]+))?#(\d+)/gi)) {
    const rawPrefix = match[1]?.toLowerCase();
    const num = match[2]!;
    const key = rawPrefix ?? fallbackRepo;
    const known = PUBLIC_PR_REPOS[key];
    const repo = known?.repo ?? key;
    const repoShort = rawPrefix ?? (repo === "bof3-enhanced" ? "enhanced" : repo);
    const label = rawPrefix ? `${rawPrefix}#${num}` : `#${num}`;
    const url = known?.urlBase ? `${known.urlBase}${num}` : undefined;
    refs.push({ repo, repoShort, num, label, url });
  }
  return refs;
}

export function parsePrNumber(pr?: string): number {
  const refs = parsePrRefs(pr);
  if (refs.length === 0) return -1;
  // Primary PR reference only; never compare raw numbers across unrelated repos.
  const first = refs[0]!;
  return Number.parseInt(first.num, 10);
}

export function parsePrLink(
  pr?: string,
  project?: ProjectId,
  explicitRepo?: string,
): PrLinkInfo | null {
  if (!pr) return null;
  const trimmed = pr.trim();
  const refs = parsePrRefs(trimmed, project, explicitRepo);
  if (refs.length === 0) return null;
  const primary = refs.find((r) => Boolean(r.url)) ?? refs[0]!;
  if (!primary.url) return null;
  return {
    label: refs.length === 1 ? primary.label : trimmed,
    num: primary.num,
    url: primary.url,
    repo: primary.repo,
  };
}

export function matchesPrFilter(trackPr: string | undefined, prFilter: string | null): boolean {
  if (!prFilter) return true;
  if (!trackPr) return false;
  const want = prFilter.trim().toLowerCase().replace(/^#/, "");
  const got = trackPr.trim().toLowerCase();
  if (got === want || got === `#${want}`) return true;
  const refs = parsePrRefs(trackPr);
  if (refs.some((r) => r.num === want || r.label.toLowerCase() === want || `${r.repo}#${r.num}` === want)) {
    return true;
  }
  return got.includes(`#${want}`);
}

export function parseTrackTimestampMs(updatedAt?: string): number | null {
  if (!updatedAt) return null;
  const ms = Date.parse(updatedAt);
  return Number.isFinite(ms) ? ms : null;
}

export function compareTracksChronologically(
  a: PreviewTrack,
  b: PreviewTrack,
  shorts: ShortItem[] = [],
): number {
  const tsA = parseTrackTimestampMs(a.updatedAt);
  const tsB = parseTrackTimestampMs(b.updatedAt);
  if (tsA !== null && tsB !== null && tsA !== tsB) {
    return tsB - tsA;
  }
  if (tsA !== null && tsB === null) return -1;
  if (tsA === null && tsB !== null) return 1;

  const ordA = a.order;
  const ordB = b.order;
  if (ordA !== undefined && ordB !== undefined && ordA !== ordB) {
    return ordA - ordB;
  }
  if (ordA !== undefined && ordB === undefined) return -1;
  if (ordA === undefined && ordB !== undefined) return 1;

  const relDiff =
    releaseSortScore(deriveTrackRelease(b, shorts)) -
    releaseSortScore(deriveTrackRelease(a, shorts));
  if (relDiff !== 0) return relDiff;

  // Fall back to PR number only within the exact same repository (never across repos).
  const refsA = parsePrRefs(a.pr, a.project, a.repo);
  const refsB = parsePrRefs(b.pr, b.project, b.repo);
  if (refsA.length > 0 && refsB.length > 0 && refsA[0]!.repo === refsB[0]!.repo) {
    const numA = Number.parseInt(refsA[0]!.num, 10);
    const numB = Number.parseInt(refsB[0]!.num, 10);
    if (numA !== numB) return numB - numA;
    if (refsA.length !== refsB.length) return refsA.length - refsB.length;
  }

  return a.title.localeCompare(b.title);
}

export function sortTracksChronologically(
  tracks: PreviewTrack[],
  shorts: ShortItem[] = [],
): PreviewTrack[] {
  return tracks
    .map((track, index) => ({ track, index }))
    .sort((x, y) => {
      const cmp = compareTracksChronologically(x.track, y.track, shorts);
      return cmp !== 0 ? cmp : x.index - y.index;
    })
    .map((entry) => entry.track);
}

interface SemverRank {
  label: string;
  major: number;
  minor: number;
  patch: number;
}

function extractSemverCandidates(text: string): SemverRank[] {
  const out: SemverRank[] = [];
  // Matches dotted semver like v0.15.2, v1.3.0
  for (const m of text.matchAll(/\bv(\d+)\.(\d+)\.(\d+)\b/gi)) {
    const major = Number.parseInt(m[1]!, 10);
    const minor = Number.parseInt(m[2]!, 10);
    const patch = Number.parseInt(m[3]!, 10);
    out.push({ label: `v${major}.${minor}.${patch}`, major, minor, patch });
  }
  // Matches compact prefix like v0152-, v0151-, v0150-
  for (const m of text.matchAll(/\bv0(\d{2})(\d)\b/gi)) {
    const minor = Number.parseInt(m[1]!, 10);
    const patch = Number.parseInt(m[2]!, 10);
    out.push({ label: `v0.${minor}.${patch}`, major: 0, minor, patch });
  }
  // Matches compact v130 -> v1.3.0
  for (const m of text.matchAll(/\bv([1-9])(\d)(\d)\b/gi)) {
    const major = Number.parseInt(m[1]!, 10);
    const minor = Number.parseInt(m[2]!, 10);
    const patch = Number.parseInt(m[3]!, 10);
    out.push({ label: `v${major}.${minor}.${patch}`, major, minor, patch });
  }
  return out;
}

function compareSemverDesc(a: SemverRank, b: SemverRank): number {
  if (b.major !== a.major) return b.major - a.major;
  if (b.minor !== a.minor) return b.minor - a.minor;
  return b.patch - a.patch;
}

export function deriveTrackRelease(track: PreviewTrack, shorts: ShortItem[] = []): string {
  if (track.release && track.release.trim().length > 0) {
    return track.release.trim();
  }
  const corpusParts: string[] = [track.id, track.title, track.summary ?? ""];
  for (const entry of track.entries) {
    corpusParts.push(entry.id, entry.title);
  }
  for (const sh of shorts) {
    if (sh.relatedTrack === track.id) {
      corpusParts.push(sh.id, sh.title);
    }
  }
  const candidates = extractSemverCandidates(corpusParts.join(" "));
  if (candidates.length > 0) {
    candidates.sort(compareSemverDesc);
    return candidates[0]!.label;
  }
  if (track.project === "assets" || /wave\s*4/i.test(track.title)) {
    return "Wave 4";
  }
  if (track.pr) {
    return "Core PRs";
  }
  return "Earlier Releases";
}

function releaseSortScore(label: string): number {
  const sv = extractSemverCandidates(label)[0];
  if (sv) {
    // Keep v0.15.x above v1.3.0 only within same project, or natural semver
    return 1_000_000 + sv.major * 10_000 + sv.minor * 100 + sv.patch;
  }
  if (label === "Wave 4") return 500_000;
  if (label === "Core PRs") return 200_000;
  return 100_000;
}

export function deriveTrackMilestone(
  track: PreviewTrack,
  shorts: ShortItem[] = [],
): PrMilestoneInfo {
  const release = deriveTrackRelease(track, shorts);
  const rawPr = track.pr ?? shorts.find((s) => s.relatedTrack === track.id && s.pr)?.pr;
  const link = parsePrLink(rawPr, track.project, track.repo);
  if (link) {
    return {
      label: link.label,
      isPr: true,
      prNum: link.num,
      prUrl: link.url,
      release,
    };
  }
  return {
    label: release,
    isPr: false,
    release,
  };
}

function buildTrackRow(track: PreviewTrack, shorts: ShortItem[]): ExplorerTrackRow {
  const assets = getTrackAssets(track, shorts);
  let motionCount = 0;
  let stillCount = 0;
  let hasPairedMotion = false;
  for (const a of assets) {
    if (a.isMotion) {
      motionCount += 1;
      if (a.isPairedMotion) hasPairedMotion = true;
    } else {
      stillCount += 1;
    }
  }
  return {
    track,
    assetCount: assets.length,
    motionCount,
    stillCount,
    hasPairedMotion,
    release: deriveTrackRelease(track, shorts),
    assets,
  };
}

export function groupTracksForExplorer(
  tracks: PreviewTrack[],
  shorts: ShortItem[],
  mode: GroupMode,
): ExplorerGroup[] {
  const orderedTracks = sortTracksChronologically(tracks, shorts);
  const rows = orderedTracks.map((t) => buildTrackRow(t, shorts));

  const newestRowTimestamp = (groupRows: ExplorerTrackRow[]): number | null => {
    let best: number | null = null;
    for (const r of groupRows) {
      const ts = parseTrackTimestampMs(r.track.updatedAt);
      if (ts !== null && (best === null || ts > best)) best = ts;
    }
    return best;
  };

  if (mode === "domain") {
    const map = new Map<PreviewCategory, ExplorerTrackRow[]>();
    for (const row of rows) {
      const cat = row.track.category;
      const list = map.get(cat) ?? [];
      list.push(row);
      map.set(cat, list);
    }
    return [...map.entries()].map(([category, groupRows]) => ({
      id: `domain:${category}`,
      label: category,
      kind: "domain",
      category,
      updatedAt: groupRows[0]?.track.updatedAt,
      itemCount: groupRows.reduce((acc, r) => acc + r.assetCount, 0),
      tracks: groupRows,
    }));
  }

  if (mode === "pr") {
    interface PrBucket {
      key: string;
      pr: string;
      repo: string;
      rows: ExplorerTrackRow[];
    }
    const prMap = new Map<string, PrBucket>();
    const unlinked: ExplorerTrackRow[] = [];
    for (const row of rows) {
      const pr = row.track.pr?.trim();
      if (pr) {
        const refs = parsePrRefs(pr, row.track.project, row.track.repo);
        const repo = refs[0]?.repo ?? defaultRepoForProject(row.track.project, row.track.repo);
        const key = `${repo}:${pr}`;
        const existing = prMap.get(key);
        if (existing) {
          existing.rows.push(row);
        } else {
          prMap.set(key, { key, pr, repo, rows: [row] });
        }
      } else {
        unlinked.push(row);
      }
    }
    const sortedBuckets = [...prMap.values()].sort((a, b) => {
      const tsA = newestRowTimestamp(a.rows);
      const tsB = newestRowTimestamp(b.rows);
      if (tsA !== null && tsB !== null && tsA !== tsB) return tsB - tsA;
      if (tsA !== null && tsB === null) return -1;
      if (tsA === null && tsB !== null) return 1;

      const cmpHead = compareTracksChronologically(a.rows[0]!.track, b.rows[0]!.track, shorts);
      if (cmpHead !== 0) return cmpHead;
      return a.pr.localeCompare(b.pr);
    });
    const groups: ExplorerGroup[] = sortedBuckets.map((bucket) => {
      const head = bucket.rows[0]!.track;
      const link = parsePrLink(bucket.pr, head.project, head.repo);
      const refs = parsePrRefs(bucket.pr, head.project, head.repo);
      return {
        id: `pr:${bucket.pr}`,
        label: `PR ${bucket.pr}`,
        kind: "pr",
        pr: bucket.pr,
        prNum: link?.num ?? refs[0]?.num,
        prUrl: link?.url,
        repo: bucket.repo,
        updatedAt: head.updatedAt,
        itemCount: bucket.rows.reduce((acc, r) => acc + r.assetCount, 0),
        tracks: bucket.rows,
      };
    });
    if (unlinked.length > 0) {
      groups.push({
        id: "pr:milestones",
        label: "Releases & Milestones",
        kind: "pr",
        updatedAt: unlinked[0]?.track.updatedAt,
        itemCount: unlinked.reduce((acc, r) => acc + r.assetCount, 0),
        tracks: unlinked,
      });
    }
    return groups;
  }

  if (mode === "release") {
    const relMap = new Map<string, ExplorerTrackRow[]>();
    for (const row of rows) {
      const list = relMap.get(row.release) ?? [];
      list.push(row);
      relMap.set(row.release, list);
    }
    const sorted = [...relMap.entries()].sort(([a, rowsA], [b, rowsB]) => {
      const tsA = newestRowTimestamp(rowsA);
      const tsB = newestRowTimestamp(rowsB);
      if (tsA !== null && tsB !== null && tsA !== tsB) return tsB - tsA;
      if (tsA !== null && tsB === null) return -1;
      if (tsA === null && tsB !== null) return 1;
      const diff = releaseSortScore(b) - releaseSortScore(a);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
    return sorted.map(([release, groupRows]) => ({
      id: `release:${release}`,
      label: release,
      kind: "release",
      release,
      updatedAt: groupRows[0]?.track.updatedAt,
      itemCount: groupRows.reduce((acc, r) => acc + r.assetCount, 0),
      tracks: groupRows,
    }));
  }

  // "assets" mode: each track is a collapsible asset folder exposing its individual scenes & clips
  return rows.map((row) => {
    const link = parsePrLink(row.track.pr, row.track.project, row.track.repo);
    return {
      id: `assets:${row.track.id}`,
      label: cleanDisplayTitle(row.track.title),
      kind: "assets",
      category: row.track.category,
      pr: row.track.pr,
      prNum: link?.num,
      prUrl: link?.url,
      repo: link?.repo ?? row.track.repo,
      updatedAt: row.track.updatedAt,
      release: row.release,
      trackId: row.track.id,
      itemCount: row.assetCount,
      tracks: [row],
    };
  });
}

export function formatAspectRatio(width: number, height: number): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return "Auto";
  }
  const ratio = width / height;
  const known: [number, string][] = [
    [4 / 3, "4:3"],
    [3 / 2, "3:2"],
    [16 / 10, "16:10"],
    [16 / 9, "16:9"],
    [21 / 9, "21:9"],
    [32 / 9, "32:9"],
    [4, "4:1"],
  ];
  for (const [target, label] of known) {
    if (Math.abs(ratio - target) < 0.06) return label;
  }
  return `${ratio.toFixed(2)}:1`;
}

export function parseResolution(res?: string): { width: number; height: number } | null {
  if (!res) return null;
  const match = /(\d+)\s*[xX\u00d7]\s*(\d+)/.exec(res);
  if (!match) return null;
  const width = Number.parseInt(match[1]!, 10);
  const height = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) {
    return Number.isInteger(seconds) ? `${seconds}s` : `${seconds.toFixed(1)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export type PaletteItemKind =
  | "project"
  | "domain"
  | "pr"
  | "release"
  | "track"
  | "scene"
  | "matrix"
  | "spell";

export interface CommandPaletteItem {
  id: string;
  kind: PaletteItemKind;
  title: string;
  subtitle: string;
  keywords: string;
  project: ProjectId;
  category?: PreviewCategory;
  prNum?: string;
  release?: string;
  trackId?: string;
  assetKey?: string;
  datasetId?: string;
  sceneId?: string;
  spellId?: string;
}

export function buildCommandPaletteItems(opts: {
  projects: ProjectId[];
  tracks: PreviewTrack[];
  shorts: ShortItem[];
  datasets: MatrixDataset[];
  spells?: SpellsManifest;
}): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];

  // 1. Projects
  for (const project of opts.projects) {
    items.push({
      id: `project:${project}`,
      kind: "project",
      title: PROJECT_LABELS[project],
      subtitle: "Switch active project workspace",
      keywords: `${project} ${PROJECT_LABELS[project]}`,
      project,
    });
  }

  // 2. Domains, PRs, Releases, Tracks & Scenes
  const seenDomains = new Set<string>();
  const seenPrs = new Set<string>();
  const seenReleases = new Set<string>();

  for (const track of sortTracksChronologically(opts.tracks, opts.shorts)) {
    const projLabel = PROJECT_LABELS[track.project];
    const domainKey = `${track.project}:${track.category}`;
    if (!track.archived && !seenDomains.has(domainKey)) {
      seenDomains.add(domainKey);
      items.push({
        id: `domain:${domainKey}`,
        kind: "domain",
        title: track.category,
        subtitle: `${projLabel} domain`,
        keywords: `${track.category} ${projLabel}`,
        project: track.project,
        category: track.category,
      });
    }

    const prLink = parsePrLink(track.pr, track.project, track.repo);
    if (prLink && !seenPrs.has(`${track.project}:${prLink.repo ?? ""}:${prLink.num}`)) {
      seenPrs.add(`${track.project}:${prLink.repo ?? ""}:${prLink.num}`);
      items.push({
        id: `pr:${track.project}:${prLink.repo ?? ""}:${prLink.num}`,
        kind: "pr",
        title: `PR ${prLink.label}`,
        subtitle: `${cleanDisplayTitle(track.title)} (${projLabel})`,
        keywords: `${prLink.label} #${prLink.num} ${prLink.num} ${prLink.repo ?? ""} ${track.title} ${track.category}`,
        project: track.project,
        prNum: prLink.num,
        trackId: track.id,
      });
    }

    const rel = deriveTrackRelease(track, opts.shorts);
    if (!track.archived && !seenReleases.has(`${track.project}:${rel}`)) {
      seenReleases.add(`${track.project}:${rel}`);
      items.push({
        id: `release:${track.project}:${rel}`,
        kind: "release",
        title: rel,
        subtitle: `${projLabel} release group`,
        keywords: `${rel} ${projLabel} release`,
        project: track.project,
        release: rel,
        trackId: track.id,
      });
    }

    const trackTitle = cleanDisplayTitle(track.title);
    items.push({
      id: `track:${track.id}`,
      kind: "track",
      title: trackTitle,
      subtitle: `${projLabel} / ${track.category}${track.pr ? ` / ${track.pr}` : ""}`,
      keywords: `${track.id} ${trackTitle} ${track.category} ${track.pr ?? ""} ${rel} ${track.summary ?? ""}`,
      project: track.project,
      trackId: track.id,
    });

    const assets = getTrackAssets(track, opts.shorts);
    for (const asset of assets) {
      items.push({
        id: `scene:${track.id}:${asset.key}`,
        kind: "scene",
        title: asset.title,
        subtitle: `${trackTitle}${asset.isMotion ? " (Motion)" : " (Stills)"}`,
        keywords: `${asset.title} ${trackTitle} ${asset.entry?.scene ?? ""} ${asset.entry?.id ?? ""} ${track.pr ?? ""} ${rel}`,
        project: track.project,
        trackId: track.id,
        assetKey: asset.key,
      });
    }
  }

  // 3. Matrix datasets & scenes
  for (const ds of opts.datasets) {
    const projLabel = PROJECT_LABELS[ds.project];
    items.push({
      id: `matrix:${ds.id}`,
      kind: "matrix",
      title: ds.title,
      subtitle: `${projLabel} / Matrix (${ds.scenes.length} scenes)`,
      keywords: `matrix ${ds.id} ${ds.title} ${ds.summary} ${projLabel}`,
      project: ds.project,
      datasetId: ds.id,
    });
    for (const sc of ds.scenes) {
      items.push({
        id: `matrix:${ds.id}:${sc.id}`,
        kind: "matrix",
        title: `${sc.label}${sc.subtitle ? ` (${sc.subtitle})` : ""}`,
        subtitle: `Matrix / ${ds.title}`,
        keywords: `matrix ${ds.title} ${sc.id} ${sc.label} ${sc.subtitle ?? ""}`,
        project: ds.project,
        datasetId: ds.id,
        sceneId: sc.id,
      });
    }
  }

  // 4. Spells
  if (opts.spells) {
    for (const sp of opts.spells.spells) {
      const idPrefix = sp.abilityId !== null ? `${String(sp.abilityId).padStart(3, "0")} ` : "";
      items.push({
        id: `spell:${sp.id}`,
        kind: "spell",
        title: `${idPrefix}${sp.name}`,
        subtitle: `Spell / ${sp.element} / ${sp.family} (${sp.status})`,
        keywords: `spell ${sp.id} ${sp.abilityId ?? ""} ${sp.name} ${sp.element} ${sp.family} ${sp.status}`,
        project: "enhanced",
        spellId: sp.id,
      });
    }
  }

  return items;
}

export function searchCommandPalette(
  items: CommandPaletteItem[],
  query: string,
  limit = 28,
): CommandPaletteItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    // Show curated default overview: projects, top domains, top releases, recent tracks, matrix
    const priorityOrder: PaletteItemKind[] = ["project", "release", "pr", "matrix", "track"];
    const out: CommandPaletteItem[] = [];
    for (const kind of priorityOrder) {
      for (const item of items) {
        if (item.kind === kind) {
          out.push(item);
          if (out.length >= limit) return out;
        }
      }
    }
    return out;
  }

  const fuse = new Fuse(items, {
    keys: [
      { name: "title", weight: 2.5 },
      { name: "subtitle", weight: 1.2 },
      { name: "keywords", weight: 1.6 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    minMatchCharLength: 1,
  });

  return fuse
    .search(trimmed)
    .slice(0, limit)
    .map((r) => r.item);
}
