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

/**
 * Resolves the application root base prefix (`"./"` on root pages, `"../../"` on `/p/<slug>/`
 * and `/studio/<tab>/`, `"../"` on `/play/`) so nested pre-rendered landing pages fetch data
 * and media assets identically on both root and subpath static hosts.
 */
export function getAppBaseUrl(): string {
  if (typeof document !== "undefined") {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="bof3-base"]')?.content?.trim();
    if (meta) return meta.endsWith("/") ? meta : `${meta}/`;
  }
  return "./";
}

function rebaseUrl(src: string | undefined, base: string): string | undefined {
  if (!src || base === "./") return src;
  if (/^(?:https?:|data:|blob:|\/)/i.test(src)) return src;
  return `${base}${src.replace(/^\.\//, "")}`;
}

function rebaseTrack(track: PreviewTrack, base: string): PreviewTrack {
  if (base === "./") return track;
  return {
    ...track,
    overviewImage: rebaseUrl(track.overviewImage, base),
    entries: track.entries.map((entry) => ({
      ...entry,
      clipSrc: rebaseUrl(entry.clipSrc, base),
      posterSrc: rebaseUrl(entry.posterSrc, base),
      gifSrc: rebaseUrl(entry.gifSrc, base),
      beforeVideoSrc: rebaseUrl(entry.beforeVideoSrc, base),
      afterVideoSrc: rebaseUrl(entry.afterVideoSrc, base),
      zoom:
        entry.zoom?.kind === "image"
          ? { ...entry.zoom, src: rebaseUrl(entry.zoom.src, base) }
          : entry.zoom,
      pairs: entry.pairs.map((pair) => ({
        ...pair,
        beforeSrc: rebaseUrl(pair.beforeSrc, base) ?? pair.beforeSrc,
        afterSrc: rebaseUrl(pair.afterSrc, base) ?? pair.afterSrc,
      })),
    })),
  };
}

function rebaseShort(item: ShortItem, base: string): ShortItem {
  if (base === "./") return item;
  return {
    ...item,
    videoSrc: rebaseUrl(item.videoSrc, base) ?? item.videoSrc,
    posterSrc: rebaseUrl(item.posterSrc, base) ?? item.posterSrc,
    gifSrc: rebaseUrl(item.gifSrc, base),
    beforeVideoSrc: rebaseUrl(item.beforeVideoSrc, base),
    afterVideoSrc: rebaseUrl(item.afterVideoSrc, base),
  };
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
  const base = getAppBaseUrl();
  try {
    const res = await fetch(`${base}compare-index.json`);
    if (res.ok) {
      const raw = (await res.json()) as CompareIndexPayload;
      if (raw && raw.schema === 1 && raw.catalog && raw.shorts && raw.manifests) {
        const catalog = parseCatalog(raw.catalog);
        const shorts = parseShortsManifest(raw.shorts).map((s) => rebaseShort(s, base));
        const tracks = catalog.tracks.map((track) => {
          const manifestRaw = raw.manifests[track.id];
          if (!manifestRaw) {
            throw new Error(`compare-index.json missing manifest for ${track.id}`);
          }
          return rebaseTrack(parseTrackManifest(track, manifestRaw), base);
        });
        return { shorts, tracks };
      }
    }
  } catch {
    /* fall back to individual manifests */
  }

  const [catalogRaw, shortsRaw] = await Promise.all([
    fetchJson(`${base}catalog.json`),
    fetchJson(`${base}shorts/manifest.json`),
  ]);
  const catalog = parseCatalog(catalogRaw);
  const shorts = parseShortsManifest(shortsRaw).map((s) => rebaseShort(s, base));
  const tracks = await Promise.all(
    catalog.tracks.map(async (track) => {
      const raw = await fetchJson(rebaseUrl(resolveAsset("", track.manifest), base) ?? track.manifest);
      return rebaseTrack(parseTrackManifest(track, raw), base);
    }),
  );
  return { shorts, tracks };
}

function createCachedJsonLoader<T>(relPath: string, parse: (raw: unknown, base: string) => T): () => Promise<T> {
  let inflight: Promise<T> | null = null;
  return () => {
    if (!inflight) {
      const base = getAppBaseUrl();
      inflight = fetchJson(`${base}${relPath}`)
        .then((raw) => parse(raw, base))
        .catch((err) => {
          inflight = null;
          throw err;
        });
    }
    return inflight;
  };
}

export const loadMatrixDatasets: () => Promise<MatrixDataset[]> = createCachedJsonLoader(
  "matrix.json",
  (raw, base) =>
    parseMatrixManifest(raw).map((ds) =>
      base === "./"
        ? ds
        : {
            ...ds,
            scenes: ds.scenes.map((sc) => ({
              ...sc,
              scales: Object.fromEntries(
                Object.entries(sc.scales).map(([scale, map]) => [
                  scale,
                  Object.fromEntries(
                    Object.entries(map).map(([k, v]) => [k, rebaseUrl(v, base) ?? v]),
                  ),
                ]),
              ),
            })),
          },
    ),
);

export const loadSpellsManifest: () => Promise<SpellsManifest> = createCachedJsonLoader(
  "spells/manifest.json",
  (raw, base) => {
    const parsed = parseSpellsManifest(raw);
    if (base === "./") return parsed;
    return {
      ...parsed,
      spells: parsed.spells.map((sp) => ({
        ...sp,
        beforeSrc: rebaseUrl(sp.beforeSrc, base) ?? sp.beforeSrc,
        afterSrc: rebaseUrl(sp.afterSrc, base) ?? sp.afterSrc,
        gifSrc: rebaseUrl(sp.gifSrc, base),
        mp4Src: rebaseUrl(sp.mp4Src, base),
      })),
    };
  },
);
