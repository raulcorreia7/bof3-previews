import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const PREVIEWS_ROOT = fileURLToPath(new URL("./public/previews", import.meta.url));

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
  plugins: [svelte(), tailwindcss(), compareIndexPlugin(), versionJsonPlugin()],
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
  },
});
