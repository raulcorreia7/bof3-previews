import siteConfigRaw from "../../public/previews/site.json" with { type: "json" };
import { type ProjectId, SiteConfigSchema } from "./schema.ts";

export interface OgCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OgSpec {
  src?: string;
  crop?: OgCrop;
  mode?: "cover" | "card";
  padColor?: string;
}

export interface RepoConfig {
  repo: string;
  short?: string;
  aliases?: string[];
  url?: string;
  prUrlBase?: string;
}

export interface ResolvedRepoConfig {
  repo: string;
  short: string;
  prUrlBase?: string;
}

export interface ProjectLauncherConfig {
  label?: string;
  defaultRepo?: string;
  defaultRelease?: string;
  launcher: string;
  binary?: string;
  cli?: string;
  spellCli?: string;
  defaultPreset?: string;
  includeModsDir?: boolean;
  modsNote?: string;
  useEnhancedPresets?: boolean;
  trackPrefixes?: string[];
  trackIds?: string[];
  datasetIds?: string[];
  exclusiveTracks?: boolean;
}

export interface SiteConfig {
  schema: 1;
  defaultProject?: ProjectId;
  landingCovers: {
    index: OgSpec;
    studio: OgSpec;
    play: OgSpec;
  };
  repos?: RepoConfig[];
  projects: Record<ProjectId, ProjectLauncherConfig>;
}

export const SITE_CONFIG: SiteConfig = SiteConfigSchema.parse(siteConfigRaw);

export const PROJECTS: readonly ProjectId[] = Object.keys(SITE_CONFIG.projects);

if (PROJECTS.length === 0) {
  throw new Error("public/previews/site.json must define at least one project");
}

export const DEFAULT_PROJECT: ProjectId =
  SITE_CONFIG.defaultProject &&
  Object.prototype.hasOwnProperty.call(SITE_CONFIG.projects, SITE_CONFIG.defaultProject)
    ? SITE_CONFIG.defaultProject
    : PROJECTS[0]!;

export const PROJECT_LABELS: Readonly<Record<ProjectId, string>> = Object.fromEntries(
  PROJECTS.map((id) => [id, SITE_CONFIG.projects[id]?.label ?? id]),
);

export function getProjectLabel(project: ProjectId): string {
  return PROJECT_LABELS[project] ?? project;
}

export function getProjectConfig(project: ProjectId): ProjectLauncherConfig | undefined {
  return SITE_CONFIG.projects[project];
}

export function isKnownProject(project: string | null | undefined): project is ProjectId {
  return Boolean(project && Object.prototype.hasOwnProperty.call(SITE_CONFIG.projects, project));
}

const REPO_LOOKUP: Readonly<Record<string, ResolvedRepoConfig>> = (() => {
  const map: Record<string, ResolvedRepoConfig> = {};
  for (const entry of SITE_CONFIG.repos ?? []) {
    const resolved: ResolvedRepoConfig = {
      repo: entry.repo,
      short: entry.short ?? entry.repo,
      prUrlBase:
        entry.prUrlBase ??
        (entry.url ? `${entry.url.replace(/\/+$/, "")}/pull/` : undefined),
    };
    map[entry.repo.toLowerCase()] = resolved;
    if (entry.short) map[entry.short.toLowerCase()] = resolved;
    for (const alias of entry.aliases ?? []) {
      map[alias.toLowerCase()] = resolved;
    }
  }
  return map;
})();

export function resolvePublicRepo(key: string): ResolvedRepoConfig | undefined {
  if (!key) return undefined;
  return REPO_LOOKUP[key.trim().toLowerCase()];
}

export function resolveDefaultRepoForProject(project?: ProjectId, explicitRepo?: string): string {
  if (explicitRepo) {
    const mapped = resolvePublicRepo(explicitRepo);
    if (mapped) return mapped.repo;
    return explicitRepo.trim().toLowerCase();
  }
  if (!project) return "";
  return getProjectConfig(project)?.defaultRepo ?? "";
}

export function inferProjectForTrackId(id: string | null): ProjectId | null {
  if (!id) return null;
  for (const project of PROJECTS) {
    const cfg = SITE_CONFIG.projects[project];
    if (!cfg) continue;
    if (cfg.trackIds?.includes(id)) return project;
    if (cfg.trackPrefixes?.some((prefix) => id.startsWith(prefix))) return project;
  }
  return null;
}

export function inferProjectForDatasetId(ds: string | null): ProjectId | null {
  if (!ds) return null;
  for (const project of PROJECTS) {
    const cfg = SITE_CONFIG.projects[project];
    if (cfg?.datasetIds?.includes(ds)) return project;
  }
  return null;
}

export function isProjectExclusiveTracks(project: ProjectId): boolean {
  const cfg = SITE_CONFIG.projects[project];
  if (!cfg) return false;
  if (cfg.exclusiveTracks !== undefined) return cfg.exclusiveTracks;
  return Boolean(
    (cfg.trackPrefixes && cfg.trackPrefixes.length > 0) ||
      (cfg.trackIds && cfg.trackIds.length > 0),
  );
}
