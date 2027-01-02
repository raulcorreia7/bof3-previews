import Fuse from "fuse.js";
import {
  DEFAULT_PROJECT, getProjectLabel, type MatrixDataset, type PreviewCategory, type PreviewEntry,
  type PreviewTrack, type ProjectId, type ShortItem, type SpellsManifest,
} from "./model.ts";
import {
  cleanDisplayTitle, deriveTrackRelease, getTrackAssets, parsePrLink, sortTracksChronologically,
} from "./workbench.ts";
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

export function createTrackSearcher(tracks: PreviewTrack[]): (query: string) => PreviewTrack[] {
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

  return (query: string): PreviewTrack[] => {
    const trimmed = query.trim();
    if (!trimmed) return tracks;

    const matchedByTrack = new Map<string, Set<string>>();
    for (const result of fuse.search(trimmed)) {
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
      if (entries.length > 0) out.push({ ...track, entries });
    }
    return out;
  };
}

export function searchTracks(tracks: PreviewTrack[], query: string): PreviewTrack[] {
  return createTrackSearcher(tracks)(query);
}

export function createPaletteSearcher(
  items: CommandPaletteItem[],
): (query: string, limit?: number) => CommandPaletteItem[] {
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

  const priorityOrder: PaletteItemKind[] = ["project", "release", "pr", "matrix", "track"];

  return (query: string, limit = 28): CommandPaletteItem[] => {
    const trimmed = query.trim();
    if (!trimmed) {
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
    return fuse
      .search(trimmed)
      .slice(0, limit)
      .map((r) => r.item);
  };
}

export function searchCommandPalette(
  items: CommandPaletteItem[],
  query: string,
  limit = 28,
): CommandPaletteItem[] {
  return createPaletteSearcher(items)(query, limit);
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

  for (const project of opts.projects) {
    const label = getProjectLabel(project);
    items.push({
      id: `project:${project}`,
      kind: "project",
      title: label,
      subtitle: "Switch active project workspace",
      keywords: `${project} ${label}`,
      project,
    });
  }

  const seenDomains = new Set<string>();
  const seenPrs = new Set<string>();
  const seenReleases = new Set<string>();

  for (const track of sortTracksChronologically(opts.tracks, opts.shorts)) {
    const projLabel = getProjectLabel(track.project);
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

    for (const asset of getTrackAssets(track, opts.shorts)) {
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

  for (const ds of opts.datasets) {
    const projLabel = getProjectLabel(ds.project);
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

  if (opts.spells) {
    const fallbackSpellProject = opts.spells.projects[0] ?? DEFAULT_PROJECT;
    for (const sp of opts.spells.spells) {
      const idPrefix = sp.abilityId !== null ? `${String(sp.abilityId).padStart(3, "0")} ` : "";
      items.push({
        id: `spell:${sp.id}`,
        kind: "spell",
        title: `${idPrefix}${sp.name}`,
        subtitle: `Spell / ${sp.element} / ${sp.family} (${sp.status})`,
        keywords: `spell ${sp.id} ${sp.abilityId ?? ""} ${sp.name} ${sp.element} ${sp.family} ${sp.status}`,
        project: sp.project ?? fallbackSpellProject,
        spellId: sp.id,
      });
    }
  }

  return items;
}
