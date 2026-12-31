import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

  // Verify zero ellipsized descriptions across all emitted HTML share pages
  for (const [fileName, item] of byFile.entries()) {
    if (!fileName.endsWith(".html") || item.type !== "asset" || typeof item.source !== "string") continue;
    for (const pattern of [
      /<meta name="description" content="([^"]*)">/,
      /<meta property="og:description" content="([^"]*)">/,
    ]) {
      const m: RegExpMatchArray | null = item.source.match(pattern);
      const descText: string = m?.[1] ?? "";
      assert.ok(descText.length > 0, `${fileName} missing description meta (${pattern})`);
      assert.ok(
        !descText.endsWith("..."),
        `${fileName} has truncated ellipsized description: "${descText}"`,
      );
      assert.ok(
        descText.length <= 160,
        `${fileName} description exceeds 160 chars (${descText.length}): "${descText}"`,
      );
    }
  }

  // Verify all emitted 1200x630 WebP OG covers have zero >=90% black 48x25 corners when ffmpeg is present
  let ffmpegAvailable = false;
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    ffmpegAvailable = true;
  } catch {
    ffmpegAvailable = false;
  }
  if (ffmpegAvailable) {
    const ogAssets = [...byFile.entries()].filter(
      ([name, item]) => name.startsWith("og/") && name.endsWith(".webp") && item.type === "asset",
    );
    assert.ok(ogAssets.length >= catalog.tracks.length + 3, `expected >=${catalog.tracks.length + 3} OG covers`);
    const W = 1200;
    const H = 630;
    const corners: Array<[string, number, number, number, number]> = [
      ["TL", 0, 0, 48, 25],
      ["TR", W - 48, 0, W, 25],
      ["BL", 0, H - 25, 48, H],
      ["BR", W - 48, H - 25, W, H],
    ];
    const failures: string[] = [];
    for (const [name, item] of ogAssets) {
      if (item.type !== "asset") continue;
      const webpBuf = Buffer.isBuffer(item.source)
        ? item.source
        : Buffer.from(item.source as Uint8Array);
      const rgb = execFileSync(
        "ffmpeg",
        ["-v", "error", "-i", "pipe:0", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
        { input: webpBuf, maxBuffer: 8 * 1024 * 1024 },
      );
      assert.equal(rgb.byteLength, W * H * 3, `${name} decoded size must be 1200x630 RGB24`);
      const bad: string[] = [];
      for (const [label, x0, y0, x1, y1] of corners) {
        let dark = 0;
        let total = 0;
        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x < x1; x += 1) {
            const idx = (y * W + x) * 3;
            total += 1;
            if (rgb[idx]! <= 3 && rgb[idx + 1]! <= 3 && rgb[idx + 2]! <= 3) dark += 1;
          }
        }
        if (dark / total >= 0.9) bad.push(label);
      }
      if (bad.length > 0) failures.push(`${name}: black corners [${bad.join(",")}]`);

      // Structural framing guard for rmlui-classic-skin: keep #131a26 top/bottom padding
      // and ensure the top help-panel border starts inside the frame without clipping.
      if (name === "og/rmlui-classic-skin.webp") {
        for (const padY of [4, H - 5]) {
          let rSum = 0;
          let gSum = 0;
          let bSum = 0;
          const samples = 600;
          for (let x = 300; x < 900; x += 1) {
            const idx = (padY * W + x) * 3;
            rSum += rgb[idx]!;
            gSum += rgb[idx + 1]!;
            bSum += rgb[idx + 2]!;
          }
          assert.ok(
            Math.abs(rSum / samples - 19) <= 10 &&
              Math.abs(gSum / samples - 26) <= 10 &&
              Math.abs(bSum / samples - 38) <= 10,
            `${name} missing #131a26 padding at y=${padY} (avg RGB=${(rSum / samples).toFixed(1)},${(gSum / samples).toFixed(1)},${(bSum / samples).toFixed(1)})`,
          );
        }

        let marginBrightSum = 0;
        let marginPixels = 0;
        for (let y = 20; y <= 25; y += 1) {
          for (let x = 300; x < 900; x += 1) {
            const idx = (y * W + x) * 3;
            marginBrightSum += Math.max(rgb[idx]!, rgb[idx + 1]!, rgb[idx + 2]!);
            marginPixels += 1;
          }
        }
        assert.ok(
          marginBrightSum / marginPixels <= 15,
          `${name} top help-panel margin appears clipped at y=20..25 (mean max-channel=${(marginBrightSum / marginPixels).toFixed(1)})`,
        );

        let borderBrightPixels = 0;
        for (let y = 28; y <= 45; y += 1) {
          for (let x = 300; x < 900; x += 1) {
            const idx = (y * W + x) * 3;
            if (Math.max(rgb[idx]!, rgb[idx + 1]!, rgb[idx + 2]!) >= 90) {
              borderBrightPixels += 1;
            }
          }
        }
        assert.ok(
          borderBrightPixels >= 50,
          `${name} missing visible top help-panel border/header in y=28..45 (brightPixels=${borderBrightPixels})`,
        );
      }
    }
    assert.deepEqual(failures, [], `OG covers with black corners:\n${failures.join("\n")}`);
  }

  assert.ok(REPO_ROOT.length > 0);
});
