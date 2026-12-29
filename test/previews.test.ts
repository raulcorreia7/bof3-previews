import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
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
    "dynamic-water-fx",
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
  assert.ok(counts["Lighting & Shadows"] >= 10);
  assert.ok(counts["Water & Atmosphere"] >= 10);
  assert.ok(counts["Spells & VFX"] >= 2);
  assert.ok(counts["Boss & Widescreen"] >= 10);
  assert.ok(counts["Transitions, Motion & Audio"] >= 8);
  assert.ok(counts["UI, Fonts & Native Layouts"] >= 5);
  assert.ok(counts["Modern Assets"] >= 12);
  assert.equal(
    counts.All,
    counts["Lighting & Shadows"]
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
          audioNote: "Original procedural ambient audio; no retail game audio",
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

test("shorts manifest parses with compact MP4s (<=2.0MB), GIFs (<=1.2MB), audio metadata, and 100% active track coverage", () => {
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  assert.ok(shorts.length >= 28, `expected >= 28 shorts, got ${shorts.length}`);
  const ids = new Set(shorts.map((s) => s.id));
  for (const required of [
    "dynamic-water-fx",
    "gaist-corona-live",
    "gaist-framing-compare",
    "seamless-transitions",
    "lighting-shadows-showcase",
  ]) {
    assert.ok(ids.has(required), `missing required short ${required}`);
    const item = shorts.find((s) => s.id === required)!;
    assert.ok(item.gifSrc, `${required} must include companion GIF`);
    assert.equal(item.hasAudio, true, `${required} must mark hasAudio: true`);
  }

  for (const item of shorts) {
    assert.ok(assetExists(item.videoSrc), `missing short video ${item.videoSrc}`);
    assert.ok(assetExists(item.posterSrc), `missing short poster ${item.posterSrc}`);
    const videoFile = join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, ""));
    const sizeBytes = statSync(videoFile).size;
    assert.ok(
      sizeBytes > 0 && sizeBytes <= 2.0 * 1024 * 1024,
      `${item.id} exceeds 2.0MB: ${sizeBytes}`,
    );
    assert.ok(item.gifSrc, `${item.id} must include companion GIF`);
    assert.ok(assetExists(item.gifSrc), `missing short gif ${item.gifSrc}`);
    const gifFile = join(PREVIEWS_DIR, item.gifSrc.replace(/^\.\//, ""));
    const gifBytes = statSync(gifFile).size;
    assert.ok(
      gifBytes > 0 && gifBytes <= 1.2 * 1024 * 1024,
      `${item.id} gif exceeds 1.2MB: ${gifBytes}`,
    );
    assert.equal(item.hasAudio, true, `${item.id} must mark hasAudio: true`);
  }

  // 100% of active non-archived tracks in catalog.json must resolve to a valid MP4 + GIF
  const catalog = parseCatalog(readJson("catalog.json"));
  const activeTracks = catalog.tracks.filter((t) => !t.archived);
  const byTrack = new Set(shorts.map((s) => s.relatedTrack).filter(Boolean));
  for (const track of activeTracks) {
    assert.ok(
      byTrack.has(track.id),
      `active track ${track.id} is missing a linked short (MP4 + GIF) in shorts/manifest.json`,
    );
  }
});

test("matrix manifest parses all 4 datasets with verified asset paths", () => {
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const ids = new Set(datasets.map((d) => d.id));
  assert.ok(ids.has("wave4"));
  assert.ok(ids.has("shadows"));
  assert.ok(ids.has("aspects"));
  assert.ok(ids.has("presets"));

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
    urlState: { view: "shorts", short: "dynamic-water-fx" },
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
    urlState: { view: "tracks", track: "modern-assets" },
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

test("unified Interactive Lab exists with all 6 domains, 20 layouts, and valid sibling assets", () => {
  const labPath = join(PREVIEWS_DIR, "layout-lab/index.html");
  assert.ok(existsSync(labPath), "missing public/previews/layout-lab/index.html");
  const html = readFileSync(labPath, "utf8");
  for (const domain of ["layouts", "lighting", "water", "spells", "feel", "widescreen"]) {
    assert.match(html, new RegExp(`data-domain="${domain}"`), `missing Interactive Lab domain ${domain}`);
  }
  for (let id = 1; id <= 20; id += 1) {
    assert.match(html, new RegExp(`id:\\s*${id},`), `missing layout permutation #${id}`);
  }
  const refs = [...html.matchAll(/"\.\.\/([^"]+\.(?:webp|gif))"/g)].map((m) => m[1]!);
  assert.ok(refs.length >= 25, `expected rich sibling webp/gif references, got ${refs.length}`);
  for (const rel of new Set(refs)) {
    assert.ok(existsSync(join(PREVIEWS_DIR, rel)), `missing interactive-lab asset ${rel}`);
  }
  assert.doesNotMatch(html, /[—–]/, "prohibited em/en dash in layout-lab HTML");
  assert.match(html, /viewport-fit=cover/, "layout-lab must declare viewport-fit=cover");
  assert.match(html, /\.wipe-wrap[^}]*touch-action:\s*none/, "layout-lab wipe handle must isolate touch drag");
  assert.match(html, /min-height:\s*44px/, "layout-lab must provide >=44px mobile touch targets");
  assert.match(html, /id="drawerToggle"/, "layout-lab must include collapsible mobile controls toggle");

  const css = readFileSync(fileURLToPath(new URL("../src/styles/app.css", import.meta.url)), "utf8");
  assert.match(css, /img-comparison-slider\.bof3-slider[^}]*touch-action:\s*none/, "slider must isolate touch drag");
  assert.match(css, /min-height:\s*44px/, "app.css must enforce >=44px touch targets on coarse/mobile");
  assert.match(css, /touch-action:\s*pan-y/, "body must keep native vertical scroll");
});
