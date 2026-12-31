import Fuse from "fuse.js";
import type { PreviewEntry, PreviewTrack } from "./model.ts";
import type { CommandPaletteItem, PaletteItemKind } from "./workbench.ts";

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
