import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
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
  SiteConfigSchema,
} from "../src/lib/model.ts";
import { buildMatrixRepro, buildSpellRepro, buildTrackRepro } from "../src/lib/repro.ts";
import {
  buildBugReproSnippet,
  buildCanonicalMediaUrl,
  buildDirectPagesUrl,
  buildDiscordSnippet,
  buildRawAssetUrl,
} from "../src/lib/share.ts";
import {
  applyLocalFolderScan,
  attachDiscFiles,
  autoWireStudioServer,
  BOF3_EMBED_PROTOCOL_MESSAGES,
  type Bof3RuntimeMessage,
  buildLoadStateMessage,
  buildMountInputsMessage,
  buildPlaySlicePayload,
  buildStageSceneFromMatrix,
  buildStageSceneFromSpell,
  buildStageSceneFromTrack,
  ByteRangeStreamHost,
  type ByteSliceSource,
  countActiveInputs,
  discoverStudioServer,
  EMPTY_INPUTS_STATE,
  formatStreamTelemetry,
  hasLiveEngineReady,
  INITIAL_LIVE_RUNTIME_STATE,
  isAllowedRuntimeOrigin,
  isValidRuntimeUrl,
  loadPersistedInputs,
  makeLocalInputFile,
  parseSourcesToml,
  postLoadStateMessage,
  probeStudioServer,
  reduceLiveRuntimeMessage,
  resolveRuntimeOrigin,
  resolveStudioEmbedUrl,
  scanLocalFolderFiles,
  type StudioInputsState,
} from "../src/lib/studioInputs.ts";
import { searchCommandPalette } from "../src/lib/search.ts";
import {
  buildCommandPaletteItems,
  cleanDisplayTitle,
  countTracksByMedia,
  deriveTrackRelease,
  filterTracksByMedia,
  getTrackAssets,
  groupTracksForExplorer,
  matchesPrFilter,
  parsePrLink,
  parsePrRefs,
  sortTracksChronologically,
} from "../src/lib/workbench.ts";

const execFileAsync = promisify(execFile);
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const PREVIEWS_DIR = fileURLToPath(new URL("../public/previews", import.meta.url));

interface FfprobeSummary {
  width: number;
  height: number;
  fps: number;
  duration: number;
  audioStreams: number;
}

async function probeMp4(filePath: string): Promise<FfprobeSummary> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,width,height,r_frame_rate:format=duration",
    "-of",
    "json",
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
    format?: { duration?: string };
  };
  const streams = parsed.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  const audioStreams = streams.filter((s) => s.codec_type === "audio").length;
  const [num, den] = (video?.r_frame_rate ?? "0/1").split("/").map(Number);
  const fps = den ? (num ?? 0) / den : 0;
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    fps,
    duration: Number(parsed.format?.duration ?? 0),
    audioStreams,
  };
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

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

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
    "boss-shadows-fix",
    "chrysm-lasers-fix",
    "water-worldspace-fix",
    "kyrie-stitch-fix",
    "rmlui-classic-skin",
    "softer-shadows",
    "rhapala-cloud-fix",
    "water-fishing-opt",
    "battle-shimmer-stitch",
    "sprite-contours",
    "universal-shadows",
    "dauna-mine-lanterns",
    "water-clouds-fix",
    "vfx-cohesion",
    "dev-room-sandbox",
    "sprite-composition",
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

  const guide = readFileSync(join(REPO_ROOT, "docs/previews.md"), "utf8");
  for (const track of catalog.tracks) {
    assert.match(
      track.discussion ?? "",
      /^https:\/\/github\.com\/raulcorreia7\/bof3-previews\/discussions\/\d+$/,
      `${track.id} must link its GitHub Discussion`,
    );
    assert.ok(
      guide.includes(`name="track-${track.id}"`),
      `docs/previews.md is missing the section for ${track.id}`,
    );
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
  assert.ok(counts["Bug Fixes"] >= 10);
  assert.ok(counts["Lighting & Shadows"] >= 10);
  assert.ok(counts["Water & Atmosphere"] >= 10);
  assert.ok(counts["Spells & VFX"] >= 2);
  assert.ok(counts["Boss & Widescreen"] >= 10);
  assert.ok(counts["Transitions, Motion & Audio"] >= 6);
  assert.ok(counts["Dev Room & Tools"] >= 4);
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
      + counts["Dev Room & Tools"]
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

test("shorts manifest contains ONLY true live engine-captured HD motion videos (>=1280x720, >=24fps, <=3.5MB), honest audio flags, and zero bloated GIFs", async () => {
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
  }

  // Probe every MP4 in shorts/ once in parallel
  const shortsDir = join(PREVIEWS_DIR, "shorts");
  const allShortNames = readdirSync(shortsDir);
  const mp4FilesToProbe = new Set<string>();
  for (const name of allShortNames) {
    assert.ok(!name.endsWith(".gif"), `bloated .gif file must not be published in shorts/: ${name}`);
    if (name.endsWith(".mp4")) mp4FilesToProbe.add(join(shortsDir, name));
  }
  for (const item of shorts) {
    mp4FilesToProbe.add(join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, "")));
    if (item.beforeVideoSrc) mp4FilesToProbe.add(join(PREVIEWS_DIR, item.beforeVideoSrc.replace(/^\.\//, "")));
    if (item.afterVideoSrc) mp4FilesToProbe.add(join(PREVIEWS_DIR, item.afterVideoSrc.replace(/^\.\//, "")));
  }

  const probeList = [...mp4FilesToProbe];
  const concurrency = Math.max(4, availableParallelism());
  const probeValues = await mapPool(probeList, concurrency, probeMp4);
  const probeMap = new Map<string, FfprobeSummary>(
    probeList.map((file, i) => [file, probeValues[i]!]),
  );

  let pairedCount = 0;
  let realAudioCount = 0;
  for (const item of shorts) {
    assert.ok(assetExists(item.videoSrc), `missing short video ${item.videoSrc}`);
    assert.ok(assetExists(item.posterSrc), `missing short poster ${item.posterSrc}`);
    assert.equal(item.gifSrc, undefined, `${item.id} must use MP4 only (no legacy .gif reference)`);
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

      const bDur = probeMap.get(beforeFile)!.duration;
      const aDur = probeMap.get(afterFile)!.duration;
      assert.ok(
        Math.abs(bDur - aDur) <= 0.15,
        `${item.id} before/after duration mismatch: ${bDur}s vs ${aDur}s`,
      );
    }

    if (item.hasAudio) {
      realAudioCount += 1;
      assert.doesNotMatch(item.audioNote ?? "", /procedural/i, `${item.id} must not claim procedural audio`);
      for (const f of new Set(mp4Files)) {
        assert.ok(probeMap.get(f)!.audioStreams >= 1, `${item.id} (${f}) hasAudio=true but audio_streams < 1`);
      }
    } else {
      assert.equal(item.audioNote, undefined, `${item.id} silent short must omit audioNote`);
      for (const f of new Set(mp4Files)) {
        assert.equal(probeMap.get(f)!.audioStreams, 0, `${item.id} (${f}) hasAudio=false but audio_streams !== 0`);
      }
    }
  }
  assert.ok(pairedCount >= 4, `expected >= 4 synchronized live-motion A/B pairs, got ${pairedCount}`);
  assert.ok(realAudioCount >= 20, `expected >= 20 real engine audio shorts, got ${realAudioCount}`);

  for (const full of probeList) {
    const info = probeMap.get(full)!;
    assert.ok(info.width >= 1280, `MP4 ${full} width ${info.width} < 1280px floor`);
    assert.ok(info.fps >= 23.9, `MP4 ${full} fps ${info.fps.toFixed(1)} < 24fps floor`);
    const head = readFileSync(full).subarray(0, 65536);
    assert.ok(head.includes(Buffer.from("moov")), `MP4 ${full} missing +faststart moov atom in header`);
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
  assert.equal(cineRepro.launcher, "bof3-enhanced");
  assert.match(cineRepro.cli, /^bof3-enhanced /);
  assert.match(cineRepro.cli, /--preset modern-hd/);
  assert.match(cineRepro.toml, /color_grade = "filmic_neutral"/);

  const assetsCat = catalog.tracks.find((t) => t.id === "modern-assets")!;
  const assetsTrack = parseTrackManifest(assetsCat, readJson(assetsCat.manifest!));
  const assetsRepro = buildTrackRepro(assetsTrack);
  assert.equal(assetsRepro.launcher, "bof3-enhanced");
  assert.match(assetsRepro.cli, /^bof3-enhanced /);
  assert.match(assetsRepro.cli, /--mods-dir \.\/mods/);

  const stage2Cat = catalog.tracks.find((t) => t.id === "openbof3-stage2-modern-4plane")!;
  const stage2Track = parseTrackManifest(stage2Cat, readJson(stage2Cat.manifest!));
  const stage2Repro = buildTrackRepro(stage2Track);
  assert.equal(stage2Repro.launcher, "bof3-client");
  assert.match(stage2Repro.cli, /^bof3-client /);
  assert.match(stage2Repro.cli, /--preset balanced/);
  assert.match(stage2Repro.cli, /--widescreen 16:9/);
  assert.doesNotMatch(stage2Repro.cli, /bof3-enhanced|--preset modern-hd/);
  assert.doesNotMatch(stage2Repro.cli, /openbof3|bof3-studio/i);

  const studioRepro = buildTrackRepro({
    ...cineTrack,
    id: "studio-workspace-demo",
    project: "studio",
    title: "Studio Workspace Demo",
  });
  assert.equal(studioRepro.launcher, "studio");
  assert.match(studioRepro.cli, /\/studio\//);
  assert.doesNotMatch(studioRepro.cli, /bof3-enhanced|bof3-studio/i);

  // Declarative track/entry repro overrides drive CLI & TOML metadata without code edits
  const declarativeRepro = buildTrackRepro({
    ...stage2Track,
    repro: {
      launcher: "bof3-client",
      preset: "diorama",
      args: ["--capture-audio"],
      area: 75,
      encounter: 36,
      origin: [34, 26.5],
      cameraOffsetY: 12,
    },
  });
  assert.equal(declarativeRepro.launcher, "bof3-client");
  assert.match(declarativeRepro.cli, /--preset diorama/);
  assert.match(declarativeRepro.cli, /--capture-audio/);
  assert.match(declarativeRepro.toml, /# area_id=75/);
  assert.match(declarativeRepro.toml, /# encounter_id=36/);
  assert.match(declarativeRepro.toml, /# origin=\(34, 26\.5\)/);
  assert.match(declarativeRepro.toml, /# camera_offset_y=12/);

  // RunInGamePopover derives badge dynamically and supports 1-click initialOpen from InspectorPanel
  const popoverSrc = readFileSync(
    new URL("../src/lib/components/studio/RunInGamePopover.svelte", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(popoverSrc, />bof3-enhanced<\/Badge>/, "RunInGamePopover must not hardcode bof3-enhanced badge");
  assert.match(popoverSrc, /\{launcherBadge\}/);
  assert.match(popoverSrc, /initialOpen\s*=\s*false/);
  assert.match(popoverSrc, /<Popover\.Root bind:open>/);
  const inspectorSrc = readFileSync(
    new URL("../src/lib/components/studio/InspectorPanel.svelte", import.meta.url),
    "utf8",
  );
  assert.match(inspectorSrc, /initialOpen=\{openRunInGameOnLoad\}/);
  assert.match(inspectorSrc, /onfocus=\{preloadRunInGame\}/, "focus must only warm imports without unmounting button");
  assert.match(inspectorSrc, /onclick=\{\(\) => void activateRunInGame\(\)\}/);
  assert.doesNotMatch(inspectorSrc, /ensureRunInGameLoaded/);
});

test("Discord share helpers and bug repro snippets are valid", () => {
  assert.ok(
    !existsSync(join(PREVIEWS_DIR, "og-card.png")),
    "legacy public/previews/og-card.png must stay removed (per-track 1200x630 WebP covers are generated at build time)",
  );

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
    pr: "modpacks#58",
    domain: "Modern Assets",
    trackId: "modern-assets",
    pairLabel: "Vanilla vs Modern",
    cli: "bof3-enhanced --preset modern-hd",
    urlState: { project: "assets", view: "compare", track: "modern-assets" },
  });
  assert.match(repro, /PR: modpacks#58/);
  assert.match(repro, /Domain: Modern Assets/);
  assert.match(repro, /CLI: bof3-enhanced --preset modern-hd/);
  assert.doesNotMatch(repro, /[—–]/);
});

test("spells manifest parses full 241-entry audit with valid assets, loops, and filters", () => {
  const manifest = parseSpellsManifest(readJson("spells/manifest.json"));
  assert.equal(manifest.spells.length, 241);
  assert.ok(manifest.coverageSummary.cataloguedActionIds >= 215);

  const verified = filterSpells(manifest.spells, { status: "Verified" });
  const fixed = filterSpells(manifest.spells, { status: "Fixed" });
  const anomalies = filterSpells(manifest.spells, { status: "Anomaly / Needs Review" });
  assert.equal(verified.length, 189);
  assert.equal(fixed.length, 52);
  assert.equal(anomalies.length, 0);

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
    if (sp.mp4Src) {
      assert.ok(assetExists(sp.mp4Src), `missing spell mp4 ${sp.mp4Src}`);
    }
    assert.ok(sp.finding.length > 20, `${sp.id} must include honest audit finding`);
  }

  for (const id of ["064-weretiger", "105-kyrie", "128-head-cracker", "139-paralyzer", "217-restore-form"]) {
    const sp = fixed.find((s) => s.id === id);
    assert.ok(sp, `missing PR #323 resolved spell ${id}`);
    assert.equal(sp.trackId, "vfx-cohesion");
    assert.ok(sp.mp4Src, `${id} must link full-cycle MP4`);
  }
  assert.ok(fixed.some((s) => s.id === "aura-poison"));
  assert.ok(fixed.some((s) => s.id === "098-lightning"));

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

test("zero orphaned media files, zero dirty titles, zero slop, and official shadcn-svelte architecture gates", () => {
  assert.ok(
    !existsSync(join(PREVIEWS_DIR, "layout-lab")),
    "public/previews/layout-lab must be deleted (real engine captures only)",
  );
  const catalogRaw = readFileSync(join(PREVIEWS_DIR, "catalog.json"), "utf8");
  assert.doesNotMatch(catalogRaw, /layout[- ]lab/i, "catalog.json must not reference retired Layout Lab");

  // Validate public/previews/site.json against SiteConfigSchema
  const siteConfig = SiteConfigSchema.parse(readJson("site.json"));
  assert.equal(siteConfig.schema, 1);

  // Zero-orphan media gate: every file under public/previews/ must be referenced
  const referenced = new Set<string>([
    "catalog.json",
    "matrix.json",
    "site.json",
    "shorts/manifest.json",
    "spells/manifest.json",
  ]);
  const addRef = (p?: string) => {
    if (!p) return;
    referenced.add(p.replace(/^\.\//, "").replace(/^\/+/, ""));
  };

  const catalog = parseCatalog(readJson("catalog.json"));
  for (const track of catalog.tracks) {
    addRef(track.manifest);
    const parsed = parseTrackManifest(track, readJson(track.manifest));
    assert.doesNotMatch(parsed.title, /\s{2,}\/\s{2,}/, `dirty triple-space title in ${track.id}`);
    addRef(parsed.overviewImage);
    for (const entry of parsed.entries) {
      assert.doesNotMatch(entry.title, /\s{2,}\/\s{2,}/, `dirty triple-space entry title in ${track.id}/${entry.id}`);
      for (const pair of entry.pairs) {
        addRef(pair.beforeSrc);
        addRef(pair.afterSrc);
      }
      addRef(entry.clipSrc);
      addRef(entry.posterSrc);
      addRef(entry.gifSrc);
      addRef(entry.beforeVideoSrc);
      addRef(entry.afterVideoSrc);
      if (entry.zoom?.kind === "image") addRef(entry.zoom.src);
    }
  }
  for (const sh of parseShortsManifest(readJson("shorts/manifest.json"))) {
    addRef(sh.videoSrc);
    addRef(sh.posterSrc);
    addRef(sh.beforeVideoSrc);
    addRef(sh.afterVideoSrc);
  }
  for (const ds of parseMatrixManifest(readJson("matrix.json"))) {
    for (const sc of ds.scenes) {
      for (const scaleMap of Object.values(sc.scales)) {
        for (const src of Object.values(scaleMap)) addRef(src);
      }
    }
  }
  for (const sp of parseSpellsManifest(readJson("spells/manifest.json")).spells) {
    addRef(sp.beforeSrc);
    addRef(sp.afterSrc);
    addRef(sp.gifSrc);
    addRef(sp.mp4Src);
  }

  const allPreviewFiles = walkFiles(PREVIEWS_DIR);
  const strayGifs: string[] = [];
  const orphans: string[] = [];
  for (const full of allPreviewFiles) {
    const rel = relative(PREVIEWS_DIR, full).replace(/\\/g, "/");
    if (rel.toLowerCase().endsWith(".gif")) strayGifs.push(rel);
    if (!referenced.has(rel)) orphans.push(rel);
  }
  assert.equal(strayGifs.length, 0, `unexpected .gif files: ${strayGifs.join(", ")}`);
  assert.equal(orphans.length, 0, `orphaned media files in public/previews/: ${orphans.slice(0, 10).join(", ")}`);

  // Zero handwritten .js/.mjs/.cjs files in src/, scripts/, test/, or repo root
  for (const dir of ["src", "scripts", "test"]) {
    for (const full of walkFiles(join(REPO_ROOT, dir))) {
      assert.doesNotMatch(full, /\.(js|mjs|cjs)$/, `handwritten JS file forbidden: ${full}`);
    }
  }
  for (const name of readdirSync(REPO_ROOT)) {
    const full = join(REPO_ROOT, name);
    if (!statSync(full).isDirectory()) {
      assert.doesNotMatch(name, /\.(js|mjs|cjs)$/, `handwritten root JS file forbidden: ${name}`);
    }
  }

  // Official shadcn-svelte & Svelte 5 architecture assertions (zero SolidJS/React leftovers)
  assert.ok(existsSync(join(REPO_ROOT, "components.json")), "missing shadcn-svelte components.json");
  assert.ok(existsSync(join(REPO_ROOT, "src/lib/components/ui/button/index.ts")), "missing shadcn-svelte ui/button");
  const pkgRaw = readFileSync(join(REPO_ROOT, "package.json"), "utf8");
  for (const banned of ["solid-js", "vite-plugin-solid", "img-comparison-slider", "\"react\""]) {
    assert.ok(!pkgRaw.includes(banned), `legacy dependency ${banned} must not exist in package.json`);
  }

  const css = readFileSync(join(REPO_ROOT, "src/index.css"), "utf8");
  assert.match(css, /\.bof3-wipe-stage[^}]*touch-action:\s*none/, "wipe stage must isolate touch drag");
  assert.match(css, /min-height:\s*44px/, "src/index.css must enforce >=44px touch targets on coarse/mobile");
  assert.match(css, /touch-action:\s*pan-y/, "body must keep native vertical scroll");

  const explorerSrc = readFileSync(
    join(REPO_ROOT, "src/lib/components/studio/ExplorerSidebar.svelte"),
    "utf8",
  );
  assert.match(explorerSrc, /data-project-selector/, "ExplorerSidebar must expose project selector trigger");

  const stageSrc = readFileSync(
    join(REPO_ROOT, "src/lib/components/studio/MediaCompareStage.svelte"),
    "utf8",
  );
  assert.match(stageSrc, /onExpand\?\./, "MediaCompareStage title/media must open Lightbox");
  assert.match(stageSrc, /onStaticMediaPointerUp/, "MediaCompareStage still/loop views must open Lightbox");

  // Zero em/en dashes or retired copy in index.html, README.md, AGENTS.md, and studio sources
  for (const doc of ["index.html", "README.md", "AGENTS.md"]) {
    const content = readFileSync(join(REPO_ROOT, doc), "utf8");
    assert.doesNotMatch(content, /[\u2014\u2013]/, `${doc} must not contain em/en dashes`);
    if (doc !== "AGENTS.md") {
      assert.doesNotMatch(content, /Layout Lab|GIF Shorts|ryu-adult-3d/i, `${doc} contains retired copy`);
    }
  }
});

test("Studio Workbench Explorer grouping (Domain/PR/Release/Assets), media filters, project isolation, and Command Palette", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const spells = parseSpellsManifest(readJson("spells/manifest.json"));
  const allTracks: PreviewTrack[] = catalog.tracks.map((track) =>
    parseTrackManifest(track, readJson(track.manifest!)),
  );

  // Project isolation: BOF3 Enhanced excludes OpenBOF3 and Modern Assets
  const enhancedTracks = allTracks.filter((t) => t.project === "enhanced" && !t.archived);
  const enhancedShorts = shorts.filter((s) => s.project === "enhanced");
  assert.ok(enhancedTracks.length >= 20);
  assert.ok(!enhancedTracks.some((t) => t.id === "openbof3-v130-craft-feel"));
  assert.ok(!enhancedTracks.some((t) => t.id === "modern-assets"));

  // Media filters (All / Motion / Stills)
  const counts = countTracksByMedia(enhancedTracks, enhancedShorts);
  assert.equal(counts.all, enhancedTracks.length);
  assert.ok(counts.motion >= 10, `expected >= 10 motion tracks, got ${counts.motion}`);
  assert.ok(counts.stills >= 15, `expected >= 15 still tracks, got ${counts.stills}`);
  const motionOnly = filterTracksByMedia(enhancedTracks, enhancedShorts, "motion");
  assert.equal(motionOnly.length, counts.motion);
  assert.ok(motionOnly.some((t) => t.id === "luminous-materials"));
  assert.ok(!motionOnly.some((t) => t.id === "sky-bounds"));
  const stillsOnly = filterTracksByMedia(enhancedTracks, enhancedShorts, "stills");
  assert.equal(stillsOnly.length, counts.stills);
  assert.ok(stillsOnly.some((t) => t.id === "cinematic-atmosphere"));

  // 4 grouping modes: Domain, PR, Release, Assets
  const byDomain = groupTracksForExplorer(enhancedTracks, enhancedShorts, "domain");
  assert.ok(byDomain.length >= 6);
  assert.ok(byDomain.some((g) => g.label === "Lighting & Shadows"));
  assert.ok(byDomain.some((g) => g.label === "Water & Atmosphere"));

  const byPr = groupTracksForExplorer(enhancedTracks, enhancedShorts, "pr");
  assert.ok(byPr.length >= 15, `expected >= 15 PR groups, got ${byPr.length}`);
  assert.ok(byPr.some((g) => g.prNum === "307" && g.prUrl?.endsWith("/pull/307")));
  assert.ok(byPr.some((g) => g.prNum === "323" && g.prUrl?.endsWith("/pull/323")));
  // Unlinked tracks (e.g. OpenBOF3 release milestone) fall into Releases & Milestones group
  const openbofByPr = groupTracksForExplorer(
    allTracks.filter((t) => t.project === "openbof3"),
    shorts.filter((s) => s.project === "openbof3"),
    "pr",
  );
  assert.ok(openbofByPr.some((g) => g.id === "pr:milestones"));
  assert.equal(matchesPrFilter("#307", "307"), true);
  assert.equal(matchesPrFilter("#289 / #323", "323"), true);
  assert.equal(matchesPrFilter("#310 / decomp#4126", "310"), true);
  assert.equal(parsePrLink("bof3#571"), null);
  assert.equal(parsePrLink("openbof3#571"), null);
  assert.equal(parsePrLink("studio#571"), null);
  assert.equal(parsePrLink("assets#571"), null);
  assert.equal(
    parsePrLink("enhanced#307")?.url,
    "https://github.com/raulcorreia7/bof3-enhanced/pull/307",
  );
  assert.equal(parsePrLink("modpacks#58")?.url, "https://github.com/raulcorreia7/bof3-modpacks/pull/58");
  assert.equal(parsePrLink("tools#42")?.url, "https://github.com/raulcorreia7/bof3-tools/pull/42");
  const privatePrefixes = [
    ["bof3", "studio"].join("-"),
    ["remaster", "assets"].join("-"),
    ["bof3", "new"].join("-"),
    ["bof3", "private"].join("-"),
  ];
  assert.equal(parsePrLink(`${privatePrefixes[0]}#12`), null, "private repo prefix must never resolve to a GitHub URL");

  // Privacy boundary: zero private repo URLs or private repo names in src/, index.html, vite.config.ts
  const privateTokenRe = new RegExp(
    `github\\.com/raulcorreia7/bof3/|${privatePrefixes.join("|")}`,
    "i",
  );
  for (const full of walkFiles(join(REPO_ROOT, "src"))) {
    const content = readFileSync(full, "utf8");
    assert.doesNotMatch(content, privateTokenRe, `private repo reference leaked in ${full}`);
  }
  for (const rootFile of ["index.html", "vite.config.ts"]) {
    const content = readFileSync(join(REPO_ROOT, rootFile), "utf8");
    assert.doesNotMatch(content, privateTokenRe, `private repo reference leaked in ${rootFile}`);
  }

  // Visual audit regression: Sample 9 entries in battle-shimmer-stitch must reference fight_47 (not Gaist fight_35)
  const shimmerTrack: PreviewTrack | undefined = allTracks.find(
    (t) => t.id === "battle-shimmer-stitch",
  );
  assert.ok(shimmerTrack, "missing battle-shimmer-stitch track");
  for (const id of ["sample9-selection-crop", "sample9-selection-still"]) {
    assert.equal(
      shimmerTrack.entries.find((e) => e.id === id)?.scene,
      "fight_47",
      `${id} must point to Sample 9 (fight_47)`,
    );
  }

  const byRelease = groupTracksForExplorer(enhancedTracks, enhancedShorts, "release");
  assert.ok(byRelease.length >= 2);
  assert.ok(byRelease.some((g) => g.label === "v0.15.0"));
  const openbofTrack = allTracks.find((t) => t.id === "openbof3-v130-craft-feel")!;
  assert.equal(deriveTrackRelease(openbofTrack, shorts), "v1.3.0");

  const byAssets = groupTracksForExplorer(enhancedTracks, enhancedShorts, "assets");
  assert.equal(byAssets.length, enhancedTracks.length);
  const cineTrack = enhancedTracks.find((t) => t.id === "cinematic-atmosphere")!;
  const cineAssets = getTrackAssets(cineTrack, enhancedShorts);
  assert.ok(
    cineAssets.some((a) => a.title === "Farm / Late sun through the grass"),
    "Farm scene title must normalize cleanly in assets tree",
  );
  assert.equal(cleanDisplayTitle("Farm   /   Late sun through the grass"), "Farm / Late sun through the grass");

  // Command Palette cross-entity search
  const paletteItems = buildCommandPaletteItems({
    projects: ["enhanced", "openbof3", "assets"],
    tracks: allTracks,
    shorts,
    datasets,
    spells,
  });
  assert.ok(searchCommandPalette(paletteItems, "Farm Late sun").some((i) => i.kind === "scene"));
  assert.ok(searchCommandPalette(paletteItems, "#307").some((i) => i.kind === "pr" && i.prNum === "307"));
  assert.ok(searchCommandPalette(paletteItems, "Inferno").some((i) => i.kind === "spell"));
  assert.ok(searchCommandPalette(paletteItems, "Aspect Ratios").some((i) => i.kind === "matrix"));
  assert.ok(searchCommandPalette(paletteItems, "OpenBOF3").some((i) => i.kind === "project" && i.project === "openbof3"));

  // Canonical Discord-playable direct media URLs always target GitHub Pages origin
  assert.equal(
    buildCanonicalMediaUrl("./shorts/v0150-ocean-after.mp4"),
    "https://raulcorreia7.github.io/bof3-previews/shorts/v0150-ocean-after.mp4",
  );
  assert.equal(
    buildCanonicalMediaUrl("./shorts/v0150-ocean.gif"),
    "https://raulcorreia7.github.io/bof3-previews/shorts/v0150-ocean.gif",
  );

  // Zero fake/procedural ambient audio UI strings or em/en dashes in src/lib/components/studio
  const studioDir = fileURLToPath(new URL("../src/lib/components/studio", import.meta.url));
  for (const name of readdirSync(studioDir)) {
    if (!name.endsWith(".svelte") && !name.endsWith(".ts")) continue;
    const content = readFileSync(join(studioDir, name), "utf8");
    assert.doesNotMatch(
      content,
      /procedural ambient audio|Original ambient audio/i,
      `${name} must not label audio as procedural/original ambient audio`,
    );
    assert.doesNotMatch(content, /[\u2014\u2013]/, `${name} must not contain em/en dashes`);
  }
});

test("StudioInputs state, zero-copy File.slice() and HTTP Range byte streaming, and repro -> bof3:stage-scene payloads", async () => {
  // 1. URL validation & sources.toml parsing
  assert.equal(isValidRuntimeUrl("https://example.com/bof3-shell/"), true);
  assert.equal(isValidRuntimeUrl("https://studio.tailnet.ts.net/"), true);
  assert.equal(isValidRuntimeUrl("http://127.0.0.1:8080/"), true);
  assert.equal(isValidRuntimeUrl("http://localhost:5173/"), true);
  assert.equal(isValidRuntimeUrl("http://[::1]:8765/"), true);
  assert.equal(isValidRuntimeUrl("http://192.168.100.30:8765/"), true);
  assert.equal(isValidRuntimeUrl("http://100.100.10.2:8765/"), true);
  assert.equal(isValidRuntimeUrl("http://10.0.0.5:8765/"), true);
  assert.equal(isValidRuntimeUrl("http://172.16.5.2:8765/"), true);
  assert.equal(isValidRuntimeUrl("http://bof3.ts.net:8765/"), true);
  assert.equal(isValidRuntimeUrl("javascript:alert(1)"), false);
  assert.equal(isValidRuntimeUrl("http://insecure.example.com/shell.html"), false);
  assert.equal(isValidRuntimeUrl("http://example.com/"), false);

  const parsedToml = parseSourcesToml(`
    # User-supplied local sources
    engine_url = "http://127.0.0.1:8080/"
    disc_url = "https://cdn.example.com/disc.bin"
    total_bytes = 681574400
  `);
  assert.equal(parsedToml.engineUrl, "http://127.0.0.1:8080/");
  assert.equal(parsedToml.discUrl, "https://cdn.example.com/disc.bin");
  assert.equal(parsedToml.totalBytes, 681574400);

  // 2. Zero-copy File.slice() verification: track exact slice calls and ensure full 650MB is NEVER read
  const virtualDiscSize = 650 * 1024 * 1024;
  const sliceCalls: [number, number][] = [];
  const fakeDiscSource: ByteSliceSource = {
    name: "bof3-usa.bin",
    size: virtualDiscSize,
    slice(start = 0, end = 0) {
      sliceCalls.push([start, end]);
      const len = Math.max(0, end - start);
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = (start + i) & 0xff;
      return { arrayBuffer: async () => bytes.buffer };
    },
  };
  const fakeModSource: ByteSliceSource = {
    name: "wave4-sprites.pk4",
    size: 4096,
    slice(start = 0, end = 0) {
      const bytes = new Uint8Array(Math.max(0, end - start)).fill(0x5a);
      return { arrayBuffer: async () => bytes.buffer };
    },
  };

  const state: StudioInputsState = {
    studioServer: { kind: "none" },
    engine: { kind: "url", url: "http://127.0.0.1:8080/", label: "127.0.0.1:8080" },
    disc: attachDiscFiles([fakeDiscSource]),
    mods: [makeLocalInputFile(fakeModSource)],
    saves: [],
  };

  assert.equal(countActiveInputs(state), 3);
  assert.equal(hasLiveEngineReady(state), true);
  assert.equal(hasLiveEngineReady(EMPTY_INPUTS_STATE), false);

  const mountMsg = buildMountInputsMessage(state);
  assert.equal(mountMsg.type, "bof3:mount-inputs");
  assert.equal(mountMsg.disc.kind, "local");
  assert.equal(mountMsg.mods.length, 1);

  const host = new ByteRangeStreamHost(state);

  // First read hits File.slice(2048, 4096)
  const r1 = await host.handleReadRange({
    type: "bof3:read-range",
    requestId: "req-1",
    resource: "disc",
    offset: 2048,
    length: 2048,
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.cacheHit, false);
  assert.equal(r1.length, 2048);
  assert.equal(r1.totalSize, virtualDiscSize);
  assert.deepEqual(sliceCalls, [[2048, 4096]]);

  // Second identical read hits LRU cache with ZERO additional File.slice() calls!
  const r2 = await host.handleReadRange({
    type: "bof3:read-range",
    requestId: "req-2",
    resource: "disc",
    offset: 2048,
    length: 2048,
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.cacheHit, true);
  assert.equal(sliceCalls.length, 1);
  const tel = host.getTelemetry();
  assert.equal(tel.streamedBytes, 2048);
  assert.equal(tel.cacheHitPct, 50);
  assert.match(formatStreamTelemetry(tel), /Streamed: 0\.0 MB \/ 650 MB \| Cache Hit 50%/);

  // Mod byte-range read
  const modRead = await host.handleReadRange({
    type: "bof3:read-range",
    requestId: "req-3",
    resource: "mod",
    name: "wave4-sprites.pk4",
    offset: 0,
    length: 64,
  });
  assert.equal(modRead.ok, true);
  assert.equal(new Uint8Array(modRead.buffer!)[0], 0x5a);

  // 3. HTTP Range byte-range streaming handler
  let capturedRangeHeader = "";
  const rangeHost = new ByteRangeStreamHost(
    {
      ...EMPTY_INPUTS_STATE,
      disc: {
        kind: "url",
        url: "https://cdn.example.com/disc.bin",
        manifestType: "range",
        totalBytes: 0,
        label: "cdn.example.com/disc.bin",
      },
    },
    {
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        capturedRangeHeader = (init?.headers as Record<string, string>)?.Range ?? "";
        const payload = new Uint8Array([1, 2, 3, 4]);
        return new Response(payload, {
          status: 206,
          headers: { "content-range": "bytes 100-103/1048576" },
        });
      }) as typeof fetch,
    },
  );
  const remoteRes = await rangeHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "remote-1",
    resource: "disc",
    offset: 100,
    length: 4,
  });
  assert.equal(capturedRangeHeader, "bytes=100-103");
  assert.equal(remoteRes.ok, true);
  assert.equal(remoteRes.totalSize, 1048576);
  assert.deepEqual([...new Uint8Array(remoteRes.buffer!)], [1, 2, 3, 4]);

  // 4. repro -> bof3:stage-scene payload generation (Track, Matrix, and Spells)
  const catalog = parseCatalog(readJson("catalog.json"));
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  const cineCat = catalog.tracks.find((t) => t.id === "cinematic-atmosphere")!;
  const cineTrack = parseTrackManifest(cineCat, readJson(cineCat.manifest!));
  const farmAsset = getTrackAssets(cineTrack, shorts).find(
    (a) => a.title === "Farm / Late sun through the grass",
  )!;
  const trackStage = buildStageSceneFromTrack(cineTrack, farmAsset);
  assert.equal(trackStage.kind, "track");
  assert.match(trackStage.pr ?? "", /#289/);
  assert.equal(trackStage.area, "area_013");
  assert.equal(trackStage.preset, "diorama");
  assert.equal(trackStage.videoSettings.color_grade, "filmic_neutral");
  assert.equal(trackStage.vblank, 4250);

  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const aspects = datasets.find((d) => d.id === "aspects")!;
  const matrixStage = buildStageSceneFromMatrix(aspects, aspects.scenes[0]!, "21x9", "1x");
  assert.equal(matrixStage.kind, "matrix");
  assert.equal(matrixStage.aspect, "21:9");
  assert.equal(matrixStage.preset, "diorama");

  const spells = parseSpellsManifest(readJson("spells/manifest.json"));
  const lightning = spells.spells.find((s) => s.id === "098-lightning")!;
  const spellStage = buildStageSceneFromSpell(lightning);
  assert.equal(spellStage.kind, "spell");
  assert.equal(spellStage.abilityId, 98);
  assert.equal(spellStage.pr, "#282");
  assert.match(spellStage.cli, /--sim-setup effect\.toml/);

  const poison = spells.spells.find((s) => s.id === "aura-poison")!;
  assert.equal(buildStageSceneFromSpell(poison).auraIndex, 5);

  // 5. Rust Studio Server auto-detect & Play Live / bof3:play-slice payload generation
  const serverOk = await probeStudioServer("http://127.0.0.1:8787", {
    autoDetected: true,
    fetchImpl: (async (url: string | URL | Request) => {
      assert.equal(String(url), "http://127.0.0.1:8787/api/v1/health");
      return new Response(
        JSON.stringify({
          ok: true,
          version: "0.2.0",
          engine_url: "/engines/latest/",
          disc: true,
          slices: true,
          disc_bytes: 681574400,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });
  assert.equal(serverOk.kind, "connected");
  if (serverOk.kind === "connected") {
    assert.equal(serverOk.engineUrl, "http://127.0.0.1:8787/engines/latest/");
    assert.equal(serverOk.discBytes, 681574400);
    assert.equal(serverOk.hasDisc, true);
    assert.equal(serverOk.hasSlices, true);
    assert.equal(hasLiveEngineReady({ ...EMPTY_INPUTS_STATE, studioServer: serverOk }), true);
    const playSlice = buildPlaySlicePayload(spellStage, serverOk);
    assert.equal(playSlice.sliceId, "spell:098-lightning");
    assert.equal(playSlice.spell?.abilityId, 98);
    assert.equal(
      playSlice.stateUrl,
      "http://127.0.0.1:8787/api/v1/slices/spell%3A098-lightning/state",
    );
  }

  // Standalone static GitHub Pages fallback (404 returns kind: "none" cleanly)
  const serverOffline = await probeStudioServer("", {
    fetchImpl: (async () => new Response("Not Found", { status: 404 })) as typeof fetch,
  });
  assert.equal(serverOffline.kind, "none");

  // 6. Zero-config discoverStudioServer + autoWireStudioServer (/api/v1/*)
  const requestedUrls: string[] = [];
  const discovered = await discoverStudioServer("http://192.168.100.30:8765", {
    autoDetected: true,
    fetchImpl: (async (url: string | URL | Request) => {
      const s = String(url);
      requestedUrls.push(s);
      if (s.endsWith("/api/v1/health")) {
        return new Response(JSON.stringify({ ok: true, disc: true, mods: true, capture: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (s.endsWith("/api/v1/disc/info")) {
        return new Response(
          JSON.stringify({ serial: "SLUS-00422", total_bytes: 442938048, sector_size: 2352 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (s.endsWith("/api/v1/engines")) {
        return new Response(JSON.stringify({ engines: [{ id: "bof3-enhanced", shell: "enhanced/index.html" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (s.endsWith("/api/v1/mods/list")) {
        return new Response(JSON.stringify({ packs: [{ id: "wave4", name: "wave4.pk4", size: 4096 }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  });
  assert.equal(discovered.kind, "connected");
  assert.equal(requestedUrls.length, 4);
  if (discovered.kind === "connected") {
    assert.equal(discovered.discUrl, "http://192.168.100.30:8765/api/v1/disc/range");
    assert.equal(discovered.discSerial, "SLUS-00422");
    assert.equal(discovered.discBytes, 442938048);
    assert.equal(discovered.engineUrl, "http://192.168.100.30:8765/engines/enhanced/index.html");
    assert.equal(discovered.serverMods?.length, 1);
  }

  const autoWired = autoWireStudioServer(EMPTY_INPUTS_STATE, discovered);
  assert.equal(autoWired.disc.kind, "url");
  if (autoWired.disc.kind === "url") {
    assert.equal(autoWired.disc.url, "http://192.168.100.30:8765/api/v1/disc/range");
    assert.equal(autoWired.disc.totalBytes, 442938048);
  }
  assert.equal(autoWired.engine.kind, "url");
  if (autoWired.engine.kind === "url") {
    assert.equal(autoWired.engine.url, "http://192.168.100.30:8765/engines/enhanced/index.html");
  }
  assert.equal(hasLiveEngineReady(autoWired), true);

  // When /api/v1/health returns 404 on static hosts, discoverStudioServer stops at 1 request
  const offlineCalls: string[] = [];
  const staticHost = await discoverStudioServer("", {
    fetchImpl: (async (url: string | URL | Request) => {
      offlineCalls.push(String(url));
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  });
  assert.equal(staticHost.kind, "none");
  assert.deepEqual(offlineCalls, ["/api/v1/health"]);

  // Gate /api/v1/mods/list on health.mods ?? health.studio (zero 404s on public read-only edge)
  const makeModsMock = (health: Record<string, unknown>, seen: string[]): typeof fetch =>
    (async (url: string | URL | Request) => {
      const s = String(url);
      seen.push(s);
      if (s.endsWith("/api/v1/health")) {
        return new Response(JSON.stringify(health), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (s.endsWith("/api/v1/engines")) {
        return new Response(JSON.stringify({ engines: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (s.endsWith("/api/v1/mods/list")) {
        return new Response(JSON.stringify({ packs: [{ id: "hd-ui", name: "hd-ui.pk4" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

  const noModsSeen: string[] = [];
  const noModsServer = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeModsMock({ ok: true, disc: false, studio: false }, noModsSeen),
  });
  assert.equal(noModsServer.kind, "connected");
  if (noModsServer.kind === "connected") {
    assert.equal(noModsServer.hasMods, false);
    assert.equal(noModsServer.serverMods?.length, 0);
  }
  assert.equal(
    noModsSeen.some((u) => u.endsWith("/api/v1/mods/list")),
    false,
    "must not probe /api/v1/mods/list when studio=false and mods omitted",
  );

  const explicitFalseSeen: string[] = [];
  const explicitFalseServer = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeModsMock({ ok: true, mods: false, studio: true }, explicitFalseSeen),
  });
  assert.equal(explicitFalseServer.kind, "connected");
  if (explicitFalseServer.kind === "connected") {
    assert.equal(explicitFalseServer.hasMods, false);
  }
  assert.equal(
    explicitFalseSeen.some((u) => u.endsWith("/api/v1/mods/list")),
    false,
    "explicit mods:false overrides studio:true",
  );

  const legacyStudioSeen: string[] = [];
  const legacyStudioServer = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeModsMock({ ok: true, studio: true }, legacyStudioSeen),
  });
  assert.equal(legacyStudioServer.kind, "connected");
  if (legacyStudioServer.kind === "connected") {
    assert.equal(legacyStudioServer.hasMods, true);
    assert.equal(legacyStudioServer.serverMods?.length, 1);
  }
  assert.equal(
    legacyStudioSeen.some((u) => u.endsWith("/api/v1/mods/list")),
    true,
    "legacy studio:true without mods field still discovers /api/v1/mods/list",
  );

  // Bare directory engine IDs normalize with trailing slash and embed=studio query parameter
  const dirDiscovered = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: (async (url: string | URL | Request) => {
      const s = String(url);
      if (s === "/api/v1/health") {
        return new Response(JSON.stringify({ ok: true, disc: false, capture: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (s === "/api/v1/engines") {
        return new Response(JSON.stringify({ engines: ["bof3-enhanced"] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  });
  assert.equal(dirDiscovered.kind, "connected");
  if (dirDiscovered.kind === "connected") {
    assert.equal(dirDiscovered.engineUrl, "/engines/bof3-enhanced/");
    assert.equal(resolveStudioEmbedUrl(dirDiscovered.engineUrl), "/engines/bof3-enhanced/?embed=studio");
  }
  assert.equal(
    resolveStudioEmbedUrl("/engines/bof3-enhanced/?foo=1#top"),
    "/engines/bof3-enhanced/?foo=1&embed=studio#top",
  );
  assert.equal(
    resolveStudioEmbedUrl("/engines/bof3-enhanced/?embed=studio"),
    "/engines/bof3-enhanced/?embed=studio",
  );

  // Preferred /engines/latest/ auto-selection + custom override preservation + query override
  const latestDiscovered = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: (async (url: string | URL | Request) => {
      const s = String(url);
      if (s === "/api/v1/health") {
        return new Response(
          JSON.stringify({ ok: true, disc: false, default_engine: "bof3-enhanced", engine_url: "/engines/latest/" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (s === "/api/v1/engines") {
        return new Response(
          JSON.stringify({
            engines: ["alpha", "bof3-enhanced"],
            default: "bof3-enhanced",
            latest: "/engines/latest/",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  });
  assert.equal(latestDiscovered.kind, "connected");
  if (latestDiscovered.kind === "connected") {
    assert.equal(latestDiscovered.engineUrl, "/engines/latest/");
  }
  const autoLatest = autoWireStudioServer(EMPTY_INPUTS_STATE, latestDiscovered);
  assert.equal(autoLatest.engine.kind, "url");
  if (autoLatest.engine.kind === "url") {
    assert.equal(autoLatest.engine.url, "/engines/latest/");
  }
  const withCustomOverride = autoWireStudioServer(
    {
      ...EMPTY_INPUTS_STATE,
      engine: { kind: "url", url: "https://custom.example/wasm/", label: "custom", origin: "user" },
    },
    latestDiscovered,
  );
  assert.equal(withCustomOverride.engine.kind, "url");
  if (withCustomOverride.engine.kind === "url") {
    assert.equal(withCustomOverride.engine.url, "https://custom.example/wasm/");
  }
  const fromQuery = loadPersistedInputs("?engine=https://custom.example/wasm/");
  assert.equal(fromQuery.engine.kind, "url");
  if (fromQuery.engine.kind === "url") {
    assert.equal(fromQuery.engine.url, "https://custom.example/wasm/");
  }
  const rejectedQuery = loadPersistedInputs("?engine=javascript:alert(1)");
  assert.equal(rejectedQuery.engine.kind, "none");
  assert.equal(resolveStudioEmbedUrl("blob:https://example.test/1234"), "blob:https://example.test/1234");

  // 7. 1-click Local Game Folder scanner (disc + cue, mods, saves, local WASM shell)
  const makeMockFile = (name: string, size: number): ByteSliceSource => ({
    name,
    size,
    slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
  });
  const folderFiles: ByteSliceSource[] = [
    makeMockFile("Breath of Fire III (USA).cue", 256),
    makeMockFile("Breath of Fire III (USA) (Track 1).bin", 442_938_048),
    makeMockFile("tiny-helper.bin", 1024),
    makeMockFile("hd-sprites.pk4", 8_388_608),
    makeMockFile("hd-portraits.zip", 4_194_304),
    makeMockFile("slot1.mcr", 131_072),
    makeMockFile("backup.srm", 65_536),
    makeMockFile("index.html", 4096),
    makeMockFile("bof3.wasm", 3_145_728),
    makeMockFile("README.txt", 512),
  ];
  const scanned = scanLocalFolderFiles(folderFiles, {
    folderName: "bof3-game",
    createObjectUrl: (src) => `blob:local/${src.name}`,
  });
  assert.equal(scanned.counts.disc, 2, "cue + real >=10MB disc bin, excluding tiny unrelated bin");
  assert.equal(scanned.counts.mods, 2);
  assert.equal(scanned.counts.saves, 2);
  assert.equal(scanned.counts.engine, 2);
  assert.equal(scanned.engineEntryUrl, "blob:local/index.html");
  assert.match(scanned.summaryLabel, /2 disc files · 2 mods · 2 saves · WASM engine/);

  const wiredFromFolder = applyLocalFolderScan(EMPTY_INPUTS_STATE, scanned);
  assert.equal(wiredFromFolder.disc.kind, "local");
  assert.equal(wiredFromFolder.engine.kind, "local");
  assert.equal(wiredFromFolder.mods.length, 2);
  assert.equal(wiredFromFolder.saves.length, 2);
  assert.equal(hasLiveEngineReady(wiredFromFolder), true);
  // Applying same scan twice deduplicates mods/saves cleanly
  const wiredTwice = applyLocalFolderScan(wiredFromFolder, scanned);
  assert.equal(wiredTwice.mods.length, 2);
  assert.equal(wiredTwice.saves.length, 2);
});

test("vite build uses relative base path for portable root and subpath static hosting", () => {
  const viteCfg = readFileSync(fileURLToPath(new URL("../vite.config.ts", import.meta.url)), "utf8");
  assert.match(viteCfg, /base:\s*["']\.\/["']/, "vite.config.ts must use relative base './'");
});

test("multi-repo PRs and tracks sort by real chronological timestamp/milestone order, never raw cross-repo PR numbers", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  const allTracks: PreviewTrack[] = catalog.tracks.map((track) =>
    parseTrackManifest(track, readJson(track.manifest!)),
  );

  // Every catalog track must carry a valid ISO-8601 updated_at timestamp
  for (const track of catalog.tracks) {
    assert.ok(track.updatedAt, `track ${track.id} is missing updated_at`);
    assert.ok(Number.isFinite(Date.parse(track.updatedAt!)), `track ${track.id} has invalid updated_at: ${track.updatedAt}`);
  }

  // Real chronological PR order in enhanced: #323 first (above #288/#323 follow-ups), then #317, #316, #281, #312, #310/decomp#4126
  const enhancedTracks = allTracks.filter((t) => t.project === "enhanced" && !t.archived);
  const enhancedShorts = shorts.filter((s) => s.project === "enhanced");
  const byPr = groupTracksForExplorer(enhancedTracks, enhancedShorts, "pr");
  assert.equal(byPr[0]?.pr, "#323", `expected #323 first, got ${byPr[0]?.pr}`);
  assert.equal(byPr[1]?.pr, "#317", `expected #317 second, got ${byPr[1]?.pr}`);
  assert.equal(byPr[2]?.pr, "#316", `expected #316 third, got ${byPr[2]?.pr}`);
  assert.equal(byPr[3]?.pr, "#281", `expected #281 fourth (merged after #312), got ${byPr[3]?.pr}`);
  assert.equal(byPr[byPr.length - 1]?.pr, "#279", `expected #279 last, got ${byPr[byPr.length - 1]?.pr}`);

  // UI domain must place newer #323 RmlUi Classic Skin and #316 Steam Deck Updater ahead of #302, #293, and #279
  const byDomain = groupTracksForExplorer(enhancedTracks, enhancedShorts, "domain");
  const uiDomain = byDomain.find((g) => g.label === "UI, Fonts & Native Layouts");
  assert.ok(uiDomain, "missing UI, Fonts & Native Layouts domain");
  assert.deepEqual(
    uiDomain.tracks.map((r) => r.track.id),
    ["rmlui-classic-skin", "steam-deck-updater", "mods-ui", "stage-landings", "modern-font"],
  );

  // Cross-repo PRs: decomp#4128 (older) MUST sort AFTER enhanced#316 and openbof3#240 (newer)
  const makeSyntheticTrack = (overrides: Partial<PreviewTrack> & { id: string }): PreviewTrack => ({
    project: "enhanced",
    title: overrides.id,
    category: "Bug Fixes",
    entries: [],
    ...overrides,
  });
  const syntheticMultiRepo: PreviewTrack[] = [
    makeSyntheticTrack({
      id: "decomp-4128",
      pr: "decomp#4128",
      updatedAt: "2026-12-29T16:23:11Z",
    }),
    makeSyntheticTrack({
      id: "enhanced-316",
      pr: "enhanced#316",
      updatedAt: "2026-12-29T17:12:37Z",
    }),
    makeSyntheticTrack({
      id: "openbof3-240",
      project: "openbof3",
      pr: "openbof3#240",
      updatedAt: "2026-12-29T18:30:00Z",
    }),
  ];
  assert.deepEqual(
    sortTracksChronologically(syntheticMultiRepo).map((t) => t.id),
    ["openbof3-240", "enhanced-316", "decomp-4128"],
  );
  const multiRepoPrGroups = groupTracksForExplorer(syntheticMultiRepo, [], "pr");
  assert.deepEqual(
    multiRepoPrGroups.map((g) => g.pr),
    ["openbof3#240", "enhanced#316", "decomp#4128"],
  );

  // Cross-repo PR link & reference parsing
  assert.equal(parsePrLink("decomp#4126")?.url, "https://github.com/raulcorreia7/bof3-decomp/pull/4126");
  const dualRefs = parsePrRefs("#310 / decomp#4126", "enhanced");
  assert.equal(dualRefs.length, 2);
  assert.equal(dualRefs[0]?.repo, "bof3-enhanced");
  assert.equal(dualRefs[1]?.repo, "bof3-decomp");
});

test("LiveEngineViewport origin resolution and postMessage origin enforcement reject wildcard and untrusted origins", () => {
  assert.equal(
    resolveRuntimeOrigin("http://127.0.0.1:8765/runtime/index.html", "https://previews.example.com/"),
    "http://127.0.0.1:8765",
  );
  assert.equal(
    resolveRuntimeOrigin("/runtime/index.html", "https://previews.example.com/app/"),
    "https://previews.example.com",
  );
  assert.equal(
    resolveRuntimeOrigin("blob:https://previews.example.com/550e8400-e29b-41d4-a716-446655440000"),
    "https://previews.example.com",
  );
  assert.equal(resolveRuntimeOrigin("blob:null/550e8400-e29b-41d4-a716-446655440000"), null);
  assert.equal(resolveRuntimeOrigin("data:text/html,<h1>hi</h1>"), null);
  assert.equal(resolveRuntimeOrigin("javascript:alert(1)"), null);
  assert.equal(resolveRuntimeOrigin(undefined), null);

  assert.equal(isAllowedRuntimeOrigin("http://127.0.0.1:8765", "http://127.0.0.1:8765"), true);
  assert.equal(isAllowedRuntimeOrigin("https://evil.example", "http://127.0.0.1:8765"), false);
  assert.equal(isAllowedRuntimeOrigin("null", null), false);
  assert.equal(isAllowedRuntimeOrigin("null", "null"), false);

  const viewportSrc = readFileSync(
    join(process.cwd(), "src", "lib", "components", "studio", "LiveEngineViewport.svelte"),
    "utf8",
  );
  assert.doesNotMatch(
    viewportSrc,
    /\.postMessage\([^)]*["']\*["']/,
    "LiveEngineViewport must never use wildcard '*' targetOrigin in postMessage",
  );
  assert.match(
    viewportSrc,
    /isAllowedRuntimeOrigin\(event\.origin/,
    "LiveEngineViewport must validate event.origin on inbound messages",
  );
  for (const inboundType of [
    "bof3:mounted",
    "bof3:state-loaded",
    "bof3:state-unloaded",
    "bof3:error",
  ]) {
    assert.ok(
      viewportSrc.includes(`"${inboundType}"`),
      `LiveEngineViewport must handle inbound ${inboundType}`,
    );
  }
  assert.ok(
    viewportSrc.includes("postLoadStateMessage"),
    "LiveEngineViewport must dispatch bof3:load-state via postLoadStateMessage",
  );
});

test("bof3:load-state message builder and postLoadStateMessage enforce payload requirements and strict targetOrigin", () => {
  // Valid with stateUrl + sliceId + settings
  const byUrl = buildLoadStateMessage({
    sliceId: "track:boss-shadows/fight-01",
    stateUrl: "http://127.0.0.1:8765/api/v1/slices/boss-shadows/state",
    preset: "modern-hd",
    aspect: "16:9",
    settings: { internal_res: 4 },
  });
  assert.equal(byUrl.type, "bof3:load-state");
  assert.equal(byUrl.payload.sliceId, "track:boss-shadows/fight-01");
  assert.equal(
    byUrl.payload.stateUrl,
    "http://127.0.0.1:8765/api/v1/slices/boss-shadows/state",
  );
  assert.equal(byUrl.payload.preset, "modern-hd");
  assert.equal(byUrl.payload.aspect, "16:9");
  assert.deepEqual(byUrl.payload.settings, { internal_res: 4 });

  // Valid with raw binary snapshot (Uint8Array or ArrayBuffer)
  const snapshotBytes = new Uint8Array([0x42, 0x4f, 0x46, 0x33]);
  const byBytes = buildLoadStateMessage({ state: snapshotBytes });
  assert.equal(byBytes.type, "bof3:load-state");
  assert.equal(byBytes.payload.state, snapshotBytes);

  // Rejects empty payloads missing state, stateUrl, and sliceId
  assert.throws(
    () => buildLoadStateMessage({ preset: "modern-hd", sliceId: "   ", stateUrl: "" }),
    /requires state, stateUrl, or sliceId/,
  );

  // postLoadStateMessage enforces strict targetOrigin and rejects wildcard or invalid origins
  const sent: { message: unknown; targetOrigin: string }[] = [];
  const fakeWindow = {
    postMessage(message: unknown, targetOrigin: string) {
      sent.push({ message, targetOrigin });
    },
  };

  assert.equal(
    postLoadStateMessage(fakeWindow, "*", { sliceId: "track:water" }),
    null,
    "wildcard '*' targetOrigin must be rejected",
  );
  assert.equal(
    postLoadStateMessage(fakeWindow, "null", { sliceId: "track:water" }),
    null,
    "opaque 'null' targetOrigin must be rejected",
  );
  assert.equal(
    postLoadStateMessage(fakeWindow, null, { sliceId: "track:water" }),
    null,
    "missing targetOrigin must be rejected",
  );
  assert.equal(
    postLoadStateMessage(fakeWindow, "http://127.0.0.1:8765/runtime/", { sliceId: "track:water" }),
    null,
    "non-origin URL with path must be rejected",
  );
  assert.equal(
    postLoadStateMessage(fakeWindow, "javascript:alert(1)", { sliceId: "track:water" }),
    null,
    "non-http(s) scheme must be rejected",
  );
  assert.equal(sent.length, 0);

  const dispatched = postLoadStateMessage(fakeWindow, "http://127.0.0.1:8765", {
    sliceId: "track:water",
    stateUrl: "http://127.0.0.1:8765/api/v1/slices/water/state",
  });
  assert.ok(dispatched);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.targetOrigin, "http://127.0.0.1:8765");
  assert.deepEqual(sent[0]?.message, dispatched);
});

test("reduceLiveRuntimeMessage handles mounted, state-loaded, state-unloaded, and error lifecycle events", () => {
  const ready = reduceLiveRuntimeMessage(INITIAL_LIVE_RUNTIME_STATE, {
    type: "bof3:ready",
    version: "1",
    capabilities: ["load-state", "unload-state"],
  });
  assert.equal(ready.phase, "ready");
  assert.equal(ready.runtimeReady, true);
  assert.equal(ready.errorMessage, null);

  const mounted = reduceLiveRuntimeMessage(ready, { type: "bof3:mounted" });
  assert.equal(mounted.phase, "mounted");
  assert.equal(mounted.inputsMounted, true);
  assert.equal(mounted.statusLabel, "Inputs mounted");
  assert.equal(mounted.errorMessage, null);

  const loaded = reduceLiveRuntimeMessage(mounted, {
    type: "bof3:state-loaded",
    sliceId: "track:chrysm-lasers/scene-1",
  });
  assert.equal(loaded.phase, "loaded");
  assert.equal(loaded.loadedSliceId, "track:chrysm-lasers/scene-1");
  assert.equal(loaded.statusLabel, "State loaded (track:chrysm-lasers/scene-1)");
  assert.equal(loaded.errorMessage, null);

  const switched = reduceLiveRuntimeMessage(loaded, {
    type: "bof3:state-unloaded",
    reason: "switch",
  });
  assert.equal(switched.phase, "unloaded");
  assert.equal(switched.loadedSliceId, null);
  assert.equal(switched.statusLabel, "Switching slice...");

  const stopped = reduceLiveRuntimeMessage(loaded, {
    type: "bof3:state-unloaded",
    reason: "stop",
  });
  assert.equal(stopped.phase, "unloaded");
  assert.equal(stopped.statusLabel, "State unloaded");

  const errored = reduceLiveRuntimeMessage(loaded, {
    type: "bof3:error",
    message: "Expected a snapshot or slice ID",
  });
  assert.equal(errored.phase, "error");
  assert.equal(errored.errorMessage, "Expected a snapshot or slice ID");
  assert.equal(errored.statusLabel, "Runtime error: Expected a snapshot or slice ID");

  const recovered = reduceLiveRuntimeMessage(errored, {
    type: "bof3:state-loaded",
    sliceId: "spell:001-flare",
  });
  assert.equal(recovered.phase, "loaded");
  assert.equal(recovered.errorMessage, null);
  assert.equal(recovered.loadedSliceId, "spell:001-flare");
});

test("all 9/9 Studio embed protocol messages are typed, exported, and wired in LiveEngineViewport", () => {
  const expected = [
    "bof3:ready",
    "bof3:mount-inputs",
    "bof3:stage-scene",
    "bof3:apply-settings",
    "bof3:read-range",
    "bof3:play-slice",
    "bof3:load-state",
    "bof3:unload-state",
    "bof3:telemetry",
  ] as const;

  assert.deepEqual(BOF3_EMBED_PROTOCOL_MESSAGES, expected);

  const viewportSrc = readFileSync(
    join(process.cwd(), "src", "lib", "components", "studio", "LiveEngineViewport.svelte"),
    "utf8",
  );
  const studioInputsSrc = readFileSync(
    join(process.cwd(), "src", "lib", "studioInputs.ts"),
    "utf8",
  );

  for (const msgType of expected) {
    assert.ok(
      studioInputsSrc.includes(`"${msgType}"`),
      `studioInputs.ts must define ${msgType}`,
    );
  }
  assert.match(viewportSrc, /new MessageChannel\(\)/, "LiveEngineViewport must transfer MessageChannel port2");
  assert.match(viewportSrc, /\[channel\.port2\]/, "LiveEngineViewport must transfer channel.port2 on bof3:mount-inputs");
  assert.match(viewportSrc, /buildLaunchSceneMessage/, "LiveEngineViewport must collapse launch into 1 idempotent message");
  assert.match(viewportSrc, /streamHost\.updateState\(inputs\)/, "LiveEngineViewport must call streamHost.updateState(inputs)");
  assert.doesNotMatch(viewportSrc, /bof3:stage-scene/, "LiveEngineViewport must not send a 4-message synchronous launch burst");

  // Verify full typed load-state payload fields round-trip cleanly into Bof3RuntimeMessage
  const fullLoadState: Bof3RuntimeMessage = buildLoadStateMessage({
    sliceId: "track:openbof3-v141/garr-angler-kyrie",
    stateUrl: "http://127.0.0.1:8765/api/v1/slices/garr-angler-kyrie/state",
    preset: "balanced",
    aspect: "16:9",
    area: 75,
    encounter: 36,
    spell: { id: "kyrie", abilityId: 105 },
    settings: { renderer: "vulkan" },
    videoSettings: { widescreen: "16:9" },
  });
  assert.equal(fullLoadState.type, "bof3:load-state");
  assert.equal(fullLoadState.payload.area, 75);
  assert.equal(fullLoadState.payload.encounter, 36);
  assert.deepEqual(fullLoadState.payload.spell, { id: "kyrie", abilityId: 105 });
  assert.deepEqual(fullLoadState.payload.videoSettings, { widescreen: "16:9" });
});
