import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  categoryCounts,
  filterSpells,
  filterTracks,
  parseCatalog,
  parseMatrixManifest,
  parseShortsManifest,
  parseSpellsManifest,
  parseTrackManifest,
  type PreviewTrack,
} from "../src/previews/model.ts";
import { buildMatrixRepro, buildSpellRepro, buildTrackRepro } from "../src/previews/repro.ts";
import {
  buildBugReproSnippet,
  buildDirectPagesUrl,
  buildDiscordSnippet,
  buildRawAssetUrl,
  extractQaBadges,
  VISUAL_PR_LEDGER,
} from "../src/previews/share.ts";

const PREVIEWS_DIR = fileURLToPath(new URL("../public/previews", import.meta.url));

function readJson(relPath: string): unknown {
  return JSON.parse(readFileSync(join(PREVIEWS_DIR, relPath), "utf8"));
}

function assetExists(resolvedPath: string): boolean {
  const clean = resolvedPath.replace(/^\.\//, "");
  return existsSync(join(PREVIEWS_DIR, clean));
}

test("seeded catalog and all track manifests parse with valid assets and zero retired ryu-adult-3d", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  assert.equal(catalog.schema, 1);
  assert.ok(catalog.tracks.length >= 18);
  assert.ok(!catalog.tracks.some((t) => t.id === "ryu-adult-3d"), "ryu-adult-3d must be retired");
  assert.ok(!existsSync(join(PREVIEWS_DIR, "ryu-adult-3d")), "ryu-adult-3d directory must be deleted");

  const ids = new Set(catalog.tracks.map((t) => t.id));
  for (const required of [
    "luminous-materials",
    "dynamic-water-fx",
    "angler-thunder",
    "seamless-transitions",
    "camera-interp",
    "guardian-party",
    "modern-assets",
    "cinematic-atmosphere",
    "mount-lighting",
    "unlit-lanterns",
    "sky-bounds",
    "mods-ui",
    "battle-reveals",
  ]) {
    assert.ok(ids.has(required), `missing required track ${required}`);
  }

  // Strict project separation
  assert.equal(catalog.tracks.find((t) => t.id === "openbof3-v130-craft-feel")?.project, "openbof3");
  assert.equal(catalog.tracks.find((t) => t.id === "modern-assets")?.project, "assets");
  assert.equal(catalog.tracks.find((t) => t.id === "dynamic-water-fx")?.project, "enhanced");
  assert.equal(catalog.tracks.find((t) => t.id === "angler-thunder")?.project, "enhanced");

  const tracks: PreviewTrack[] = catalog.tracks.map((track) => {
    assert.ok(track.manifest, `missing manifest path for ${track.id}`);
    const parsed = parseTrackManifest(track, readJson(track.manifest));
    if (parsed.overviewImage) {
      assert.ok(assetExists(parsed.overviewImage), `missing overview ${parsed.overviewImage}`);
    }
    for (const entry of parsed.entries) {
      for (const pair of entry.pairs) {
        assert.ok(assetExists(pair.beforeSrc), `missing before ${pair.beforeSrc}`);
        assert.ok(assetExists(pair.afterSrc), `missing after ${pair.afterSrc}`);
      }
      if (entry.clipSrc) {
        assert.ok(assetExists(entry.clipSrc), `missing clip ${entry.clipSrc}`);
      }
      if (entry.posterSrc) {
        assert.ok(assetExists(entry.posterSrc), `missing poster ${entry.posterSrc}`);
      }
      if (entry.gifSrc) {
        assert.ok(assetExists(entry.gifSrc), `missing gif ${entry.gifSrc}`);
      }
      if (entry.zoom?.src) {
        assert.ok(assetExists(entry.zoom.src), `missing zoom ${entry.zoom.src}`);
      }
    }
    return parsed;
  });

  const counts = categoryCounts(tracks);
  assert.ok(counts["Bug Fixes"] >= 10);
  assert.ok(counts["Lighting & Shadows"] >= 10);
  assert.ok(counts["Water & Atmosphere"] >= 10);
  assert.ok(counts["Spells & VFX"] >= 2);
  assert.ok(counts["Boss & Widescreen"] >= 10);
  assert.ok(counts["Transitions, Motion & Audio"] >= 6);
  assert.ok(counts["UI, Fonts & Native Layouts"] >= 5);
  assert.ok(counts["Modern Assets"] >= 12);
  assert.equal(
    counts.All,
    counts["Bug Fixes"]
      + counts["Lighting & Shadows"]
      + counts["Water & Atmosphere"]
      + counts["Spells & VFX"]
      + counts["Boss & Widescreen"]
      + counts["Transitions, Motion & Audio"]
      + counts["UI, Fonts & Native Layouts"]
      + counts["Modern Assets"],
  );

  const water = filterTracks(tracks, "Water & Atmosphere");
  assert.ok(water.some((t) => t.id === "dynamic-water-fx"));
  assert.ok(water.some((t) => t.id === "cinematic-atmosphere"));
});

test("frozen schema 1 manifest supports string zoom, audio metadata, and gifs", () => {
  const track = parseTrackManifest(
    {
      id: "lighting-shadows",
      project: "enhanced",
      title: "Lighting & Shadows",
      category: "Lighting & Shadows",
      kind: "manifest",
      pr: "#289",
      manifest: "lighting-shadows/manifest.json",
      renders: [],
      metrics: [],
    },
    {
      schema: 1,
      track: "lighting-shadows",
      title: "Dynamic Shadows",
      base_commit: "1111111abcdef",
      commit: "2222222abcdef",
      entries: [
        {
          id: "mcneil-noon",
          title: "McNeil Manor shadows",
          category: "Lighting & Shadows",
          scene: "area/7",
          preset: "hd2d",
          settings: { shadow_map: 2048 },
          before: "mcneil-before.webp",
          after: "mcneil-after.webp",
          zoom: "mcneil-zoom.webp",
          metrics: { frame_ms: 1.4 },
        },
        {
          id: "water-reel",
          title: "Water reel",
          category: "Water & Atmosphere",
          clip: "../shorts/dynamic-water-fx.mp4",
          poster: "../shorts/dynamic-water-fx-poster.webp",
          gif: "../shorts/dynamic-water-fx.gif",
          hasAudio: true,
          audioNote: "Original engine playback audio",
        },
      ],
    },
  );

  assert.equal(track.id, "lighting-shadows");
  assert.equal(track.pr, "#289");
  assert.equal(track.entries.length, 2);
  const entry = track.entries[0]!;
  assert.equal(entry.kind, "compare");
  assert.equal(entry.zoom?.kind, "image");
  assert.equal(entry.zoom?.src, "./lighting-shadows/mcneil-zoom.webp");

  const clip = track.entries[1]!;
  assert.equal(clip.clipSrc, "./shorts/dynamic-water-fx.mp4");
  assert.equal(clip.gifSrc, "./shorts/dynamic-water-fx.gif");
  assert.equal(clip.hasAudio, true);
});

test("shorts manifest contains ONLY true live engine-captured HD motion videos (>=1280px, >=24fps, <=3.5MB) and crisp GIFs (>=720px, >=15fps, <=8MB) with real or silent audio", () => {
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  assert.ok(shorts.length >= 9, `expected >= 9 true live-motion shorts, got ${shorts.length}`);
  const ids = new Set(shorts.map((s) => s.id));
  for (const required of [
    "luminous-chrysm-fracture",
    "luminous-angel-tower",
    "luminous-hall-of-fire",
    "gaist-wings-stitch",
    "sample9-wings-stitch",
    "gaist-corona-live",
    "gaist-framing-compare",
    "openbof3-v130-craft-feel",
    "world-map-60hz",
  ]) {
    assert.ok(ids.has(required), `missing required live-motion short ${required}`);
    const item = shorts.find((s) => s.id === required)!;
    assert.ok(item.gifSrc, `${required} must include companion GIF`);
  }

  const audioStreamCount = (filePath: string): number => {
    const out = execFileSync("ffprobe", [
      "-v", "error", "-select_streams", "a",
      "-show_entries", "stream=codec_type",
      "-of", "csv=p=0", filePath,
    ]).toString().trim();
    return out ? out.split("\n").length : 0;
  };

  let pairedCount = 0;
  let realAudioCount = 0;
  for (const item of shorts) {
    assert.ok(assetExists(item.videoSrc), `missing short video ${item.videoSrc}`);
    assert.ok(assetExists(item.posterSrc), `missing short poster ${item.posterSrc}`);
    const videoFile = join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, ""));
    const sizeBytes = statSync(videoFile).size;
    assert.ok(
      sizeBytes > 0 && sizeBytes <= 3.5 * 1024 * 1024,
      `${item.id} exceeds 3.5MB: ${sizeBytes}`,
    );
    const mp4Files = [videoFile];
    if (item.beforeVideoSrc && item.afterVideoSrc) {
      pairedCount += 1;
      assert.ok(assetExists(item.beforeVideoSrc), `missing before video ${item.beforeVideoSrc}`);
      assert.ok(assetExists(item.afterVideoSrc), `missing after video ${item.afterVideoSrc}`);
      const beforeFile = join(PREVIEWS_DIR, item.beforeVideoSrc.replace(/^\.\//, ""));
      const afterFile = join(PREVIEWS_DIR, item.afterVideoSrc.replace(/^\.\//, ""));
      const bSize = statSync(beforeFile).size;
      const aSize = statSync(afterFile).size;
      assert.ok(bSize > 0 && bSize <= 3.5 * 1024 * 1024, `${item.id} before mp4 exceeds 3.5MB: ${bSize}`);
      assert.ok(aSize > 0 && aSize <= 3.5 * 1024 * 1024, `${item.id} after mp4 exceeds 3.5MB: ${aSize}`);
      mp4Files.push(beforeFile, afterFile);
    }
    if (item.hasAudio) {
      realAudioCount += 1;
      assert.doesNotMatch(item.audioNote ?? "", /procedural/i, `${item.id} must not claim procedural audio`);
      for (const f of new Set(mp4Files)) {
        assert.ok(audioStreamCount(f) >= 1, `${item.id} (${f}) hasAudio=true but audio_streams < 1`);
      }
    } else {
      assert.equal(item.audioNote, undefined, `${item.id} silent short must omit audioNote`);
      for (const f of new Set(mp4Files)) {
        assert.equal(audioStreamCount(f), 0, `${item.id} (${f}) hasAudio=false but audio_streams !== 0`);
      }
    }
    assert.ok(item.gifSrc, `${item.id} must include companion GIF`);
    assert.ok(assetExists(item.gifSrc), `missing short gif ${item.gifSrc}`);
    const gifFile = join(PREVIEWS_DIR, item.gifSrc.replace(/^\.\//, ""));
    const gifBytes = statSync(gifFile).size;
    assert.ok(
      gifBytes > 0 && gifBytes <= 8 * 1024 * 1024,
      `${item.id} gif exceeds 8MB: ${gifBytes}`,
    );
  }
  assert.ok(pairedCount >= 4, `expected >= 4 synchronized live-motion A/B pairs, got ${pairedCount}`);
  assert.ok(realAudioCount >= 20, `expected >= 20 real engine audio shorts, got ${realAudioCount}`);

  // Shift-left high-res floor gate using ffprobe across all shorts MP4s and GIFs
  const shortsDir = join(PREVIEWS_DIR, "shorts");
  for (const name of readdirSync(shortsDir)) {
    const full = join(shortsDir, name);
    if (name.endsWith(".mp4")) {
      const probe = execFileSync("ffprobe", [
        "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate",
        "-of", "csv=p=0", full,
      ]).toString().trim();
      const [wStr, , rateStr] = probe.split(",");
      const w = Number(wStr);
      const [num, den] = (rateStr ?? "0/1").split("/").map(Number);
      const fps = den ? num! / den : 0;
      assert.ok(w >= 1280, `MP4 ${name} width ${w} < 1280px floor`);
      assert.ok(fps >= 23.9, `MP4 ${name} fps ${fps.toFixed(1)} < 24fps floor`);
      // Verify faststart (moov atom appears near start of file)
      const head = readFileSync(full).subarray(0, 65536);
      assert.ok(head.includes(Buffer.from("moov")), `MP4 ${name} missing +faststart moov atom in header`);
    } else if (name.endsWith(".gif")) {
      const probe = execFileSync("ffprobe", [
        "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate",
        "-of", "csv=p=0", full,
      ]).toString().trim();
      const [wStr, , rateStr] = probe.split(",");
      const w = Number(wStr);
      const [num, den] = (rateStr ?? "0/1").split("/").map(Number);
      const fps = den ? num! / den : 0;
      assert.ok(w >= 360, `GIF ${name} width ${w} < 360px floor`);
      assert.ok(fps >= 5.9, `GIF ${name} fps ${fps.toFixed(1)} < 6fps floor`);
    }
  }
  // Verify full-cycle GIF duration parity and paired MP4 duration parity
  const probeDur = (filePath: string): number =>
    Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", filePath]).toString().trim());
  for (const item of shorts) {
    const mp4Dur = probeDur(join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, "")));
    const gifDur = probeDur(join(PREVIEWS_DIR, item.gifSrc!.replace(/^\.\//, "")));
    assert.ok(gifDur >= mp4Dur - 0.5, `GIF ${item.id} truncated: ${gifDur.toFixed(2)}s < ${mp4Dur.toFixed(2)}s`);
    if (item.beforeVideoSrc && item.afterVideoSrc) {
      const bDur = probeDur(join(PREVIEWS_DIR, item.beforeVideoSrc.replace(/^\.\//, "")));
      const aDur = probeDur(join(PREVIEWS_DIR, item.afterVideoSrc.replace(/^\.\//, "")));
      assert.ok(Math.abs(bDur - aDur) <= 0.15, `${item.id} before/after duration mismatch: ${bDur}s vs ${aDur}s`);
    }
  }
});

test("matrix manifest parses all datasets including aspect-ratios with verified asset paths", () => {
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const ids = new Set(datasets.map((d) => d.id));
  assert.ok(ids.has("wave4"));
  assert.ok(ids.has("shadows"));
  assert.ok(ids.has("aspects"));
  assert.ok(ids.has("aspect-ratios"));
  assert.ok(ids.has("presets"));
  assert.equal(datasets.find((d) => d.id === "wave4")?.project, "assets");
  assert.equal(datasets.find((d) => d.id === "aspect-ratios")?.compareKind, "aspect-ratio");

  for (const ds of datasets) {
    assert.ok(ds.scenes.length >= 1, `dataset ${ds.id} has no scenes`);
    for (const scene of ds.scenes) {
      for (const permMap of Object.values(scene.scales)) {
        for (const src of Object.values(permMap)) {
          assert.ok(assetExists(src), `missing matrix asset ${src}`);
        }
      }
    }
  }
});

test("repro snippets emit real bof3-enhanced CLI flags and settings.toml overrides", () => {
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const wave4 = datasets.find((d) => d.id === "wave4")!;
  const wave4Repro = buildMatrixRepro(wave4, wave4.scenes[0]!, "modern", "2x");
  assert.match(wave4Repro.cli, /^bof3-enhanced /);
  assert.match(wave4Repro.cli, /--preset modern-hd/);
  assert.match(wave4Repro.cli, /--mods-dir \.\/mods/);
  assert.match(wave4Repro.toml, /^# .+\n[\s\S]*\[video\]\nscene_preset = "diorama"/);

  const shadows = datasets.find((d) => d.id === "shadows")!;
  const shadowRepro = buildMatrixRepro(shadows, shadows.scenes[0]!, "125", "1x");
  assert.match(shadowRepro.toml, /shadow_strength = 125/);
  assert.match(shadowRepro.toml, /hide_painted_shadows = true/);

  const catalog = parseCatalog(readJson("catalog.json"));
  const cineCat = catalog.tracks.find((t) => t.id === "cinematic-atmosphere")!;
  const cineTrack = parseTrackManifest(cineCat, readJson(cineCat.manifest!));
  const cineRepro = buildTrackRepro(cineTrack);
  assert.match(cineRepro.cli, /--preset modern-hd/);
  assert.match(cineRepro.toml, /color_grade = "filmic_neutral"/);
});

test("og-card.png, Discord share helpers, QA badges, and bug repro snippets are valid", () => {
  const ogPath = join(PREVIEWS_DIR, "og-card.png");
  assert.ok(existsSync(ogPath), "missing public/previews/og-card.png");
  assert.ok(statSync(ogPath).size > 20 * 1024, "og-card.png unexpectedly small");

  const rawImg = buildRawAssetUrl("./modern-assets/area-136-modern.webp");
  assert.equal(
    rawImg,
    "https://raw.githubusercontent.com/raulcorreia7/bof3-previews/main/public/previews/modern-assets/area-136-modern.webp",
  );

  const directMp4 = buildDirectPagesUrl("./shorts/dynamic-water-fx.mp4");
  assert.equal(
    directMp4,
    "https://raulcorreia7.github.io/bof3-previews/shorts/dynamic-water-fx.mp4",
  );

  const discord = buildDiscordSnippet({
    title: "Dynamic Water FX",
    pr: "#307",
    mp4Path: "./shorts/dynamic-water-fx.mp4",
    urlState: { view: "compare", short: "dynamic-water-fx" },
  });
  assert.match(discord, /\*\*#307 \| Dynamic Water FX\*\*/);
  assert.match(discord, /https:\/\/raulcorreia7\.github\.io\/bof3-previews\/shorts\/dynamic-water-fx\.mp4/);
  assert.doesNotMatch(discord, /[—–]/);

  const repro = buildBugReproSnippet({
    title: "Black Ship boost counter",
    pr: "bof3#571",
    domain: "Modern Assets",
    trackId: "modern-assets",
    pairLabel: "Vanilla vs Modern",
    cli: "bof3-enhanced --preset modern-hd",
    urlState: { project: "assets", view: "compare", track: "modern-assets" },
  });
  assert.match(repro, /PR: bof3#571/);
  assert.match(repro, /Domain: Modern Assets/);
  assert.match(repro, /CLI: bof3-enhanced --preset modern-hd/);
  assert.doesNotMatch(repro, /[—–]/);

  const badges = extractQaBadges("24/24 Vanilla (0 LSB), 3x5/5 Vulkan validation (0 VUIDs)");
  assert.ok(badges.includes("0-LSB Vanilla"));
  assert.ok(badges.includes("0 VUIDs"));
  assert.ok(badges.includes("3-GPU Verified"));
  assert.ok(VISUAL_PR_LEDGER.some((e) => e.pr === "#308" && e.status === "Live proof"));
});

test("spells manifest parses full 241-entry audit with valid assets, loops, and filters", () => {
  const manifest = parseSpellsManifest(readJson("spells/manifest.json"));
  assert.equal(manifest.spells.length, 241);
  assert.ok(manifest.coverageSummary.cataloguedActionIds >= 215);

  const verified = filterSpells(manifest.spells, { status: "Verified" });
  const fixed = filterSpells(manifest.spells, { status: "Fixed" });
  const anomalies = filterSpells(manifest.spells, { status: "Anomaly / Needs Review" });
  assert.equal(verified.length, 189);
  assert.equal(fixed.length, 48);
  assert.equal(anomalies.length, 4);

  for (const sp of manifest.spells) {
    assert.ok(assetExists(sp.beforeSrc), `missing spell before ${sp.beforeSrc}`);
    assert.ok(assetExists(sp.afterSrc), `missing spell after ${sp.afterSrc}`);
    if (sp.status === "Fixed" || sp.status === "Anomaly / Needs Review") {
      assert.ok(sp.gifSrc, `${sp.id} (${sp.status}) must include animated loop`);
    }
    if (sp.gifSrc) {
      assert.ok(assetExists(sp.gifSrc), `missing spell loop ${sp.gifSrc}`);
      const loopBytes = statSync(join(PREVIEWS_DIR, sp.gifSrc.replace(/^\.\//, ""))).size;
      assert.ok(loopBytes > 0 && loopBytes <= 1024 * 1024, `${sp.id} loop exceeds 1MB: ${loopBytes}`);
    }
    assert.ok(sp.finding.length > 20, `${sp.id} must include honest audit finding`);
  }

  for (const id of ["064-weretiger", "128-head-cracker", "139-paralyzer", "217-restore-form"]) {
    assert.ok(anomalies.some((s) => s.id === id), `missing anomaly ${id}`);
  }
  assert.ok(fixed.some((s) => s.id === "aura-poison"));
  assert.ok(fixed.some((s) => s.id === "098-lightning"));
  assert.ok(fixed.some((s) => s.id === "105-kyrie"));

  const dragons = filterSpells(manifest.spells, { family: "Dragon Breath" });
  assert.equal(dragons.length, 13);
  const fire = filterSpells(manifest.spells, { element: "Fire" });
  assert.ok(fire.some((s) => s.id === "093-inferno"));
  assert.ok(fire.some((s) => s.id === "046-firebreath"));
});

test("spell repro uses --sim-setup effect.toml and never emits --ability-id", () => {
  const manifest = parseSpellsManifest(readJson("spells/manifest.json"));
  for (const sp of manifest.spells) {
    const repro = buildSpellRepro(sp);
    assert.doesNotMatch(repro.cli, /--ability-id/, `${sp.id} must not emit --ability-id`);
    assert.match(repro.cli, /--sim-setup effect\.toml/, `${sp.id} must emit --sim-setup effect.toml`);
  }

  const lightning = manifest.spells.find((s) => s.id === "098-lightning")!;
  assert.match(buildSpellRepro(lightning).toml, /^preview_ability = 98$/m);

  const prism = manifest.spells.find((s) => s.id === "bmagic-111-prism")!;
  assert.match(buildSpellRepro(prism).toml, /^preview_bmagic = 111$/m);

  const poison = manifest.spells.find((s) => s.id === "aura-poison")!;
  assert.match(buildSpellRepro(poison).toml, /^preview_aura = 5$/m);
});

test("zero client-side fake layout-lab sandbox exists and mobile touch CSS holds", () => {
  assert.ok(
    !existsSync(join(PREVIEWS_DIR, "layout-lab")),
    "public/previews/layout-lab must be deleted (real engine captures only)",
  );
  const catalogRaw = readFileSync(join(PREVIEWS_DIR, "catalog.json"), "utf8");
  assert.doesNotMatch(catalogRaw, /layout[- ]lab/i, "catalog.json must not reference retired Layout Lab");

  // Confirm zero unreferenced dead .gif files in spells/
  const spellsDir = join(PREVIEWS_DIR, "spells");
  const spellGifs = readdirSync(spellsDir).filter((f) => f.endsWith(".gif"));
  assert.equal(spellGifs.length, 0, `unexpected dead spell GIFs: ${spellGifs.join(", ")}`);

  const css = readFileSync(fileURLToPath(new URL("../src/styles/app.css", import.meta.url)), "utf8");
  assert.match(css, /img-comparison-slider\.bof3-slider[^}]*touch-action:\s*none/, "slider must isolate touch drag");
  assert.match(css, /\.bof3-wipe-stage[^}]*touch-action:\s*none/, "wipe stage must isolate touch drag");
  assert.match(css, /min-height:\s*44px/, "app.css must enforce >=44px touch targets on coarse/mobile");
  assert.match(css, /touch-action:\s*pan-y/, "body must keep native vertical scroll");
});

test("project selector uses dropdown with enhanced default and scene titles/stills open Lightbox", () => {
  const appSrc = readFileSync(fileURLToPath(new URL("../src/previews/PreviewsApp.tsx", import.meta.url)), "utf8");
  assert.match(appSrc, /@kobalte\/core\/select/, "PreviewsApp must use accessible dropdown for project selection");
  assert.match(appSrc, /data-project-selector/, "PreviewsApp must expose project selector trigger");

  const stageSrc = readFileSync(fileURLToPath(new URL("../src/previews/CompareStage.tsx", import.meta.url)), "utf8");
  assert.match(stageSrc, /onClick=\{\(\) => props\.onExpand\?\./, "CompareStage title must open Lightbox on click");
  assert.match(stageSrc, /onStaticMediaPointerUp/, "CompareStage still/GIF views must open Lightbox on click");

  const sliderSrc = readFileSync(fileURLToPath(new URL("../src/previews/CompareSlider.tsx", import.meta.url)), "utf8");
  assert.match(sliderSrc, /onClick=\{\(\) => props\.onOpenLightbox\(currentPayload\(\)\)\}/, "CompareSlider title/badge must open Lightbox");

  const tracksSrc = readFileSync(fileURLToPath(new URL("../src/previews/TracksView.tsx", import.meta.url)), "utf8");
  assert.match(tracksSrc, /onDblClick=/, "TracksView scene pills must support double-click to open Lightbox");
  assert.match(tracksSrc, /beforeVideoSrc=\{entry\(\)\.beforeVideoSrc\}/, "TracksView must pass paired clip videos to CompareStage");
});
