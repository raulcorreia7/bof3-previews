import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, type Rollup } from "vite";
import { cleanProse, compileOgFilter, packagePages } from "../vite.config.ts";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAX_INITIAL_BOOT_JS_GZIP_BYTES = 140 * 1024; // 140 KiB gzip ceiling

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkSourceFiles(full));
    else out.push(full);
  }
  return out;
}

test("cleanProse preserves decimals and version tokens without mid-number sentence truncation", () => {
  const motionSummary =
    "The 1280x720 motion pair runs 7.05 seconds with 0.005 s audio/video drift and 0.96x center luma on v1.4.1 builds. Extra detail pushes this string well past 155 characters.";
  assert.equal(
    cleanProse(motionSummary, 155),
    "The 1280x720 motion pair runs 7.05 seconds with 0.005 s audio/video drift and 0.96x center luma on v1.4.1 builds.",
  );

  const releaseSummary =
    "Release 0.17.1 calibrates 1.0x neutral sun cascades and 7.05 s real-audio captures across all 35 bosses. Follow-up verification notes continue past the 155-character limit.";
  assert.equal(
    cleanProse(releaseSummary, 155),
    "Release 0.17.1 calibrates 1.0x neutral sun cascades and 7.05 s real-audio captures across all 35 bosses.",
  );

  const shortLead =
    "v1.4.1 update. Ships 7.05 s captures and 0.17.1 shadow fixes with 0.96x luma parity across Cedar Woods. Trailing audit numbers and extra notes push this description well beyond 155 characters.";
  assert.equal(
    cleanProse(shortLead, 155),
    "v1.4.1 update. Ships 7.05 s captures and 0.17.1 shadow fixes with 0.96x luma parity across Cedar Woods.",
  );
});

test("src/ and vite.config.ts are 100% data-driven with zero hardcoded track slugs, magic 241 counts, or launcher/repo tables", () => {
  const viteSrc = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
  assert.match(viteSrc, /base:\s*["']\.\/["']/, "vite.config.ts must use relative base './'");
  assert.doesNotMatch(viteSrc, /\bSHARE_SUMMARIES\b/, "vite.config.ts must not hardcode SHARE_SUMMARIES");
  assert.doesNotMatch(viteSrc, /\bOG_COVER_OVERRIDES\b/, "vite.config.ts must not hardcode OG_COVER_OVERRIDES");

  const reproSrc = readFileSync(new URL("../src/lib/repro.ts", import.meta.url), "utf8");
  assert.doesNotMatch(reproSrc, /track\.id\s*===\s*"modern-assets"/, "repro.ts must not special-case track IDs");
  assert.doesNotMatch(reproSrc, /dataset\.id\s*===\s*"wave4"/, "repro.ts must not special-case dataset ID wave4");
  assert.doesNotMatch(reproSrc, /bof3-enhanced/, "repro.ts must not hardcode bof3-enhanced launcher");

  const popoverSrc = readFileSync(
    new URL("../src/lib/components/studio/RunInGamePopover.svelte", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(popoverSrc, /bof3-enhanced/, "RunInGamePopover.svelte must not hardcode bof3-enhanced");

  const workbenchSrc = readFileSync(new URL("../src/lib/workbench.ts", import.meta.url), "utf8");
  assert.doesNotMatch(workbenchSrc, /\b(?:PUBLIC_PR_REPOS|REPO_LINKS)\b/, "workbench.ts must read repos from site.json");

  const schemaSrc = readFileSync(new URL("../src/lib/schema.ts", import.meta.url), "utf8");
  assert.doesNotMatch(schemaSrc, /\bPROJECTS\s*=\s*\[/, "schema.ts must not hardcode PROJECTS list");

  const modelSrc = readFileSync(new URL("../src/lib/model.ts", import.meta.url), "utf8");
  assert.doesNotMatch(modelSrc, /\bPROJECT_LABELS\s*:\s*Record/, "model.ts must derive PROJECT_LABELS from site.json");

  const studioWorkbenchSrc = readFileSync(
    new URL("../src/lib/components/studio/StudioWorkbench.svelte", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    studioWorkbenchSrc,
    /urlState\.project\s*===\s*["'](?:enhanced|assets|openbof3)["']/,
    "StudioWorkbench.svelte must derive hasMatrix/hasSpells from manifest data",
  );

  // Walk ALL files in src/ and vite.config.ts: zero magic '241' spell counts & zero hardcoded track slugs
  const catalog = JSON.parse(
    readFileSync(new URL("../public/previews/catalog.json", import.meta.url), "utf8"),
  ) as { tracks: Array<{ id: string }> };
  const forbiddenSlugs = [
    ...catalog.tracks.map((t) => t.id),
    "wave4-materials",
    "ryu-adult-3d",
    "openbof3-",
  ];
  const auditedFiles = [...walkSourceFiles(join(REPO_ROOT, "src")), join(REPO_ROOT, "vite.config.ts")];
  for (const file of auditedFiles) {
    const content = readFileSync(file, "utf8");
    assert.doesNotMatch(content, /\b241\b/, `Hardcoded magic spell count 241 found in ${file}`);
    for (const slug of forbiddenSlugs) {
      assert.ok(!content.includes(slug), `Hardcoded track slug "${slug}" found in ${file}`);
    }
  }

  assert.equal(
    compileOgFilter({ crop: { x: 0, y: 10, w: 1280, h: 672 } }),
    "crop=1280:672:0:10,scale=1200:630:flags=lanczos",
  );
  assert.equal(
    compileOgFilter({ crop: { x: 154, y: 38, w: 970, h: 642 }, mode: "card", padColor: "#131a26" }),
    "crop=970:642:154:38,scale=1168:600:force_original_aspect_ratio=decrease:flags=lanczos,pad=1200:630:(ow-iw)/2:(oh-ih)/2:color=#131a26",
  );
  assert.throws(() => compileOgFilter({ crop: { x: -1, y: 0, w: 100, h: 100 } }));
  assert.throws(() => compileOgFilter({ mode: "card", padColor: "red;rm -rf /" }));
});

test("Pages pins large stills in both indexes, keeps video proofs local and counts the whole site", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "pages-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "previews");
  const out = join(temp, "dist");
  const sha = "a".repeat(40);
  mkdirSync(join(root, "shorts"), { recursive: true });
  mkdirSync(join(root, "scene"));
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ tracks: [{ id: "scene", manifest: "scene/manifest.json" }] }));
  writeFileSync(join(root, "shorts/manifest.json"), "{}");
  const entry = { before: "old frame.webp", after: "../shot.webp", clip: "../shot.mp4", zoom: "../shot-crop.webp" };
  writeFileSync(join(root, "scene/manifest.json"), JSON.stringify({ entries: [entry] }));
  for (const path of ["scene/old frame.webp", "shot.webp", "shot-crop.webp", "shot.mp4"]) {
    writeFileSync(join(root, path), Buffer.alloc(550_000, path));
  }

  writeFileSync(join(root, "z-repeat.mp4"), readFileSync(join(root, "shot.mp4")));
  assert.throws(() => packagePages(root, out, "main"), /full commit SHA/);
  packagePages(root, out, sha);
  const before = `https://raw.githubusercontent.com/raulcorreia7/bof3-previews/${sha}/public/previews/scene/old%20frame.webp`;
  const manifest = JSON.parse(readFileSync(join(out, "scene/manifest.json"), "utf8"));
  const index = JSON.parse(readFileSync(join(out, "compare-index.json"), "utf8"));
  assert.deepEqual(manifest.entries, [{ ...entry, before }]);
  assert.deepEqual(index.manifests.scene, manifest);
  assert.ok(readFileSync(join(out, "scene/old frame.webp/index.html"), "utf8").includes(before));
  for (const path of ["shot.webp", "shot-crop.webp", "shot.mp4"]) {
    assert.equal(statSync(join(out, path)).size, 550_000);
  }

  assert.match(readFileSync(join(out, "z-repeat.mp4/index.html"), "utf8"), /shot\.mp4/);
  const large = join(out, "other.dat");
  writeFileSync(large, "");
  truncateSync(large, 900_000_000);
  assert.throws(() => packagePages(root, out, sha), /Pages build is/);
});

test("Pages moves cold stills before video, honors shared assets and preserves old bookmarks", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "pages-cold-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "previews");
  const sha = "b".repeat(40);
  const tracks = ["later", "oldest", "active"].map((id, i) => ({
    id, manifest: id + "/manifest.json", archived: i < 2, updated_at: ["2026-02-01", "2026-01-01", "2026-03-01"][i],
    share: { og: { src: "cover.webp" } },
  }));
  for (const { id, manifest } of tracks) {
    mkdirSync(join(root, id), { recursive: true });
    const entry = { clip: "movie.mp4", zoom: "detail-crop.webp", before: "../shared.webp", after: id === "oldest" ? "../cover.webp" : "detail-crop.webp" };
    writeFileSync(join(root, manifest), JSON.stringify({ entries: [entry] }));
    for (const name of [entry.clip, entry.zoom]) writeFileSync(join(root, id, name), Buffer.alloc(100_000, id + name));
  }
  mkdirSync(join(root, "shorts"));
  writeFileSync(join(root, "shorts/manifest.json"), JSON.stringify({ shorts: [{ video: "oldest/movie.mp4" }] }));
  writeFileSync(join(root, "catalog.json"), JSON.stringify({ tracks }));
  for (const file of ["cover.webp", "shared.webp"]) writeFileSync(join(root, file), Buffer.alloc(600_000, file));

  function withPadding(padding: number) {
    const out = join(temp, String(padding));
    mkdirSync(out);
    writeFileSync(join(out, "other.dat"), "");
    truncateSync(join(out, "other.dat"), padding);
    packagePages(root, out, sha);
    const index = JSON.parse(readFileSync(join(out, "compare-index.json"), "utf8"));
    return { out, index, oldest: index.manifests.oldest.entries[0] };
  }
  const first = withPadding(743_350_000);
  assert.match(first.oldest.zoom, /oldest\/detail-crop.webp$/);
  assert.equal(first.oldest.clip, "movie.mp4");
  const { out, index, oldest } = withPadding(743_450_000);
  assert.ok(oldest.clip.includes("/" + sha + "/public/previews/oldest/movie.mp4"));
  assert.equal(index.shorts.shorts[0].video, oldest.clip);
  assert.equal(index.manifests.later.entries[0].clip, "movie.mp4");
  assert.equal(index.manifests.active.entries[0].zoom, "detail-crop.webp");
  assert.ok(readFileSync(join(out, "oldest/movie.mp4/index.html"), "utf8").includes(oldest.clip));
  for (const file of ["cover.webp", "shared.webp"]) assert.equal(statSync(join(out, file)).size, 600_000);
});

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
    "AnimatedLoopPlayer.svelte",
    "src/lib/studio/modCatalog.ts",
    "src/lib/studio/folderStore.ts",
    "src/lib/studio/streamHost.ts",
    "src/lib/studio/protocol.ts",
    "src/lib/repro.ts",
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
  const spellsRaw = JSON.parse(
    readFileSync(new URL("../public/previews/spells/manifest.json", import.meta.url), "utf8"),
  ) as { spells: unknown[] };
  const matrixRaw = JSON.parse(
    readFileSync(new URL("../public/previews/matrix.json", import.meta.url), "utf8"),
  ) as { datasets: Array<{ project?: string }> };

  const rootHtml = byFile.get("index.html");
  assert.ok(rootHtml && rootHtml.type === "asset" && typeof rootHtml.source === "string");
  assert.doesNotMatch(rootHtml.source, /og-card\.png/, "root index.html must not reference generic og-card.png");
  assert.match(rootHtml.source, new RegExp(`${catalog.tracks.length} tracks`), "root index.html must embed live track count");
  assert.match(
    rootHtml.source,
    new RegExp(`${spellsRaw.spells.length} audited spells`),
    "root index.html must embed live spell count from spells/manifest.json",
  );

  const compareIndexAsset = byFile.get("compare-index.json");
  assert.ok(compareIndexAsset && compareIndexAsset.type === "asset" && typeof compareIndexAsset.source === "string");
  const compareIndex = JSON.parse(compareIndexAsset.source) as {
    meta?: { matrixProjects?: string[]; spellProjects?: string[]; spellCount?: number };
  };
  assert.equal(compareIndex.meta?.spellCount, spellsRaw.spells.length);
  const expectedMatrixProjects = [...new Set(matrixRaw.datasets.map((d) => d.project ?? "enhanced"))].sort();
  assert.deepEqual([...(compareIndex.meta?.matrixProjects ?? [])].sort(), expectedMatrixProjects);
  assert.ok((compareIndex.meta?.spellProjects ?? []).length >= 1, "compare-index.json must derive spellProjects");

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
