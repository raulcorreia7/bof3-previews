import {
  parseCatalog,
  parseMatrixManifest,
  parseShortsManifest,
  parseSpellsManifest,
  parseTrackManifest,
  type PreviewTrack,
  type ProjectId,
  resolveAsset,
  type ShortItem,
} from "./model.ts";

export interface CompareGalleryData {
  shorts: ShortItem[];
  tracks: PreviewTrack[];
  matrixProjects: ProjectId[];
  spellProjects: ProjectId[];
  spellCount: number;
  probeStudio: boolean;
}

interface CompareIndexPayload {
  schema: 1;
  catalog: unknown;
  shorts: unknown;
  manifests: Record<string, unknown>;
  meta?: {
    matrixProjects?: ProjectId[];
    spellProjects?: ProjectId[];
    spellCount?: number;
  };
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`.trim());
  }
  return response.json();
}

async function loadIndex(): Promise<CompareGalleryData> {
  const res = await fetch("compare-index.json");
  if (!res.ok) throw new Error(res.statusText);
  const raw = await res.json() as CompareIndexPayload;
  if (raw.schema !== 1) throw new Error("Unsupported compare index");
  const catalog = parseCatalog(raw.catalog);
  return {
    shorts: parseShortsManifest(raw.shorts),
    tracks: catalog.tracks.map(track => parseTrackManifest(track, raw.manifests[track.id])),
    // Studio serves CORP even with COOP/COEP disabled. Plain file hosts lack the API.
    probeStudio: res.headers.has("Cross-Origin-Resource-Policy"),
    matrixProjects: Array.isArray(raw.meta?.matrixProjects) ? raw.meta.matrixProjects : [],
    spellProjects: Array.isArray(raw.meta?.spellProjects) ? raw.meta.spellProjects : [],
    spellCount: typeof raw.meta?.spellCount === "number" ? raw.meta.spellCount : 0,
  };
}

export function loadCompareGallery(): Promise<CompareGalleryData> {
  return loadIndex().catch(loadIndividualManifests);
}

async function loadIndividualManifests(): Promise<CompareGalleryData> {
  const [catalogRaw, shortsRaw, matrixRes, spellsRes] = await Promise.all([
    fetchJson("catalog.json"),
    fetchJson("shorts/manifest.json"),
    fetchJson("matrix.json").catch(() => null),
    fetchJson("spells/manifest.json").catch(() => null),
  ]);
  const catalog = parseCatalog(catalogRaw);
  const shorts = parseShortsManifest(shortsRaw);
  const tracks = await Promise.all(
    catalog.tracks.map(async (track) => {
      const raw = await fetchJson(resolveAsset("", track.manifest));
      return parseTrackManifest(track, raw);
    }),
  );
  const matrixProjects = matrixRes
    ? [...new Set(parseMatrixManifest(matrixRes).map((ds) => ds.project))]
    : [];
  const parsedSpells = spellsRes ? parseSpellsManifest(spellsRes) : null;
  return {
    shorts,
    tracks,
    probeStudio: false,
    matrixProjects,
    spellProjects: parsedSpells?.projects ?? [],
    spellCount: parsedSpells?.spells.length ?? 0,
  };
}

function createCachedJsonLoader<T>(relPath: string, parse: (raw: unknown) => T): () => Promise<T> {
  let inflight: Promise<T> | null = null;
  return () => {
    if (!inflight) {
      inflight = fetchJson(relPath)
        .then(parse)
        .catch((err) => {
          inflight = null;
          throw err;
        });
    }
    return inflight;
  };
}

export const loadMatrixDatasets = createCachedJsonLoader("matrix.json", parseMatrixManifest);
export const loadSpellsManifest = createCachedJsonLoader("spells/manifest.json", parseSpellsManifest);
