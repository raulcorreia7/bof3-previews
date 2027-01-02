import { createHash } from "node:crypto";
import { execFile, execFileSync, execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { fetchModCatalog, fetchPack } from "./src/lib/studio/modCatalog.ts";
import { RAW_GITHUB_BASE_URL } from "./src/lib/share.ts";
import type { OgSpec, ShareSpec, SiteConfig } from "./src/lib/model.ts";
import { CatalogSchema, SiteConfigSchema } from "./src/lib/schema.ts";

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

export function cleanProse(raw: string, maxLen = 155): string {
  const singleLine = raw
    .replace(/[\u2014\u2013]/g, " - ")
    .replace(/\s+\/\s+/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
  if (singleLine.length <= maxLen) return singleLine;

  // Match sentence endings '.', '!', '?' ONLY when followed by whitespace or end-of-string
  // so decimals and version tokens ('7.05', '0.005', 'v1.4.1', '0.17.1', '0.96x') never split mid-number.
  const sentenceRe = /[.!?](?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceRe.exec(singleLine)) !== null) {
    const endIdx = match.index + 1;
    if (endIdx > maxLen) break;
    const candidate = singleLine.slice(0, endIdx).trim();
    if (candidate.length >= 45) return candidate;
  }

  const cut = singleLine.slice(0, maxLen - 3);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s-]+$/, "")}...`;
}

const DEFAULT_OG_VF = "scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630";

export function compileOgFilter(og?: OgSpec): string {
  if (!og) return DEFAULT_OG_VF;
  let cropPrefix = "";
  if (og.crop) {
    const { x, y, w, h } = og.crop;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      x < 0 ||
      y < 0 ||
      w <= 0 ||
      h <= 0
    ) {
      throw new Error(`Invalid OG crop coordinates: ${JSON.stringify(og.crop)}`);
    }
    cropPrefix = `crop=${Math.round(w)}:${Math.round(h)}:${Math.round(x)}:${Math.round(y)},`;
  }
  if (og.mode === "card") {
    const padColor = og.padColor ?? "#131a26";
    if (!/^#[0-9a-fA-F]{6}$/.test(padColor)) {
      throw new Error(`Invalid OG padColor hex: ${padColor}`);
    }
    return `${cropPrefix}scale=1168:600:force_original_aspect_ratio=decrease:flags=lanczos,pad=1200:630:(ow-iw)/2:(oh-ih)/2:color=${padColor}`;
  }
  if (cropPrefix) {
    return `${cropPrefix}scale=1200:630:flags=lanczos`;
  }
  return DEFAULT_OG_VF;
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

async function renderOgCover1200x630(srcAbsPath: string, vf = DEFAULT_OG_VF): Promise<Buffer> {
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
      vf,
      "-c:v",
      "libwebp",
      "-quality",
      "88",
      "-compression_level",
      "6",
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
    title: "Studio Overview | BOF3 Studio",
    description: "Inspect layers, workspace stats, and live visual overrides in BOF3 Studio.",
  },
  {
    id: "catalog",
    title: "Asset Catalog | BOF3 Studio",
    description: "Browse and inspect Breath of Fire III textures, sprites, and binary asset records.",
  },
  {
    id: "engine",
    title: "Fields & scripts | BOF3 Studio",
    description: "Edit field maps, move models and try Luau scripts in the live game view.",
  },
  {
    id: "scaling",
    title: "Scaling Simulator | BOF3 Studio",
    description: "Preview encounter and stat scaling curves for Breath of Fire III mod packs.",
  },
  {
    id: "mods",
    title: "Render & Mods | BOF3 Studio",
    description: "Inspect render overrides, mod catalogs, and active pack substitutions.",
  },
  {
    id: "local-disc",
    title: "Local Disc Inspector | BOF3 Studio",
    description: "Inspect a local Breath of Fire III disc image in-browser with zero uploads.",
  },
];

function resolveDefaultProject(previewsDir: string): string {
  const sitePath = join(previewsDir, "site.json");
  if (!existsSync(sitePath)) return "";
  const siteConfig = SiteConfigSchema.parse(JSON.parse(readFileSync(sitePath, "utf8")));
  if (
    siteConfig.defaultProject &&
    Object.prototype.hasOwnProperty.call(siteConfig.projects, siteConfig.defaultProject)
  ) {
    return siteConfig.defaultProject;
  }
  return Object.keys(siteConfig.projects)[0] ?? "";
}

function collectMatrixProjects(previewsDir: string, defaultProject: string): string[] {
  const matrixPath = join(previewsDir, "matrix.json");
  if (!existsSync(matrixPath)) return [];
  const raw = JSON.parse(readFileSync(matrixPath, "utf8")) as {
    datasets?: Array<{ project?: string }>;
  };
  const projects = new Set<string>();
  for (const ds of raw.datasets ?? []) {
    const project = ds.project || defaultProject;
    if (project) projects.add(project);
  }
  return [...projects];
}

function readSpellIndexSummary(
  previewsDir: string,
  defaultProject: string,
): { spellCount: number; spellProjects: string[] } {
  const spellsPath = join(previewsDir, "spells/manifest.json");
  if (!existsSync(spellsPath)) return { spellCount: 0, spellProjects: [] };
  const raw = JSON.parse(readFileSync(spellsPath, "utf8")) as {
    project?: string;
    projects?: string[];
    spells?: Array<{ project?: string }>;
  };
  const spells = raw.spells ?? [];
  if (spells.length === 0) return { spellCount: 0, spellProjects: [] };
  const projects = new Set<string>();
  for (const p of raw.projects ?? []) projects.add(p);
  if (raw.project) projects.add(raw.project);
  for (const sp of spells) {
    if (sp.project) projects.add(sp.project);
  }
  if (projects.size === 0 && defaultProject) projects.add(defaultProject);
  return { spellCount: spells.length, spellProjects: [...projects] };
}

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
      const sitePath = join(PREVIEWS_ROOT, "site.json");
      const shortsPath = join(PREVIEWS_ROOT, "shorts/manifest.json");
      if (!existsSync(catalogPath)) return;

      const catalog = CatalogSchema.parse(JSON.parse(readFileSync(catalogPath, "utf8")));
      const siteConfig: SiteConfig | null = existsSync(sitePath)
        ? SiteConfigSchema.parse(JSON.parse(readFileSync(sitePath, "utf8")))
        : null;
      const shorts = existsSync(shortsPath)
        ? ((JSON.parse(readFileSync(shortsPath, "utf8")) as { shorts?: ShortSeed[] }).shorts ?? [])
        : [];
      const tracks = catalog.tracks;

      const resolveTrackShare = (track: (typeof tracks)[number]): ShareSpec => {
        let manifestShare: ShareSpec | undefined;
        if (track.manifest) {
          const manifestPath = join(PREVIEWS_ROOT, track.manifest);
          if (existsSync(manifestPath)) {
            const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as { share?: ShareSpec };
            manifestShare = raw.share;
          }
        }
        return {
          summary: manifestShare?.summary ?? track.share?.summary,
          og:
            track.share?.og || manifestShare?.og
              ? { ...track.share?.og, ...manifestShare?.og }
              : undefined,
        };
      };

      const resolveCoverJob = (ogSpec: OgSpec | undefined, fallbackRel: string): { srcRel: string; vf: string } => {
        const cleanOverrideSrc = ogSpec?.src?.replace(/^\.\//, "").replace(/^\/+/, "");
        const candidateRel =
          cleanOverrideSrc && existsSync(join(PREVIEWS_ROOT, cleanOverrideSrc))
            ? cleanOverrideSrc
            : fallbackRel;
        return { srcRel: candidateRel, vf: compileOgFilter(ogSpec) };
      };

      const trackCoverMap = new Map<string, string>();
      const trackShareMap = new Map<string, ShareSpec>();
      let flagshipCoverRel: string | null = null;
      for (const track of tracks) {
        trackShareMap.set(track.id, resolveTrackShare(track));
        const coverRel = resolveTrackCoverRel(track, shorts);
        if (coverRel) {
          trackCoverMap.set(track.id, coverRel);
          if (!flagshipCoverRel) flagshipCoverRel = coverRel;
        }
      }
      if (!flagshipCoverRel) return;

      const coverJobs = new Map<string, { srcRel: string; vf: string }>();
      const registerJob = (ogSpec: OgSpec | undefined, fallbackRel: string): string => {
        const job = resolveCoverJob(ogSpec, fallbackRel);
        const key = `${job.srcRel}|${job.vf}`;
        if (!coverJobs.has(key)) coverJobs.set(key, job);
        return key;
      };

      const indexJobKey = registerJob(siteConfig?.landingCovers.index, flagshipCoverRel);
      const studioJobKey = registerJob(siteConfig?.landingCovers.studio, flagshipCoverRel);
      const playJobKey = registerJob(siteConfig?.landingCovers.play, flagshipCoverRel);
      const trackJobKeys = new Map<string, string>();
      for (const track of tracks) {
        const share = trackShareMap.get(track.id);
        trackJobKeys.set(
          track.id,
          registerJob(share?.og, trackCoverMap.get(track.id) ?? flagshipCoverRel),
        );
      }

      const requireOgCovers = process.env.BOF3_REQUIRE_OG_COVERS === "1";
      const ffmpegOk = hasFfmpeg();
      if (requireOgCovers && !ffmpegOk) {
        throw new Error(
          "BOF3_REQUIRE_OG_COVERS=1 requires ffmpeg on PATH to emit 1200x630 dist/og/*.webp covers",
        );
      }
      const encodedCache = new Map<string, Buffer>();
      if (ffmpegOk) {
        const entries = [...coverJobs.entries()];
        const concurrency = Math.max(4, availableParallelism());
        const buffers = await mapPool(entries, concurrency, ([, job]) =>
          renderOgCover1200x630(join(PREVIEWS_ROOT, job.srcRel), job.vf),
        );
        for (let i = 0; i < entries.length; i += 1) {
          const buf = buffers[i]!;
          if (
            buf.byteLength < 30 ||
            buf.toString("ascii", 0, 4) !== "RIFF" ||
            buf.toString("ascii", 8, 12) !== "WEBP"
          ) {
            throw new Error(
              `Invalid WebP OG cover generated for ${entries[i]![1].srcRel} (${buf.byteLength} B)`,
            );
          }
          encodedCache.set(entries[i]![0], buf);
        }
      }

      const emitCover = (slug: string, jobKey: string): { rel: string; width: number; height: number } => {
        const job = coverJobs.get(jobKey)!;
        if (ffmpegOk) {
          const buf = encodedCache.get(jobKey);
          if (buf && buf.byteLength > 0) {
            const fileName = `og/${slug}.webp`;
            this.emitFile({ type: "asset", fileName, source: buf });
            return { rel: fileName, width: 1200, height: 630 };
          }
        }
        if (requireOgCovers) {
          throw new Error(
            `BOF3_REQUIRE_OG_COVERS=1: missing generated og/${slug}.webp for ${job.srcRel}`,
          );
        }
        const dims = readWebpDimensions(join(PREVIEWS_ROOT, job.srcRel));
        return { rel: job.srcRel, width: dims.width, height: dims.height };
      };

      const template = indexAsset.source;

      // Update root index.html cover to real flagship cover with live catalog counts
      const defaultProject = resolveDefaultProject(PREVIEWS_ROOT);
      const { spellCount } = readSpellIndexSummary(PREVIEWS_ROOT, defaultProject);
      const spellsClause = spellCount > 0 ? `, and ${spellCount} audited spells` : "";
      const rootCover = emitCover("index", indexJobKey);
      indexAsset.source = renderShareHtml(template, {
        fileName: "index.html",
        depth: 0,
        title: "BOF3 Studio | Visual comparisons",
        description: `${tracks.length} tracks, ${shorts.length} HD motion clips, permutation matrices${spellsClause} for Breath of Fire III.`,
        canonicalPath: "",
        imageRel: rootCover.rel,
        imageWidth: rootCover.width,
        imageHeight: rootCover.height,
        imageAlt: "Breath of Fire III before/after preview studio",
      });

      // Emit /p/<slug>/index.html for every catalog track with per-track 1200x630 cover
      for (const track of tracks) {
        const cover = emitCover(track.id, trackJobKeys.get(track.id)!);
        const cleanTitle = cleanProse(track.title, 70);
        const shareSummary = trackShareMap.get(track.id)?.summary;
        const desc = cleanProse(
          shareSummary ??
            track.summary ??
            `${cleanTitle} before/after visual comparison for Breath of Fire III.`,
          155,
        );
        const html = renderShareHtml(template, {
          fileName: `p/${track.id}/index.html`,
          depth: 2,
          title: `${cleanTitle} | BOF3 Studio`,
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
      const studioCover = emitCover("studio", studioJobKey);
      const studioRootHtml = renderShareHtml(template, {
        fileName: "studio/index.html",
        depth: 1,
        title: "Workbench | BOF3 Studio",
        description:
          "Inspect layers, asset catalogs, live engine streams, scaling curves, mods, and local disc images in BOF3 Studio.",
        canonicalPath: "studio/",
        imageRel: studioCover.rel,
        imageWidth: studioCover.width,
        imageHeight: studioCover.height,
        imageAlt: "BOF3 Studio",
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
      const playCover = emitCover("play", playJobKey);
      const playHtml = renderShareHtml(template, {
        fileName: "play/index.html",
        depth: 1,
        title: "Play Live | BOF3 Studio",
        description:
          "Run Breath of Fire III scenes live in-browser with local zero-copy disc streaming or a connected Studio Server.",
        canonicalPath: "play/",
        imageRel: playCover.rel,
        imageWidth: playCover.width,
        imageHeight: playCover.height,
        imageAlt: "BOF3 Studio Live Engine",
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

function readCompareData(previewsDir: string) {
  const catalogPath = join(previewsDir, "catalog.json");
  const shortsPath = join(previewsDir, "shorts/manifest.json");
  if (!existsSync(catalogPath) || !existsSync(shortsPath)) return null;

  const catalog = JSON.parse(readFileSync(catalogPath, "utf8")) as {
    tracks?: PagesTrack[];
  };
  const shorts = JSON.parse(readFileSync(shortsPath, "utf8")) as { shorts?: ShortSeed[] };
  const manifests: Record<string, unknown> = {};

  for (const track of catalog.tracks ?? []) {
    if (!track.manifest) continue;
    const manifestPath = join(previewsDir, track.manifest);
    if (existsSync(manifestPath)) {
      manifests[track.id] = JSON.parse(readFileSync(manifestPath, "utf8")) as unknown;
    }
  }

  return { catalog, shorts, manifests };
}

function buildCompareIndexJson(previewsDir: string): string | null {
  const data = readCompareData(previewsDir);
  if (!data) return null;
  const defaultProject = resolveDefaultProject(previewsDir);
  const matrixProjects = collectMatrixProjects(previewsDir, defaultProject);
  const { spellCount, spellProjects } = readSpellIndexSummary(previewsDir, defaultProject);

  return JSON.stringify({
    schema: 1,
    ...data,
    meta: {
      matrixProjects,
      spellProjects,
      spellCount,
    },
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

const PAGES_SHA = process.env.BOF3_PAGES_SHA;
const MAX_PAGES_BYTES = 900_000_000;
const ARCHIVE_STILL_BYTES = 500_000;

function pagesSize(dir: string): number {
  let total = 0;
  for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) total += statSync(join(file.parentPath, file.name)).size;
  }
  return total;
}

const isMedia = (path: string) => /\.(webp|mp4)$/.test(path);
const LOCAL_TRACKS = 5;
const TARGET_PAGES_BYTES = 745_000_000; // Leave room for redirects and the generated comparison index.

type PagesTrack = CatalogTrackSeed & { updated_at?: string; archived?: boolean; share?: ShareSpec };

function collectMedia(order: Map<string, number>, rank: number, base: string, value: unknown): void {
  if (typeof value === "string" && isMedia(value)) {
    const path = posix.join(base, value);
    // Shared shots inherit their most recent use, independent of catalog order.
    order.set(path, Math.max(order.get(path) ?? 0, rank));
  } else if (value && typeof value === "object") {
    for (const child of Object.values(value)) collectMedia(order, rank, base, child);
  }
}

function trackDate(track: PagesTrack) {
  return Date.parse(track.updated_at ?? "") || 0;
}

function pagesMediaOrder(root: string) {
  const data = readCompareData(root);
  if (!data) throw new Error("Missing Pages gallery metadata");
  const tracks = data.catalog.tracks ?? [];
  const shorts = data.shorts.shorts ?? [];
  const order = new Map<string, number>();
  const site = join(root, "site.json");
  if (existsSync(site)) {
    const config = SiteConfigSchema.parse(JSON.parse(readFileSync(site, "utf8")));
    collectMedia(order, Infinity, "", config.landingCovers);
  }
  const dated = tracks.filter(t => trackDate(t) && !t.archived).sort((a, b) => trackDate(b) - trackDate(a));
  const recent = new Set(dated.slice(0, LOCAL_TRACKS));
  for (const track of tracks) {
    if (!track.manifest) continue;
    const rank = recent.has(track) ? Infinity : trackDate(track);
    const manifest = data.manifests[track.id] as { share?: ShareSpec } | undefined;
    if (!manifest) continue;
    collectMedia(order, rank, posix.dirname(track.manifest), manifest);
    collectMedia(order, rank, "", shorts.filter(short => short.related_track === track.id));
    collectMedia(order, Infinity, "", manifest.share?.og?.src ?? track.share?.og?.src);
  }
  return order;
}

function largeStill(src: string, bytes: number) {
  return bytes >= ARCHIVE_STILL_BYTES && src.endsWith(".webp") && !src.endsWith("-crop.webp")
    && !existsSync(src.replace(/\.webp$/, ".mp4"));
}

// Keep each published filename navigable, but ship shared posters and control clips once.
function mediaAliases(root: string, files: Map<string, number>, order: Map<string, number>) {
  const aliases = new Map<string, string>();
  const bySize = Map.groupBy([...files.keys()].filter(isMedia), file => file.slice(-4) + files.get(file));
  for (const group of bySize.values()) {
    if (group.length < 2) continue;
    const sources = new Map<string, string>();
    const rank = (path: string) => order.get(path) ?? 0;
    for (const file of group.sort().sort((a, b) => rank(b) - rank(a))) {
      const digest = createHash("sha256").update(readFileSync(join(root, file))).digest("hex");
      const source = sources.get(digest);
      if (source) aliases.set(file, source);
      else sources.set(digest, file);
    }
  }
  return aliases;
}

function pagesInventory(root: string) {
  const files = new Map<string, number>();
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const src = join(file.parentPath, file.name);
    files.set(relative(root, src).replaceAll("\\", "/"), statSync(src).size);
  }
  return files;
}

function planPagesArchive(root: string, total: number) {
  const order = pagesMediaOrder(root);
  const files = pagesInventory(root);
  const aliases = mediaAliases(root, files, order);
  const archive = new Set<string>();
  const cold: { path: string; bytes: number; rank: number; video: boolean }[] = [];
  if (total > MAX_PAGES_BYTES) throw new Error(`Pages build is ${total} bytes before media`);
  for (const [path, bytes] of files) {
    if (aliases.has(path)) continue;
    const rank = order.get(path);
    if (rank !== Infinity && largeStill(join(root, path), bytes)) {
      archive.add(path);
      continue;
    }
    total += bytes;
    if (rank !== undefined && Number.isFinite(rank)) cold.push({ path, bytes, rank, video: path.endsWith(".mp4") });
  }
  cold.sort((a, b) => Number(a.video) - Number(b.video) || a.rank - b.rank || (a.path < b.path ? -1 : 1));
  for (const file of cold) {
    if (total <= TARGET_PAGES_BYTES) break;
    archive.add(file.path);
    total -= file.bytes;
  }
  return { archive, aliases, files };
}

function archiveMedia(dest: string, url: string): void {
  // Old bookmarks navigate here. Gallery assets and embeds use the pinned URL directly.
  mkdirSync(dest, { recursive: true });
  const html = `<!doctype html><meta http-equiv="refresh" content="0;url=${url}">` +
    `<link rel="canonical" href="${url}"><a href="${url}">View media</a>`;
  writeFileSync(join(dest, "index.html"), html);
}

function rewritePagesMetadata(dir: string, files: string[], archived: Map<string, string>): void {
  for (const file of files) {
    const path = join(dir, file);
    const data: unknown = JSON.parse(readFileSync(path, "utf8"), (_, value: unknown) => {
      if (typeof value !== "string" || !isMedia(value)) return value;
      // Track assets are manifest-relative. Shared covers and matrix assets are root-relative.
      return archived.get(posix.join(posix.dirname(file), value)) ?? archived.get(value) ?? value;
    });
    writeFileSync(path, JSON.stringify(data));
  }

  const index = buildCompareIndexJson(dir);
  if (!index) throw new Error("Missing Pages gallery metadata");
  writeFileSync(join(dir, "compare-index.json"), index);
}

function writePagesMedia(root: string, dir: string, raw: string, plan: ReturnType<typeof planPagesArchive>) {
  const { archive, aliases, files } = plan;
  const archived = new Map<string, string>();
  const metadata: string[] = [];

  for (const file of files.keys()) {
    const dest = join(dir, file);
    const source = aliases.get(file) ?? file;
    if (archive.has(source) || source !== file) {
      const url = (archive.has(source) ? raw : SITE_ORIGIN) + source.split("/").map(encodeURIComponent).join("/");
      archived.set(file, url);
      archiveMedia(dest, url);
    } else {
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(join(root, file), dest);
      if (file.endsWith(".json")) metadata.push(file);
    }
  }

  return { metadata, archived };
}

export function packagePages(root: string, dir: string, sha: string): void {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("BOF3_PAGES_SHA requires a full commit SHA");
  const raw = RAW_GITHUB_BASE_URL.replace("/main/", `/${sha}/`);
  const plan = planPagesArchive(root, existsSync(dir) ? pagesSize(dir) : 0);
  const { metadata, archived } = writePagesMedia(root, dir, raw, plan);
  rewritePagesMetadata(dir, metadata, archived);
  const bytes = pagesSize(dir);
  if (bytes > MAX_PAGES_BYTES) throw new Error(`Pages build is ${bytes} bytes, limit ${MAX_PAGES_BYTES}`);
  console.log(`Pages build: ${bytes} bytes, ${archived.size} redirects, ${plan.aliases.size} duplicate media files`);
}

function pagesPlugin(sha: string): Plugin {
  return {
    name: "bof3-pages",
    apply: "build",
    writeBundle({ dir }) {
      if (!dir) throw new Error("Missing Pages output directory");
      packagePages(PREVIEWS_ROOT, dir, sha);
    },
  };
}

// Release downloads redirect across origins. Serve only the pinned public data packs locally.
async function publicPacks() {
  const revision = "669b44267ad4f25efb865f2bf8c0f2810785d292";
  const catalog = await fetchModCatalog(`https://raw.githubusercontent.com/raulcorreia7/bof3-mods/${revision}/catalog.toml`);
  let source = catalog.source;
  const files = new Map<string, Uint8Array>();
  await Promise.all(catalog.packs.map(async pack => {
    if (pack.category === "movie") return;
    const { filename, bytes } = await fetchPack(pack);
    files.set(filename, bytes);
    source = source.replace(pack.url, filename);
  }));
  files.set("catalog.toml", new TextEncoder().encode(source));
  return files;
}

function publicPackPlugin(): Plugin {
  return {
    name: "public-mod-packs",
    configureServer(server) {
      let files: ReturnType<typeof publicPacks> | undefined;
      server.middlewares.use("/packs", async (req, res, next) => {
        try {
          const file = (await (files ??= publicPacks())).get(req.url?.slice(1) ?? "");
          if (!file) return next();
          res.end(file);
        } catch (error) {
          files = undefined;
          next(error);
        }
      });
    },
    async generateBundle() {
      for (const [name, source] of await publicPacks()) {
        this.emitFile({ type: "asset", fileName: `packs/${name}`, source });
      }
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: PAGES_SHA || process.env.VITE_SKIP_PUBLIC_COPY === "1" ? false : "public/previews",
  plugins: [
    svelte(),
    tailwindcss(),
    PAGES_SHA ? pagesPlugin(PAGES_SHA) : compareIndexPlugin(),
    publicPackPlugin(),
    versionJsonPlugin(),
    sharePagesPlugin(),
  ],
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
