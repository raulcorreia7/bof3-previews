import * as z from "zod/mini";

export type ProjectId = string;
export const ProjectIdSchema = z.string().check(z.minLength(1));

export const CATEGORIES = [
  "All",
  "Bug Fixes",
  "Lighting & Shadows",
  "Water & Atmosphere",
  "Spells & VFX",
  "Boss & Widescreen",
  "Transitions, Motion & Audio",
  "Dev Room & Tools",
  "UI, Fonts & Native Layouts",
  "Modern Assets",
] as const;

export type PreviewCategory = (typeof CATEGORIES)[number];

const ScalarValue = z.union([z.string(), z.number(), z.boolean()]);
const ScalarRecord = z.record(z.string(), ScalarValue);

const ZoomObjectSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.optional(z.number()),
  label: z.optional(z.string()),
});

export const ZoomSchema = z.union([z.string(), ZoomObjectSchema]);

export const OgCropSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});

export const OgSpecSchema = z.object({
  src: z.optional(z.string()),
  crop: z.optional(OgCropSchema),
  mode: z.optional(z.enum(["cover", "card"])),
  padColor: z.optional(z.string()),
});

export const ShareSpecSchema = z.object({
  summary: z.optional(z.string()),
  og: z.optional(OgSpecSchema),
});

export const ReproSpecSchema = z.object({
  launcher: z.optional(z.string()),
  cli: z.optional(z.string()),
  args: z.optional(z.array(z.string())),
  preset: z.optional(z.string()),
  encounter: z.optional(z.number()),
  area: z.optional(z.number()),
  origin: z.optional(z.tuple([z.number(), z.number()])),
  cameraOffsetY: z.optional(z.number()),
});

export const RepoConfigSchema = z.object({
  repo: z.string(),
  short: z.optional(z.string()),
  aliases: z.optional(z.array(z.string())),
  url: z.optional(z.string()),
  prUrlBase: z.optional(z.string()),
});

export const ProjectLauncherConfigSchema = z.object({
  label: z.optional(z.string()),
  defaultRepo: z.optional(z.string()),
  defaultRelease: z.optional(z.string()),
  launcher: z.string(),
  binary: z.optional(z.string()),
  cli: z.optional(z.string()),
  spellCli: z.optional(z.string()),
  defaultPreset: z.optional(z.string()),
  includeModsDir: z.optional(z.boolean()),
  modsNote: z.optional(z.string()),
  useEnhancedPresets: z.optional(z.boolean()),
  trackPrefixes: z.optional(z.array(z.string())),
  trackIds: z.optional(z.array(z.string())),
  datasetIds: z.optional(z.array(z.string())),
  exclusiveTracks: z.optional(z.boolean()),
});

export const SiteConfigSchema = z.object({
  schema: z.literal(1),
  defaultProject: z.optional(ProjectIdSchema),
  defaultTrack: z.optional(z.string()),
  landingCovers: z.object({
    index: OgSpecSchema,
    studio: OgSpecSchema,
    play: OgSpecSchema,
  }),
  repos: z.optional(z.array(RepoConfigSchema)),
  projects: z.record(ProjectIdSchema, ProjectLauncherConfigSchema),
});

export const ManifestEntrySchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  scene: z.optional(z.string()),
  preset: z.optional(z.string()),
  settings: z.optional(ScalarRecord),
  before: z.optional(z.string()),
  after: z.optional(z.string()),
  vanilla: z.optional(z.string()),
  before_label: z.optional(z.string()),
  after_label: z.optional(z.string()),
  vanilla_label: z.optional(z.string()),
  zoom: z.optional(ZoomSchema),
  vanilla_crop: z.optional(ZoomSchema),
  clip: z.optional(z.string()),
  poster: z.optional(z.string()),
  vanilla_poster: z.optional(z.string()),
  gif: z.optional(z.string()),
  before_video: z.optional(z.string()),
  after_video: z.optional(z.string()),
  vanilla_video: z.optional(z.string()),
  resolution: z.optional(z.string()),
  hasAudio: z.optional(z.boolean()),
  audioNote: z.optional(z.string()),
  metrics: z.optional(ScalarRecord),
  repro: z.optional(ReproSpecSchema),
});

export const FrozenManifestSchema = z.object({
  schema: z.literal(1),
  track: z.string(),
  title: z.string(),
  base_commit: z.optional(z.string()),
  commit: z.optional(z.string()),
  share: z.optional(ShareSpecSchema),
  repro: z.optional(ReproSpecSchema),
  entries: z.array(ManifestEntrySchema),
});

export const WaveManifestSchema = z.object({
  schema: z.literal(1),
  wave: z.number(),
  comparison: z.optional(z.string()),
  labels: z.record(z.string(), z.string()),
  pairs: z.record(z.string(), z.tuple([z.string(), z.string()])),
  qa_sha256: z.optional(z.string()),
  release_sha256: z.optional(z.string()),
  scenes: z.array(
    z.object({
      scene: z.string(),
      label: z.string(),
      vblank: z.optional(z.number()),
      vanilla: z.string(),
      control: z.string(),
      modern: z.string(),
    }),
  ),
});

export const CatalogTrackSchema = z.object({
  id: z.string(),
  project: z.optional(ProjectIdSchema),
  title: z.string(),
  category: z.string(),
  kind: z.literal("manifest"),
  archived: z.optional(z.boolean()),
  pr: z.optional(z.string()),
  discussion: z.optional(z.string()),
  repo: z.optional(z.string()),
  release: z.optional(z.string()),
  updated_at: z.optional(z.string()),
  order: z.optional(z.number()),
  summary: z.optional(z.string()),
  share: z.optional(ShareSpecSchema),
  repro: z.optional(ReproSpecSchema),
  manifest: z.string(),
  metrics: z.optional(ScalarRecord),
});

export const CatalogSchema = z.object({
  schema: z.literal(1),
  tracks: z.array(CatalogTrackSchema),
});

export const ShortItemSchema = z.object({
  id: z.string(),
  project: z.optional(ProjectIdSchema),
  title: z.string(),
  tag: z.string(),
  summary: z.string(),
  video: z.string(),
  poster: z.string(),
  gif: z.optional(z.string()),
  before_video: z.optional(z.string()),
  after_video: z.optional(z.string()),
  vanilla_video: z.optional(z.string()),
  vanilla_poster: z.optional(z.string()),
  before_label: z.optional(z.string()),
  after_label: z.optional(z.string()),
  vanilla_label: z.optional(z.string()),
  resolution: z.optional(z.string()),
  hasAudio: z.optional(z.boolean()),
  audioNote: z.optional(z.string()),
  pr: z.optional(z.string()),
  duration: z.number(),
  size_kb: z.number(),
  related_track: z.optional(z.string()),
  related_matrix: z.optional(
    z.object({
      ds: z.string(),
      scene: z.string(),
      a: z.optional(z.string()),
      b: z.optional(z.string()),
    }),
  ),
});

export const ShortsManifestSchema = z.object({
  schema: z.literal(1),
  shorts: z.array(ShortItemSchema),
});

export const MatrixPermutationSchema = z.object({
  id: z.string(),
  label: z.string(),
});

export const MatrixSceneSchema = z.object({
  id: z.string(),
  label: z.string(),
  subtitle: z.optional(z.string()),
  scales: z.record(z.string(), z.record(z.string(), z.string())),
});

export const MatrixDatasetSchema = z.object({
  id: z.string(),
  project: z.optional(ProjectIdSchema),
  compare_kind: z.optional(z.enum(["standard", "aspect-ratio"])),
  title: z.string(),
  summary: z.string(),
  default_a: z.string(),
  default_b: z.string(),
  default_multi: z.array(z.string()),
  scales: z.array(z.string()),
  permutations: z.array(MatrixPermutationSchema),
  scenes: z.array(MatrixSceneSchema),
});

export const MatrixManifestSchema = z.object({
  schema: z.literal(1),
  datasets: z.array(MatrixDatasetSchema),
});

export const SPELL_ELEMENTS = [
  "All",
  "Fire",
  "Ice",
  "Thunder",
  "Wind",
  "Earth",
  "Holy",
  "Status",
  "Dragon",
  "Physical",
] as const;

export type SpellElement = (typeof SPELL_ELEMENTS)[number];

export const SPELL_STATUSES = [
  "All",
  "Verified",
  "Fixed",
  "Anomaly / Needs Review",
] as const;

export type SpellStatus = (typeof SPELL_STATUSES)[number];

export const SpellChecklistSchema = z.object({
  shadows_preserved: z.boolean(),
  grounded_anchor: z.boolean(),
  no_stray_pixels: z.boolean(),
  vanilla_parity: z.boolean(),
});

export const SpellItemSchema = z.object({
  id: z.string(),
  project: z.optional(ProjectIdSchema),
  ability_id: z.nullable(z.number()),
  name: z.string(),
  element: z.string(),
  family: z.string(),
  status: z.enum(["Verified", "Fixed", "Anomaly / Needs Review"]),
  vblank: z.optional(z.number()),
  changed_px: z.optional(z.number()),
  before: z.string(),
  after: z.string(),
  vanilla: z.optional(z.string()),
  vanilla_crop: z.optional(ZoomSchema),
  vanilla_poster: z.optional(z.string()),
  gif: z.optional(z.string()),
  mp4: z.optional(z.string()),
  before_video: z.optional(z.string()),
  after_video: z.optional(z.string()),
  vanilla_video: z.optional(z.string()),
  hasAudio: z.optional(z.boolean()),
  audioNote: z.optional(z.string()),
  before_label: z.optional(z.string()),
  after_label: z.optional(z.string()),
  vanilla_label: z.optional(z.string()),
  checklist: SpellChecklistSchema,
  finding: z.string(),
  track_id: z.optional(z.string()),
  entry_id: z.optional(z.string()),
  setting: z.optional(z.string()),
});

export const SpellPendingSlotSchema = z.object({
  element: z.string(),
  family: z.string(),
  examples: z.string(),
  status: z.string(),
});

export const SpellsManifestSchema = z.object({
  schema: z.literal(1),
  title: z.string(),
  project: z.optional(ProjectIdSchema),
  projects: z.optional(z.array(ProjectIdSchema)),
  audit_source: z.optional(z.string()),
  coverage_summary: z.object({
    captured: z.number(),
    catalogued_action_ids: z.number(),
    dragon_breaths: z.number(),
    four_tier_sets: z.number(),
    pending_audit_note: z.string(),
  }),
  spells: z.array(SpellItemSchema),
  pending_slots: z.optional(z.array(SpellPendingSlotSchema)),
});
