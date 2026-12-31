import { execFile, execFileSync, execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const execFileAsync = promisify(execFile);
const PREVIEWS_ROOT = fileURLToPath(new URL("./public/previews", import.meta.url));
const SITE_ORIGIN = "https://raulcorreia7.github.io/bof3-previews/";

function resolveBuildSha(): string {
  const envSha = process.env.GITHUB_SHA?.trim();
  if (envSha) return envSha.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim() || "dev";
  } catch {
    return "dev";
  }
}

const BUILD_SHA = resolveBuildSha();
const BUILT_AT = new Date().toISOString();

function hasFfmpeg(): boolean {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function cleanProse(raw: string, maxLen = 155): string {
  const singleLine = raw
    .replace(/[\u2014\u2013]/g, " - ")
    .replace(/\s+\/\s+/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
  if (singleLine.length <= maxLen) return singleLine;
  const cut = singleLine.slice(0, maxLen - 3);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s-]+$/, "")}...`;
}

function readWebpDimensions(filePath: string): { width: number; height: number } {
  try {
    const buf = readFileSync(filePath);
    if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
      return { width: 1200, height: 630 };
    }
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      const w = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
      const h = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
      return { width: w, height: h };
    }
    if (chunk === "VP8 " && buf.length >= 30) {
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return { width: w, height: h };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >> 14) & 0x3fff) + 1;
      return { width: w, height: h };
    }
  } catch {
    /* fall through */
  }
  return { width: 1200, height: 630 };
}

function resolveManifestAssetRel(manifestRel: string, assetPath: string | undefined): string | null {
  if (!assetPath || /^https?:\/\//i.test(assetPath)) return null;
  const baseDir = dirname(manifestRel).replace(/\\/g, "/");
  const joined = baseDir === "." ? assetPath : posix.join(baseDir, assetPath);
  const normalized = posix.normalize(joined).replace(/^\/+/, "");
  if (normalized.startsWith("..") || !existsSync(join(PREVIEWS_ROOT, normalized))) return null;
  return normalized;
}

interface CatalogTrackSeed {
  id: string;
  title: string;
  category?: string;
  pr?: string;
  summary?: string;
  manifest?: string;
}

interface ShortSeed {
  id: string;
  related_track?: string;
  poster?: string;
}

function resolveTrackCoverRel(
  track: CatalogTrackSeed,
  shorts: ShortSeed[],
): string | null {
  if (track.manifest) {
    const manifestPath = join(PREVIEWS_ROOT, track.manifest);
    if (existsSync(manifestPath)) {
      const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as {
        comparison?: string;
        entries?: Array<{
          poster?: string;
          after?: string;
          before?: string;
          zoom?: string | { src?: string };
        }>;
        scenes?: Array<{ modern?: string; control?: string; vanilla?: string }>;
      };
      for (const entry of raw.entries ?? []) {
        const cand =
          resolveManifestAssetRel(track.manifest, entry.poster) ??
          resolveManifestAssetRel(track.manifest, entry.after) ??
          resolveManifestAssetRel(track.manifest, typeof entry.zoom === "string" ? entry.zoom : undefined) ??
          resolveManifestAssetRel(track.manifest, entry.before);
        if (cand) return cand;
      }
      for (const scene of raw.scenes ?? []) {
        const cand =
          resolveManifestAssetRel(track.manifest, scene.modern) ??
          resolveManifestAssetRel(track.manifest, scene.control) ??
          resolveManifestAssetRel(track.manifest, scene.vanilla);
        if (cand) return cand;
      }
      const overview = resolveManifestAssetRel(track.manifest, raw.comparison);
      if (overview) return overview;
    }
  }

  for (const sh of shorts) {
    if (sh.related_track === track.id && sh.poster) {
      const rel = sh.poster.replace(/^\.\//, "").replace(/^\/+/, "");
      if (existsSync(join(PREVIEWS_ROOT, rel))) return rel;
    }
  }
  return null;
}

async function renderOgCover1200x630(srcAbsPath: string): Promise<Buffer> {
  const { stdout } = await execFileAsync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      srcAbsPath,
      "-frames:v",
      "1",
      "-vf",
      "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630",
      "-c:v",
      "libwebp",
      "-quality",
      "88",
      "-f",
      "webp",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 8 * 1024 * 1024 },
  );
  return stdout as unknown as Buffer;
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx]!);
    }
  });
  await Promise.all(workers);
  return results;
}

interface SharePageMeta {
  fileName: string;
  depth: number;
  title: string;
  description: string;
  canonicalPath: string;
  imageRel: string;
  imageWidth: number;
  imageHeight: number;
  imageAlt: string;
}

function renderShareHtml(template: string, meta: SharePageMeta): string {
  const basePrefix = meta.depth > 0 ? "../".repeat(meta.depth) : "./";
  const canonicalUrl = `${SITE_ORIGIN}${meta.canonicalPath}`;
  const imageUrl = `${SITE_ORIGIN}${meta.imageRel}`;
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeAlt = escapeHtmlAttr(meta.imageAlt);

  let html = template;
  if (meta.depth > 0) {
    html = html
      .replace(/(src|href)="\.\/assets\//g, `$1="${basePrefix}assets/`)
      .replace(/(src|href)="\.\/([^"]+\.(?:js|css|woff2))"/g, `$1="${basePrefix}$2"`);
  }

  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta name="description" content="[^"]*">/,
      `<meta name="description" content="${safeDesc}">`,
    )
    .replace(
      /<link rel="canonical" href="[^"]*">/,
      `<link rel="canonical" href="${canonicalUrl}">`,
    )
    .replace(
      /<meta property="og:title" content="[^"]*">/,
      `<meta property="og:title" content="${safeTitle}">`,
    )
    .replace(
      /<meta property="og:description" content="[^"]*">/,
      `<meta property="og:description" content="${safeDesc}">`,
    )
    .replace(
      /<meta property="og:url" content="[^"]*">/,
      `<meta property="og:url" content="${canonicalUrl}">`,
    )
    .replace(
      /<meta property="og:image" content="[^"]*">/,
      `<meta property="og:image" content="${imageUrl}">`,
    )
    .replace(
      /<meta property="og:image:width" content="[^"]*">/,
      `<meta property="og:image:width" content="${meta.imageWidth}">`,
    )
    .replace(
      /<meta property="og:image:height" content="[^"]*">/,
      `<meta property="og:image:height" content="${meta.imageHeight}">`,
    )
    .replace(
      /<meta property="og:image:alt" content="[^"]*">/,
      `<meta property="og:image:alt" content="${safeAlt}">`,
    )
    .replace(
      /<meta name="twitter:title" content="[^"]*">/,
      `<meta name="twitter:title" content="${safeTitle}">`,
    )
    .replace(
      /<meta name="twitter:description" content="[^"]*">/,
      `<meta name="twitter:description" content="${safeDesc}">`,
    )
    .replace(
      /<meta name="twitter:image" content="[^"]*">/,
      `<meta name="twitter:image" content="${imageUrl}">`,
    );

  if (meta.depth > 0) {
    html = html.replace(
      "</head>",
      `<meta name="bof3-base" content="${basePrefix}">\n</head>`,
    );
  }
  return html;
}

const STUDIO_SHARE_TABS: readonly { id: string; title: string; description: string }[] = [
  {
    id: "overview",
    title: "Studio Overview | BOF3 Previews",
    description: "Inspect layers, workspace stats, and live visual overrides in BOF3 Previews Studio.",
  },
  {
    id: "catalog",
    title: "Asset Catalog | BOF3 Previews Studio",
    description: "Browse and inspect Breath of Fire III textures, sprites, and binary asset records.",
  },
  {
    id: "engine",
    title: "Live Engine Stream | BOF3 Previews Studio",
    description: "Stream live frames and control Play, Pause, and Step execution over WebSocket.",
  },
  {
    id: "scaling",
    title: "Scaling Simulator | BOF3 Previews Studio",
    description: "Preview encounter and stat scaling curves for Breath of Fire III mod packs.",
  },
  {
    id: "mods",
    title: "Render & Mods | BOF3 Previews Studio",
    description: "Inspect render overrides, mod catalogs, and active pack substitutions.",
  },
  {
    id: "local-disc",
    title: "Local Disc Inspector | BOF3 Previews Studio",
    description: "Inspect a local Breath of Fire III disc image in-browser with zero uploads.",
  },
];

function sharePagesPlugin(): Plugin {
  return {
    name: "bof3-share-pages",
    enforce: "post",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? "";
        if (/^\/(?:p\/[^/]+|studio(?:\/[^/]+)?|play)\/?(?:\?.*)?$/.test(url)) {
          const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
          req.url = `/index.html${qs}`;
        }
        next();
      });
    },
    async generateBundle(_options, bundle) {
      const indexAsset = bundle["index.html"];
      if (!indexAsset || indexAsset.type !== "asset" || typeof indexAsset.source !== "string") {
        return;
      }

      const catalogPath = join(PREVIEWS_ROOT, "catalog.json");
      const shortsPath = join(PREVIEWS_ROOT, "shorts/manifest.json");
      if (!existsSync(catalogPath)) return;

      const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
        tracks?: CatalogTrackSeed[];
      };
      const shorts = existsSync(shortsPath)
        ? ((JSON.parse(readFileSync(shortsPath, "utf8")) as { shorts?: ShortSeed[] }).shorts ?? [])
        : [];
      const tracks = catalog.tracks ?? [];

      const trackCoverMap = new Map<string, string>();
      let flagshipCoverRel: string | null = null;
      for (const track of tracks) {
        const coverRel = resolveTrackCoverRel(track, shorts);
        if (coverRel) {
          trackCoverMap.set(track.id, coverRel);
          if (!flagshipCoverRel) flagshipCoverRel = coverRel;
        }
      }
      if (!flagshipCoverRel) return;

      const ffmpegOk = hasFfmpeg();
      const encodedCache = new Map<string, Buffer>();
      if (ffmpegOk) {
        const uniqueSources = [...new Set([flagshipCoverRel, ...trackCoverMap.values()])];
        const concurrency = Math.max(4, availableParallelism());
        const buffers = await mapPool(uniqueSources, concurrency, (rel) =>
          renderOgCover1200x630(join(PREVIEWS_ROOT, rel)),
        );
        for (let i = 0; i < uniqueSources.length; i += 1) {
          encodedCache.set(uniqueSources[i]!, buffers[i]!);
        }
      }

      const emitCover = (slug: string, srcRel: string): { rel: string; width: number; height: number } => {
        if (ffmpegOk) {
          const buf = encodedCache.get(srcRel);
          if (buf) {
            const fileName = `og/${slug}.webp`;
            this.emitFile({ type: "asset", fileName, source: buf });
            return { rel: fileName, width: 1200, height: 630 };
          }
        }
        const dims = readWebpDimensions(join(PREVIEWS_ROOT, srcRel));
        return { rel: srcRel, width: dims.width, height: dims.height };
      };

      const template = indexAsset.source;

      // Update root index.html cover to real flagship cover with live catalog counts
      const rootCover = emitCover("index", flagshipCoverRel);
      indexAsset.source = renderShareHtml(template, {
        fileName: "index.html",
        depth: 0,
        title: "BOF3 Previews | Visual Compare Studio",
        description: `${tracks.length} tracks, ${shorts.length} HD motion clips, permutation matrices, and 241 audited spells for Breath of Fire III.`,
        canonicalPath: "",
        imageRel: rootCover.rel,
        imageWidth: rootCover.width,
        imageHeight: rootCover.height,
        imageAlt: "Breath of Fire III before/after preview studio",
      });

      // Emit /p/<slug>/index.html for every catalog track with per-track 1200x630 cover
      for (const track of tracks) {
        const srcRel = trackCoverMap.get(track.id) ?? flagshipCoverRel;
        const cover = emitCover(track.id, srcRel);
        const cleanTitle = cleanProse(track.title, 70);
        const desc = cleanProse(
          track.summary ?? `${cleanTitle} before/after visual comparison for Breath of Fire III.`,
          155,
        );
        const html = renderShareHtml(template, {
          fileName: `p/${track.id}/index.html`,
          depth: 2,
          title: `${cleanTitle} | BOF3 Previews`,
          description: desc,
          canonicalPath: `p/${track.id}/`,
          imageRel: cover.rel,
          imageWidth: cover.width,
          imageHeight: cover.height,
          imageAlt: cleanTitle,
        });
        this.emitFile({ type: "asset", fileName: `p/${track.id}/index.html`, source: html });
      }

      // Emit /studio/index.html and /studio/<tab>/index.html
      const studioCover = emitCover("studio", flagshipCoverRel);
      const studioRootHtml = renderShareHtml(template, {
        fileName: "studio/index.html",
        depth: 1,
        title: "Studio | BOF3 Previews",
        description:
          "Inspect layers, asset catalogs, live engine streams, scaling curves, mods, and local disc images in BOF3 Previews Studio.",
        canonicalPath: "studio/",
        imageRel: studioCover.rel,
        imageWidth: studioCover.width,
        imageHeight: studioCover.height,
        imageAlt: "BOF3 Previews Studio",
      });
      this.emitFile({ type: "asset", fileName: "studio/index.html", source: studioRootHtml });
      for (const tab of STUDIO_SHARE_TABS) {
        const html = renderShareHtml(template, {
          fileName: `studio/${tab.id}/index.html`,
          depth: 2,
          title: tab.title,
          description: cleanProse(tab.description, 155),
          canonicalPath: `studio/${tab.id}/`,
          imageRel: studioCover.rel,
          imageWidth: studioCover.width,
          imageHeight: studioCover.height,
          imageAlt: tab.title,
        });
        this.emitFile({ type: "asset", fileName: `studio/${tab.id}/index.html`, source: html });
      }

      // Emit /play/index.html
      const playCover = emitCover("play", flagshipCoverRel);
      const playHtml = renderShareHtml(template, {
        fileName: "play/index.html",
        depth: 1,
        title: "Play Live | BOF3 Previews Studio",
        description:
          "Run Breath of Fire III scenes live in-browser with local zero-copy disc streaming or a connected Studio Server.",
        canonicalPath: "play/",
        imageRel: playCover.rel,
        imageWidth: playCover.width,
        imageHeight: playCover.height,
        imageAlt: "BOF3 Previews Live Engine",
      });
      this.emitFile({ type: "asset", fileName: "play/index.html", source: playHtml });
    },
  };
}

function versionJsonPlugin(): Plugin {
  const body = JSON.stringify({ sha: BUILD_SHA, builtAt: BUILT_AT });
  return {
    name: "bof3-version-json",
    configureServer(server) {
      server.middlewares.use("/version.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(body);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: body,
      });
    },
  };
}

function buildCompareIndexJson(previewsDir: string): string | null {
  const catalogPath = join(previewsDir, "catalog.json");
  const shortsPath = join(previewsDir, "shorts/manifest.json");
  if (!existsSync(catalogPath) || !existsSync(shortsPath)) return null;

  const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
    tracks?: Array<{ id: string; manifest?: string }>;
  };
  const shorts = JSON.parse(readFileSync(shortsPath, "utf8")) as unknown;
  const manifests: Record<string, unknown> = {};

  for (const track of catalog.tracks ?? []) {
    if (!track.manifest) continue;
    const manifestPath = join(previewsDir, track.manifest);
    if (existsSync(manifestPath)) {
      manifests[track.id] = JSON.parse(readFileSync(manifestPath, "utf8")) as unknown;
    }
  }

  return JSON.stringify({
    schema: 1,
    catalog,
    shorts,
    manifests,
  });
}

function compareIndexPlugin(): Plugin {
  return {
    name: "bof3-compare-index",
    configureServer(server) {
      server.middlewares.use("/compare-index.json", (_req, res, next) => {
        const body = buildCompareIndexJson(PREVIEWS_ROOT);
        if (!body) {
          next();
          return;
        }
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(body);
      });
    },
    generateBundle() {
      const body = buildCompareIndexJson(PREVIEWS_ROOT);
      if (!body) return;
      this.emitFile({
        type: "asset",
        fileName: "compare-index.json",
        source: body,
      });
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: process.env.VITE_SKIP_PUBLIC_COPY === "1" ? false : "public/previews",
  plugins: [svelte(), tailwindcss(), compareIndexPlugin(), versionJsonPlugin(), sharePagesPlugin()],
  define: {
    __APP_BUILD_SHA__: JSON.stringify(BUILD_SHA),
    __APP_BUILT_AT__: JSON.stringify(BUILT_AT),
  },
  resolve: {
    alias: {
      $lib: fileURLToPath(new URL("./src/lib", import.meta.url)),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    manifest: true,
  },
});
