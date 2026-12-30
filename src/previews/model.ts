import {
  CatalogSchema,
  CATEGORIES,
  FrozenManifestSchema,
  MatrixManifestSchema,
  type PreviewCategory,
  type ProjectId,
  PROJECTS,
  ShortsManifestSchema,
  SPELL_ELEMENTS,
  SPELL_STATUSES,
  type SpellElement,
  SpellsManifestSchema,
  type SpellStatus,
  WaveManifestSchema,
} from "./schema.ts";

export {
  CATEGORIES,
  type PreviewCategory,
  type ProjectId,
  PROJECTS,
  SPELL_ELEMENTS,
  SPELL_STATUSES,
  type SpellElement,
  type SpellStatus,
};

export const PROJECT_LABELS: Record<ProjectId, string> = {
  enhanced: "BOF3 Enhanced",
  openbof3: "OpenBOF3",
  assets: "Modern Assets",
  studio: "Studio",
};

export type Scalar = string | number | boolean;

export interface MetricItem {
  key: string;
  label: string;
  value: string;
}

export interface ZoomSpec {
  kind: "region" | "image";
  x: number;
  y: number;
  scale: number;
  label: string;
  src?: string;
}

export interface ComparePair {
  id: string;
  label: string;
  beforeSrc: string;
  afterSrc: string;
  beforeLabel: string;
  afterLabel: string;
}

export interface RenderBoard {
  title: string;
  src: string;
}

export interface PreviewEntry {
  id: string;
  trackId: string;
  title: string;
  category: PreviewCategory;
  kind: "compare" | "clip" | "viewer";
  scene?: string;
  preset?: string;
  settings: MetricItem[];
  metrics: MetricItem[];
  pairs: ComparePair[];
  zoom?: ZoomSpec;
  clipSrc?: string;
  posterSrc?: string;
  gifSrc?: string;
  beforeVideoSrc?: string;
  afterVideoSrc?: string;
  beforeGifSrc?: string;
  afterGifSrc?: string;
  beforeLabel?: string;
  afterLabel?: string;
  resolution?: string;
  hasAudio?: boolean;
  audioNote?: string;
  viewerSrc?: string;
  renders: RenderBoard[];
}

export interface PreviewTrack {
  id: string;
  project: ProjectId;
  title: string;
  category: PreviewCategory;
  archived?: boolean;
  pr?: string;
  repo?: string;
  release?: string;
  updatedAt?: string;
  order?: number;
  summary?: string;
  baseCommit?: string;
  commit?: string;
  overviewImage?: string;
  entries: PreviewEntry[];
}

export interface CatalogTrack {
  id: string;
  project: ProjectId;
  title: string;
  category: PreviewCategory;
  kind: "manifest" | "viewer";
  archived?: boolean;
  pr?: string;
  repo?: string;
  release?: string;
  updatedAt?: string;
  order?: number;
  summary?: string;
  manifest?: string;
  viewer?: string;
  renders: RenderBoard[];
  metrics: MetricItem[];
}

export interface Catalog {
  schema: 1;
  tracks: CatalogTrack[];
}

export interface ShortItem {
  id: string;
  project: ProjectId;
  title: string;
  tag: string;
  summary: string;
  videoSrc: string;
  posterSrc: string;
  gifSrc?: string;
  beforeVideoSrc?: string;
  afterVideoSrc?: string;
  beforeGifSrc?: string;
  afterGifSrc?: string;
  beforeLabel?: string;
  afterLabel?: string;
  resolution?: string;
  hasAudio?: boolean;
  audioNote?: string;
  pr?: string;
  duration: number;
  sizeKb: number;
  gifSizeKb?: number;
  relatedTrack?: string;
  relatedMatrix?: {
    ds: string;
    scene: string;
    a?: string;
    b?: string;
  };
}

export interface MatrixPermutation {
  id: string;
  label: string;
}

export interface MatrixScene {
  id: string;
  label: string;
  subtitle?: string;
  scales: Record<string, Record<string, string>>;
}

export interface MatrixDataset {
  id: string;
  project: ProjectId;
  compareKind: "standard" | "aspect-ratio";
  title: string;
  summary: string;
  defaultA: string;
  defaultB: string;
  defaultMulti: string[];
  scales: string[];
  permutations: MatrixPermutation[];
  scenes: MatrixScene[];
}

const CATEGORY_SET = new Set<string>(CATEGORIES);

export function normalizeCategory(value: string): PreviewCategory {
  if (CATEGORY_SET.has(value) && value !== "All") return value as PreviewCategory;
  const lower = value.toLowerCase();
  if (lower.includes("bug") || lower.includes("fix")) {
    return "Bug Fixes";
  }
  if (lower.includes("water") || lower.includes("atmosphere") || lower.includes("weather")) {
    return "Water & Atmosphere";
  }
  if (lower.includes("spell") || lower.includes("vfx") || lower.includes("breath")) {
    return "Spells & VFX";
  }
  if (lower.includes("boss") || lower.includes("widescreen") || lower.includes("gaist")) {
    return "Boss & Widescreen";
  }
  if (
    lower.includes("transition") ||
    lower.includes("motion") ||
    lower.includes("audio") ||
    lower.includes("camera") ||
    lower.includes("clip") ||
    lower.includes("anim") ||
    lower.includes("elevator")
  ) {
    return "Transitions, Motion & Audio";
  }
  if (lower.includes("dev room") || lower.includes("sandbox") || lower.includes("tool")) {
    return "Dev Room & Tools";
  }
  if (
    lower.includes("ui") ||
    lower.includes("hud") ||
    lower.includes("layout") ||
    lower.includes("party") ||
    lower.includes("font")
  ) {
    return "UI, Fonts & Native Layouts";
  }
  if (lower.includes("asset") || lower.includes("pack") || lower.includes("texture")) {
    return "Modern Assets";
  }
  if (lower.includes("light") || lower.includes("shadow") || lower.includes("bleed") || lower.includes("lantern")) {
    return "Lighting & Shadows";
  }
  return "Lighting & Shadows";
}

function formatKey(key: string): string {
  return key.replaceAll("_", " ");
}

function formatScalar(value: Scalar): string {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value.toLocaleString("en-US") : String(value);
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  return value;
}

function toMetricItems(record?: Record<string, Scalar>): MetricItem[] {
  if (!record) return [];
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: formatKey(key),
    value: formatScalar(value),
  }));
}

export function resolveAsset(baseDir: string, path: string): string {
  if (/^(https?:|\/)/.test(path)) return path;
  const cleanBase = baseDir.replace(/\/+$/, "");
  const cleanPath = path.replace(/^\/+/, "");
  if (path.startsWith("../") || path.startsWith("./")) {
    if (!cleanBase) return path;
    const baseParts = cleanBase.split("/").filter(Boolean);
    for (const part of path.split("/")) {
      if (part === "." || part === "") continue;
      if (part === "..") baseParts.pop();
      else baseParts.push(part);
    }
    return `./${baseParts.join("/")}`;
  }
  return cleanBase ? `./${cleanBase}/${cleanPath}` : `./${cleanPath}`;
}

function dirOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

export function shortCommit(sha?: string): string | null {
  if (!sha) return null;
  const trimmed = sha.trim();
  return trimmed.length >= 7 ? trimmed.slice(0, 7) : trimmed || null;
}

export function parseCatalog(raw: unknown): Catalog {
  const parsed = CatalogSchema.parse(raw);
  return {
    schema: parsed.schema,
    tracks: parsed.tracks.map((track) => ({
      id: track.id,
      project: track.project ?? "enhanced",
      title: track.title,
      category: normalizeCategory(track.category),
      kind: track.kind,
      archived: track.archived ?? false,
      pr: track.pr,
      repo: track.repo,
      release: track.release,
      updatedAt: track.updated_at,
      order: track.order,
      summary: track.summary,
      manifest: track.manifest,
      viewer: track.viewer,
      renders: (track.renders ?? []).map((board) => ({
        title: board.title,
        src: resolveAsset("", board.src),
      })),
      metrics: toMetricItems(track.metrics),
    })),
  };
}

export function viewerTrack(track: CatalogTrack): PreviewTrack {
  const viewerSrc = track.viewer ? resolveAsset("", track.viewer) : "";
  return {
    id: track.id,
    project: track.project,
    title: track.title,
    category: track.category,
    archived: track.archived ?? false,
    pr: track.pr,
    repo: track.repo,
    release: track.release,
    updatedAt: track.updatedAt,
    order: track.order,
    summary: track.summary,
    entries: [
      {
        id: `${track.id}-studio`,
        trackId: track.id,
        title: track.title,
        category: track.category,
        kind: "viewer",
        settings: [{ key: "format", label: "format", value: "GLB + Three.js studio" }],
        metrics: track.metrics,
        pairs: [],
        viewerSrc,
        renders: track.renders,
      },
    ],
  };
}

export function parseTrackManifest(catalogTrack: CatalogTrack, raw: unknown): PreviewTrack {
  const baseDir = catalogTrack.manifest ? dirOf(catalogTrack.manifest) : catalogTrack.id;

  const frozen = FrozenManifestSchema.safeParse(raw);
  if (frozen.success) {
    const data = frozen.data;
    const entries: PreviewEntry[] = data.entries.map((entry) => {
      const category = catalogTrack.category;
      const isClip = Boolean(entry.clip) && !entry.before && !entry.after;
      const pairs: ComparePair[] = entry.before && entry.after
        ? [
          {
            id: "default",
            label: `${entry.before_label ?? "Before"} vs ${entry.after_label ?? "After"}`,
            beforeSrc: resolveAsset(baseDir, entry.before),
            afterSrc: resolveAsset(baseDir, entry.after),
            beforeLabel: entry.before_label ?? "Before",
            afterLabel: entry.after_label ?? "After",
          },
        ]
        : [];
      let zoom: ZoomSpec | undefined;
      if (typeof entry.zoom === "string") {
        zoom = {
          kind: "image",
          x: 0.5,
          y: 0.5,
          scale: 2,
          label: "2x zoom crop",
          src: resolveAsset(baseDir, entry.zoom),
        };
      } else if (entry.zoom) {
        zoom = {
          kind: "region",
          x: entry.zoom.x,
          y: entry.zoom.y,
          scale: entry.zoom.scale ?? 2,
          label: entry.zoom.label ?? "2x zoom",
        };
      }
      return {
        id: entry.id,
        trackId: data.track,
        title: entry.title,
        category,
        kind: isClip ? "clip" : "compare",
        scene: entry.scene,
        preset: entry.preset,
        settings: toMetricItems(entry.settings),
        metrics: toMetricItems(entry.metrics),
        pairs,
        zoom,
        clipSrc: entry.clip ? resolveAsset(baseDir, entry.clip) : undefined,
        posterSrc: entry.poster ? resolveAsset(baseDir, entry.poster) : undefined,
        gifSrc: entry.gif ? resolveAsset(baseDir, entry.gif) : undefined,
        beforeVideoSrc: entry.before_video ? resolveAsset(baseDir, entry.before_video) : undefined,
        afterVideoSrc: entry.after_video ? resolveAsset(baseDir, entry.after_video) : undefined,
        beforeGifSrc: entry.before_gif ? resolveAsset(baseDir, entry.before_gif) : undefined,
        afterGifSrc: entry.after_gif ? resolveAsset(baseDir, entry.after_gif) : undefined,
        beforeLabel: entry.before_label,
        afterLabel: entry.after_label,
        resolution: entry.resolution,
        hasAudio: entry.hasAudio ?? false,
        audioNote: entry.audioNote,
        renders: [],
      };
    });
    return {
      id: data.track,
      project: catalogTrack.project,
      title: data.title || catalogTrack.title,
      category: catalogTrack.category,
      archived: catalogTrack.archived ?? false,
      pr: catalogTrack.pr,
      repo: catalogTrack.repo,
      release: catalogTrack.release,
      updatedAt: catalogTrack.updatedAt,
      order: catalogTrack.order,
      summary: catalogTrack.summary,
      baseCommit: data.base_commit,
      commit: data.commit,
      entries,
    };
  }

  const wave = WaveManifestSchema.parse(raw);
  const pairEntries = Object.entries(wave.pairs);
  const orderedPairs = pairEntries.sort(([a], [b]) => {
    if (a === "showcase") return -1;
    if (b === "showcase") return 1;
    return a.localeCompare(b);
  });

  const entries: PreviewEntry[] = wave.scenes.map((scene) => {
    const variants: Record<string, string> = {
      vanilla: scene.vanilla,
      control: scene.control,
      modern: scene.modern,
    };
    const pairs: ComparePair[] = [];
    for (const [pairId, [beforeKey, afterKey]] of orderedPairs) {
      const beforePath = variants[beforeKey];
      const afterPath = variants[afterKey];
      if (!beforePath || !afterPath) continue;
      const beforeLabel = wave.labels[beforeKey] ?? beforeKey;
      const afterLabel = wave.labels[afterKey] ?? afterKey;
      pairs.push({
        id: pairId,
        label: `${beforeLabel} vs ${afterLabel}`,
        beforeSrc: resolveAsset(baseDir, beforePath),
        afterSrc: resolveAsset(baseDir, afterPath),
        beforeLabel,
        afterLabel,
      });
    }
    const settings: MetricItem[] = [
      { key: "wave", label: "wave", value: String(wave.wave) },
    ];
    if (scene.vblank !== undefined) {
      settings.push({
        key: "vblank",
        label: "vblank",
        value: scene.vblank.toLocaleString("en-US"),
      });
    }
    const metrics: MetricItem[] = [
      { key: "variants", label: "variants", value: "Vanilla / Modern / Packs" },
    ];
    if (wave.release_sha256) {
      metrics.push({ key: "pack_sha", label: "pack sha", value: wave.release_sha256.slice(0, 8) });
    }
    return {
      id: `${catalogTrack.id}-${scene.scene.replaceAll("/", "-")}`,
      trackId: catalogTrack.id,
      title: scene.label,
      category: catalogTrack.category,
      kind: "compare",
      scene: scene.scene,
      preset: `wave-${wave.wave}`,
      settings,
      metrics,
      pairs,
      renders: [],
    };
  });

  return {
    id: catalogTrack.id,
    project: catalogTrack.project,
    title: catalogTrack.title,
    category: catalogTrack.category,
    archived: catalogTrack.archived ?? false,
    pr: catalogTrack.pr,
    repo: catalogTrack.repo,
    release: catalogTrack.release,
    updatedAt: catalogTrack.updatedAt,
    order: catalogTrack.order,
    summary: catalogTrack.summary,
    overviewImage: wave.comparison ? resolveAsset(baseDir, wave.comparison) : undefined,
    entries,
  };
}

export function filterTracks(tracks: PreviewTrack[], category: PreviewCategory): PreviewTrack[] {
  if (category === "All") return tracks;
  const out: PreviewTrack[] = [];
  for (const track of tracks) {
    const entries = track.entries.filter((entry) => entry.category === category);
    if (entries.length > 0) out.push({ ...track, entries });
  }
  return out;
}

export function categoryCounts(tracks: PreviewTrack[]): Record<PreviewCategory, number> {
  const counts = Object.fromEntries(CATEGORIES.map((cat) => [cat, 0])) as Record<
    PreviewCategory,
    number
  >;
  for (const track of tracks) {
    for (const entry of track.entries) {
      counts.All += 1;
      counts[entry.category] += 1;
    }
  }
  return counts;
}

export function parseShortsManifest(raw: unknown): ShortItem[] {
  const parsed = ShortsManifestSchema.parse(raw);
  return parsed.shorts.map((item) => ({
    id: item.id,
    project: item.project ?? "enhanced",
    title: item.title,
    tag: item.tag,
    summary: item.summary,
    videoSrc: resolveAsset("", item.video),
    posterSrc: resolveAsset("", item.poster),
    gifSrc: item.gif ? resolveAsset("", item.gif) : undefined,
    beforeVideoSrc: item.before_video ? resolveAsset("", item.before_video) : undefined,
    afterVideoSrc: item.after_video ? resolveAsset("", item.after_video) : undefined,
    beforeGifSrc: item.before_gif ? resolveAsset("", item.before_gif) : undefined,
    afterGifSrc: item.after_gif ? resolveAsset("", item.after_gif) : undefined,
    beforeLabel: item.before_label,
    afterLabel: item.after_label,
    resolution: item.resolution,
    hasAudio: item.hasAudio ?? false,
    audioNote: item.audioNote,
    pr: item.pr,
    duration: item.duration,
    sizeKb: item.size_kb,
    gifSizeKb: item.gif_size_kb,
    relatedTrack: item.related_track,
    relatedMatrix: item.related_matrix,
  }));
}

export interface SpellChecklist {
  shadowsPreserved: boolean;
  groundedAnchor: boolean;
  noStrayPixels: boolean;
  vanillaParity: boolean;
}

export interface SpellItem {
  id: string;
  abilityId: number | null;
  name: string;
  element: string;
  family: string;
  status: "Verified" | "Fixed" | "Anomaly / Needs Review";
  vblank?: number;
  changedPx?: number;
  beforeSrc: string;
  afterSrc: string;
  gifSrc?: string;
  mp4Src?: string;
  beforeLabel: string;
  afterLabel: string;
  checklist: SpellChecklist;
  finding: string;
  trackId?: string;
  entryId?: string;
  setting?: string;
}

export interface SpellPendingSlot {
  element: string;
  family: string;
  examples: string;
  status: string;
}

export interface SpellsManifest {
  title: string;
  auditSource?: string;
  coverageSummary: {
    captured: number;
    cataloguedActionIds: number;
    dragonBreaths: number;
    fourTierSets: number;
    pendingAuditNote: string;
  };
  spells: SpellItem[];
  pendingSlots: SpellPendingSlot[];
}

export function parseSpellsManifest(raw: unknown): SpellsManifest {
  const parsed = SpellsManifestSchema.parse(raw);
  return {
    title: parsed.title,
    auditSource: parsed.audit_source,
    coverageSummary: {
      captured: parsed.coverage_summary.captured,
      cataloguedActionIds: parsed.coverage_summary.catalogued_action_ids,
      dragonBreaths: parsed.coverage_summary.dragon_breaths,
      fourTierSets: parsed.coverage_summary.four_tier_sets,
      pendingAuditNote: parsed.coverage_summary.pending_audit_note,
    },
    spells: parsed.spells.map((s) => ({
      id: s.id,
      abilityId: s.ability_id,
      name: s.name,
      element: s.element,
      family: s.family,
      status: s.status,
      vblank: s.vblank,
      changedPx: s.changed_px,
      beforeSrc: resolveAsset("", s.before),
      afterSrc: resolveAsset("", s.after),
      gifSrc: s.gif ? resolveAsset("", s.gif) : undefined,
      mp4Src: s.mp4 ? resolveAsset("", s.mp4) : undefined,
      beforeLabel: s.before_label ?? "Before",
      afterLabel: s.after_label ?? "Modern VFX",
      checklist: {
        shadowsPreserved: s.checklist.shadows_preserved,
        groundedAnchor: s.checklist.grounded_anchor,
        noStrayPixels: s.checklist.no_stray_pixels,
        vanillaParity: s.checklist.vanilla_parity,
      },
      finding: s.finding,
      trackId: s.track_id,
      entryId: s.entry_id,
      setting: s.setting,
    })),
    pendingSlots: parsed.pending_slots ?? [],
  };
}

export function filterSpells(
  spells: SpellItem[],
  opts: { q?: string; element?: string; family?: string; status?: string },
): SpellItem[] {
  const q = (opts.q ?? "").trim().toLowerCase();
  const element = opts.element ?? "All";
  const family = opts.family ?? "All";
  const status = opts.status ?? "All";
  return spells.filter((s) => {
    if (element !== "All" && s.element !== element) return false;
    if (family !== "All" && s.family !== family) return false;
    if (status !== "All" && s.status !== status) return false;
    if (q) {
      const hay = `${s.id} ${s.abilityId ?? ""} ${s.name} ${s.element} ${s.family} ${s.status} ${s.finding}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function parseMatrixManifest(raw: unknown): MatrixDataset[] {
  const parsed = MatrixManifestSchema.parse(raw);
  return parsed.datasets.map((ds) => ({
    id: ds.id,
    project: ds.project ?? "enhanced",
    compareKind: ds.compare_kind ?? "standard",
    title: ds.title,
    summary: ds.summary,
    defaultA: ds.default_a,
    defaultB: ds.default_b,
    defaultMulti: ds.default_multi,
    scales: ds.scales,
    permutations: ds.permutations,
    scenes: ds.scenes.map((scene) => {
      const resolvedScales: Record<string, Record<string, string>> = {};
      for (const [scaleKey, permMap] of Object.entries(scene.scales)) {
        const resolvedPerms: Record<string, string> = {};
        for (const [permKey, path] of Object.entries(permMap)) {
          resolvedPerms[permKey] = resolveAsset("", path);
        }
        resolvedScales[scaleKey] = resolvedPerms;
      }
      return {
        id: scene.id,
        label: scene.label,
        subtitle: scene.subtitle,
        scales: resolvedScales,
      };
    }),
  }));
}
