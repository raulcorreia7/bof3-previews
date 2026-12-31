import {
  type MatrixDataset,
  parseCatalog,
  parseMatrixManifest,
  parseShortsManifest,
  parseSpellsManifest,
  parseTrackManifest,
  type PreviewTrack,
  resolveAsset,
  type ShortItem,
  type SpellsManifest,
} from "./model.ts";

export interface CompareGalleryData {
  shorts: ShortItem[];
  tracks: PreviewTrack[];
}

interface CompareIndexPayload {
  schema: 1;
  catalog: unknown;
  shorts: unknown;
  manifests: Record<string, unknown>;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`.trim());
  }
  return response.json();
}

/**
 * Loads all Compare tracks and motion shorts in 1 HTTP request via the build-time
 * `compare-index.json` bundle, falling back cleanly to `catalog.json` if absent.
 */
export async function loadCompareGallery(): Promise<CompareGalleryData> {
  try {
    const res = await fetch("./compare-index.json");
    if (res.ok) {
      const raw = (await res.json()) as CompareIndexPayload;
      if (raw && raw.schema === 1 && raw.catalog && raw.shorts && raw.manifests) {
        const catalog = parseCatalog(raw.catalog);
        const shorts = parseShortsManifest(raw.shorts);
        const tracks = catalog.tracks.map((track) => {
          const manifestRaw = raw.manifests[track.id];
          if (!manifestRaw) {
            throw new Error(`compare-index.json missing manifest for ${track.id}`);
          }
          return parseTrackManifest(track, manifestRaw);
        });
        return { shorts, tracks };
      }
    }
  } catch {
    /* fall back to individual manifests */
  }

  const [catalogRaw, shortsRaw] = await Promise.all([
    fetchJson("./catalog.json"),
    fetchJson("./shorts/manifest.json"),
  ]);
  const catalog = parseCatalog(catalogRaw);
  const shorts = parseShortsManifest(shortsRaw);
  const tracks = await Promise.all(
    catalog.tracks.map(async (track) => {
      const raw = await fetchJson(resolveAsset("", track.manifest));
      return parseTrackManifest(track, raw);
    }),
  );
  return { shorts, tracks };
}

let matrixPromise: Promise<MatrixDataset[]> | null = null;
export function loadMatrixDatasets(): Promise<MatrixDataset[]> {
  if (!matrixPromise) {
    matrixPromise = fetchJson("./matrix.json")
      .then(parseMatrixManifest)
      .catch((err) => {
        matrixPromise = null;
        throw err;
      });
  }
  return matrixPromise;
}

let spellsPromise: Promise<SpellsManifest> | null = null;
export function loadSpellsManifest(): Promise<SpellsManifest> {
  if (!spellsPromise) {
    spellsPromise = fetchJson("./spells/manifest.json")
      .then(parseSpellsManifest)
      .catch((err) => {
        spellsPromise = null;
        throw err;
      });
  }
  return spellsPromise;
}
