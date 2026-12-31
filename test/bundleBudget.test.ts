import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, type Rollup } from "vite";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAX_INITIAL_BOOT_JS_GZIP_BYTES = 140 * 1024; // 140 KiB gzip ceiling

interface ViteManifestEntry {
  file: string;
  src?: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
}

test("Vite production build meets <=140 KiB gzip boot budget, 0 lazy bytes, and emits clean pre-rendered share pages", async () => {
  const result = await build({
    configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
    logLevel: "silent",
    publicDir: false,
    build: {
      write: false,
      manifest: true,
    },
  });

  const output = (Array.isArray(result) ? result[0]! : result) as Rollup.RollupOutput;
  const byFile = new Map<string, Rollup.OutputChunk | Rollup.OutputAsset>();
  for (const item of output.output) {
    byFile.set(item.fileName, item);
  }

  const manifestAsset = byFile.get(".vite/manifest.json");
  assert.ok(manifestAsset && manifestAsset.type === "asset", "missing .vite/manifest.json");
  const manifest = JSON.parse(String(manifestAsset.source)) as Record<string, ViteManifestEntry>;
  const entry = manifest["index.html"];
  assert.ok(entry, "manifest missing index.html entry");

  // Walk ONLY static initial boot chunks reachable from index.html (never dynamicImports)
  const visitedKeys = new Set<string>();
  const initialChunkFiles = new Set<string>();
  const queue = ["index.html"];
  while (queue.length > 0) {
    const key = queue.pop()!;
    if (visitedKeys.has(key)) continue;
    visitedKeys.add(key);
    const node = manifest[key];
    if (!node) continue;
    if (node.file.endsWith(".js")) initialChunkFiles.add(node.file);
    for (const imp of node.imports ?? []) queue.push(imp);
  }

  let totalInitialGzip = 0;
  const initialModules = new Set<string>();
  for (const fileName of initialChunkFiles) {
    const chunk = byFile.get(fileName);
    assert.ok(chunk && chunk.type === "chunk", `missing chunk ${fileName}`);
    totalInitialGzip += gzipSync(Buffer.from(chunk.code, "utf8")).byteLength;
    for (const modId of Object.keys(chunk.modules)) {
      initialModules.add(modId.replace(/\\/g, "/"));
    }
  }

  assert.ok(
    totalInitialGzip <= MAX_INITIAL_BOOT_JS_GZIP_BYTES,
    `Initial boot JS gzip ${(totalInitialGzip / 1024).toFixed(1)} KiB exceeds 140.0 KiB budget (${[...initialChunkFiles].join(", ")})`,
  );

  // Assert 0 bytes of lazy Studio/Live/Matrix/Spells/Mod/Command/Lightbox chunks in initial boot
  const forbiddenInInitialBoot = [
    "StudioAuthoringWorkspace.svelte",
    "LiveEngineViewport.svelte",
    "MatrixWorkspace.svelte",
    "SpellsWorkspace.svelte",
    "StudioInputsSheet.svelte",
    "CommandMenu.svelte",
    "LightboxDialog.svelte",
    "SpellsExplorerList.svelte",
    "MobileDrawerSheet.svelte",
    "RunInGamePopover.svelte",
    "src/lib/studio/modCatalog.ts",
    "src/lib/studio/folderStore.ts",
    "src/lib/studio/streamHost.ts",
    "src/lib/studio/protocol.ts",
    "src/lib/search.ts",
    "node_modules/fuse.js/",
    "node_modules/@panzoom/",
    "node_modules/@tanstack/",
  ];
  for (const forbidden of forbiddenInInitialBoot) {
    const leaked = [...initialModules].find((id) => id.includes(forbidden));
    assert.equal(leaked, undefined, `Lazy module leaked into initial boot chunk: ${leaked}`);
  }

  // Assert pre-rendered /p/<slug>/, /studio/<tab>/, /play/ share pages & non-generic covers
  const catalog = JSON.parse(
    readFileSync(new URL("../public/previews/catalog.json", import.meta.url), "utf8"),
  ) as { tracks: Array<{ id: string }> };

  const rootHtml = byFile.get("index.html");
  assert.ok(rootHtml && rootHtml.type === "asset" && typeof rootHtml.source === "string");
  assert.doesNotMatch(rootHtml.source, /og-card\.png/, "root index.html must not reference generic og-card.png");
  assert.match(rootHtml.source, new RegExp(`${catalog.tracks.length} tracks`), "root index.html must embed live track count");

  const studioRoot = byFile.get("studio/index.html");
  assert.ok(studioRoot && studioRoot.type === "asset" && typeof studioRoot.source === "string", "missing studio/index.html");
  assert.doesNotMatch(studioRoot.source, /og-card\.png/);
  assert.match(studioRoot.source, /<meta name="bof3-base" content="\.\.\/">/);

  for (const track of catalog.tracks) {
    const pageFile = `p/${track.id}/index.html`;
    const asset = byFile.get(pageFile);
    assert.ok(asset && asset.type === "asset" && typeof asset.source === "string", `missing ${pageFile}`);
    assert.doesNotMatch(asset.source, /og-card\.png/, `${pageFile} must not reference generic og-card.png`);
    assert.doesNotMatch(asset.source, /[\u2014\u2013]/, `${pageFile} must not contain em/en dashes`);
    assert.match(
      asset.source,
      new RegExp(`<link rel="canonical" href="https://raulcorreia7\\.github\\.io/bof3-previews/p/${track.id}/">`),
      `${pageFile} missing clean canonical URL`,
    );
    assert.match(asset.source, /<meta name="bof3-base" content="\.\.\/\.\.\/">/, `${pageFile} missing bof3-base`);
    assert.match(asset.source, /src="\.\.\/\.\.\/assets\//, `${pageFile} missing depth-adjusted asset script`);
  }

  for (const tab of ["overview", "catalog", "engine", "scaling", "mods", "local-disc"]) {
    const pageFile = `studio/${tab}/index.html`;
    const asset = byFile.get(pageFile);
    assert.ok(asset && asset.type === "asset" && typeof asset.source === "string", `missing ${pageFile}`);
    assert.doesNotMatch(asset.source, /og-card\.png/);
    assert.match(asset.source, /<meta name="bof3-base" content="\.\.\/\.\.\/">/);
  }

  const playPage = byFile.get("play/index.html");
  assert.ok(playPage && playPage.type === "asset" && typeof playPage.source === "string", "missing play/index.html");
  assert.doesNotMatch(playPage.source, /og-card\.png/);
  assert.match(playPage.source, /<meta name="bof3-base" content="\.\.\/">/);
  assert.match(playPage.source, /src="\.\.\/assets\//);
  assert.ok(REPO_ROOT.length > 0);
});
