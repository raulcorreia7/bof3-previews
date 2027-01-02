import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  buildLosslessStillArgs,
  buildMp4EncodeArgs,
  buildPosterEncodeArgs,
  MAX_MP4_BYTES as PACK_MEDIA_MAX_MP4_BYTES,
} from "../scripts/pack-media.ts";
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
import { buildCommandPaletteItems, searchCommandPalette } from "../src/lib/search.ts";
import {
  buildStageSceneFromMatrix,
  buildStageSceneFromSpell,
  buildStageSceneFromTrack,
} from "../src/lib/studio/protocol.ts";
import {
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
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    fps: den ? (num ?? 0) / den : 0,
    duration: Number(parsed.format?.duration ?? 0),
    audioStreams,
  };
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await fn(items[idx]!);
      }
    }),
  );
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
  return existsSync(join(PREVIEWS_DIR, resolvedPath.replace(/^\.\//, "")));
}

test("catalog, site.json, and all track manifests parse with valid assets, timestamps, and discussions", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  const siteConfig = SiteConfigSchema.parse(readJson("site.json"));
  assert.equal(catalog.schema, 1);
  assert.equal(siteConfig.schema, 1);
  const landing = catalog.tracks.find(track => track.id === siteConfig.defaultTrack);
  assert.ok(landing && landing.project === siteConfig.defaultProject);
  const first = parseTrackManifest(landing, readJson(landing.manifest)).entries[0];
  assert.ok(first?.beforeVideoSrc && first.afterVideoSrc);
  assert.equal(first.posterSrc, "./" + siteConfig.landingCovers.index.src);
  assert.ok(catalog.tracks.length >= 18);
  assert.ok(!catalog.tracks.some((t) => t.id === "ryu-adult-3d"), "ryu-adult-3d must stay retired");
  assert.ok(!existsSync(join(PREVIEWS_DIR, "ryu-adult-3d")), "ryu-adult-3d directory must stay deleted");

  for (const track of catalog.tracks) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(siteConfig.projects, track.project),
      `catalog track ${track.id} references unknown project "${track.project}" not in site.json`,
    );
  }
  const minimalLegacySite = SiteConfigSchema.parse({
    schema: 1,
    landingCovers: siteConfig.landingCovers,
    projects: {
      enhanced: { launcher: "bof3-enhanced" },
    },
  });
  assert.equal(minimalLegacySite.projects.enhanced?.launcher, "bof3-enhanced");

  assert.equal(catalog.tracks.find((t) => t.id === "openbof3-v130-craft-feel")?.project, "openbof3");
  assert.equal(catalog.tracks.find((t) => t.id === "modern-assets")?.project, "assets");
  assert.equal(catalog.tracks.find((t) => t.id === "dynamic-water-fx")?.project, "enhanced");

  const guide = readFileSync(join(REPO_ROOT, "docs/previews.md"), "utf8");
  const tracks: PreviewTrack[] = catalog.tracks.map((track) => {
    assert.ok(track.updatedAt && Number.isFinite(Date.parse(track.updatedAt)), `invalid updated_at for ${track.id}`);
    assert.match(
      track.discussion ?? "",
      /^https:\/\/github\.com\/raulcorreia7\/bof3-previews\/discussions\/\d+$/,
      `${track.id} must link its GitHub Discussion`,
    );
    assert.ok(guide.includes(`name="track-${track.id}"`), `docs/previews.md missing anchor for ${track.id}`);
    const parsed = parseTrackManifest(track, readJson(track.manifest));
    if (parsed.overviewImage) assert.ok(assetExists(parsed.overviewImage), `missing overview ${parsed.overviewImage}`);
    for (const entry of parsed.entries) {
      for (const pair of entry.pairs) {
        assert.ok(assetExists(pair.beforeSrc), `missing before ${pair.beforeSrc}`);
        assert.ok(assetExists(pair.afterSrc), `missing after ${pair.afterSrc}`);
      }
      for (const opt of [entry.clipSrc, entry.posterSrc, entry.gifSrc, entry.zoom?.src]) {
        if (opt) assert.ok(assetExists(opt), `missing asset ${opt}`);
      }
    }
    return parsed;
  });

  const counts = categoryCounts(tracks);
  const categorySum = Object.entries(counts)
    .filter(([k]) => k !== "All")
    .reduce((sum, [, n]) => sum + n, 0);
  assert.equal(counts.All, categorySum);
  assert.ok(filterTracks(tracks, "Water & Atmosphere").some((t) => t.id === "dynamic-water-fx"));

  const shimmerTrack = tracks.find((t) => t.id === "battle-shimmer-stitch");
  assert.ok(shimmerTrack, "missing battle-shimmer-stitch track");
  for (const id of ["sample9-selection-crop", "sample9-selection-still"]) {
    assert.equal(shimmerTrack.entries.find((e) => e.id === id)?.scene, "fight_47", `${id} must point to Sample 9 (fight_47)`);
  }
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
          vanilla: "mcneil-vanilla.webp",
          vanilla_label: "Vanilla PS1",
          vanilla_crop: "mcneil-vanilla-crop.webp",
          zoom: "mcneil-zoom.webp",
          metrics: { frame_ms: 1.4 },
        },
        {
          id: "water-reel",
          title: "Water reel",
          category: "Water & Atmosphere",
          clip: "../shorts/dynamic-water-fx.mp4",
          before_video: "../shorts/dynamic-water-before.mp4",
          after_video: "../shorts/dynamic-water-after.mp4",
          vanilla_video: "../shorts/dynamic-water-vanilla.mp4",
          vanilla_poster: "../shorts/dynamic-water-vanilla-poster.webp",
          vanilla_label: "Vanilla PS1",
          poster: "../shorts/dynamic-water-fx-poster.webp",
          gif: "../shorts/dynamic-water-fx.gif",
          hasAudio: true,
          audioNote: "Original engine playback audio",
        },
      ],
    },
  );
  assert.equal(track.entries[0]?.zoom?.kind, "image");
  assert.equal(track.entries[0]?.zoom?.src, "./lighting-shadows/mcneil-zoom.webp");
  assert.equal(track.entries[0]?.vanillaSrc, "./lighting-shadows/mcneil-vanilla.webp");
  assert.equal(track.entries[0]?.vanillaLabel, "Vanilla PS1");
  assert.equal(track.entries[0]?.vanillaCrop?.kind, "image");
  assert.equal(track.entries[0]?.vanillaCrop?.src, "./lighting-shadows/mcneil-vanilla-crop.webp");
  assert.equal(track.entries[1]?.clipSrc, "./shorts/dynamic-water-fx.mp4");
  assert.equal(track.entries[1]?.vanillaVideoSrc, "./shorts/dynamic-water-vanilla.mp4");
  assert.equal(track.entries[1]?.vanillaPosterSrc, "./shorts/dynamic-water-vanilla-poster.webp");
  assert.equal(track.entries[1]?.hasAudio, true);
});

test("shorts manifest contains ONLY true live engine-captured HD motion videos (>=1280x720, >=24fps, <=8.0MB), honest audio flags, and zero bloated GIFs", async () => {
  const MAX_MP4_BYTES = 8 * 1024 * 1024;
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  assert.ok(shorts.length >= 9, `expected >= 9 live-motion shorts, got ${shorts.length}`);

  const shortsDir = join(PREVIEWS_DIR, "shorts");
  const mp4FilesToProbe = new Set<string>();
  for (const name of readdirSync(shortsDir)) {
    assert.ok(!name.endsWith(".gif"), `bloated .gif file forbidden in shorts/: ${name}`);
    if (name.endsWith(".mp4")) mp4FilesToProbe.add(join(shortsDir, name));
  }
  for (const item of shorts) {
    mp4FilesToProbe.add(join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, "")));
    if (item.beforeVideoSrc) mp4FilesToProbe.add(join(PREVIEWS_DIR, item.beforeVideoSrc.replace(/^\.\//, "")));
    if (item.afterVideoSrc) mp4FilesToProbe.add(join(PREVIEWS_DIR, item.afterVideoSrc.replace(/^\.\//, "")));
  }

  const probeList = [...mp4FilesToProbe];
  const probeValues = await mapPool(probeList, Math.max(4, availableParallelism()), probeMp4);
  const probeMap = new Map(probeList.map((file, i) => [file, probeValues[i]!]));

  let pairedCount = 0;
  let realAudioCount = 0;
  for (const item of shorts) {
    assert.ok(assetExists(item.videoSrc), `missing short video ${item.videoSrc}`);
    assert.ok(assetExists(item.posterSrc), `missing short poster ${item.posterSrc}`);
    assert.equal(item.gifSrc, undefined, `${item.id} must use MP4 only`);
    const videoFile = join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, ""));
    const sizeBytes = statSync(videoFile).size;
    assert.ok(sizeBytes > 0 && sizeBytes <= MAX_MP4_BYTES, `${item.id} exceeds 8.0MB: ${sizeBytes}`);

    const mp4Files = [videoFile];
    if (item.beforeVideoSrc && item.afterVideoSrc) {
      pairedCount += 1;
      const beforeFile = join(PREVIEWS_DIR, item.beforeVideoSrc.replace(/^\.\//, ""));
      const afterFile = join(PREVIEWS_DIR, item.afterVideoSrc.replace(/^\.\//, ""));
      assert.ok(assetExists(item.beforeVideoSrc) && assetExists(item.afterVideoSrc), `missing paired mp4 for ${item.id}`);
      assert.ok(statSync(beforeFile).size <= MAX_MP4_BYTES, `${item.id} before mp4 exceeds 8.0MB`);
      assert.ok(statSync(afterFile).size <= MAX_MP4_BYTES, `${item.id} after mp4 exceeds 8.0MB`);
      mp4Files.push(beforeFile, afterFile);
      const diff = Math.abs(probeMap.get(beforeFile)!.duration - probeMap.get(afterFile)!.duration);
      assert.ok(diff <= 0.15, `${item.id} before/after duration mismatch: ${diff.toFixed(3)}s`);
    }

    if (item.hasAudio) {
      realAudioCount += 1;
      assert.doesNotMatch(item.audioNote ?? "", /procedural/i, `${item.id} must not claim procedural audio`);
      for (const f of new Set(mp4Files)) assert.ok(probeMap.get(f)!.audioStreams >= 1, `${item.id} (${f}) missing audio stream`);
    } else {
      assert.equal(item.audioNote, undefined, `${item.id} silent short must omit audioNote`);
      for (const f of new Set(mp4Files)) assert.equal(probeMap.get(f)!.audioStreams, 0, `${item.id} (${f}) unexpected audio stream`);
    }
  }
  assert.ok(pairedCount >= 4 && realAudioCount >= 20);

  for (const full of probeList) {
    const info = probeMap.get(full)!;
    assert.ok(info.width >= 1280, `MP4 ${full} width ${info.width} < 1280px`);
    assert.ok(info.fps >= 23.9, `MP4 ${full} fps ${info.fps.toFixed(1)} < 24fps`);
    assert.ok(readFileSync(full).subarray(0, 65536).includes(Buffer.from("moov")), `MP4 ${full} missing +faststart moov atom`);
  }
});

test("matrix and spell manifests parse with verified assets, loops, and --sim-setup repro", () => {
  const siteConfig = SiteConfigSchema.parse(readJson("site.json"));
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  assert.equal(datasets.find((d) => d.id === "wave4")?.project, "assets");
  assert.equal(datasets.find((d) => d.id === "aspect-ratios")?.compareKind, "aspect-ratio");
  for (const ds of datasets) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(siteConfig.projects, ds.project),
      `matrix dataset ${ds.id} references unknown project "${ds.project}"`,
    );
    assert.ok(ds.scenes.length >= 1, `dataset ${ds.id} has no scenes`);
    for (const scene of ds.scenes) {
      for (const permMap of Object.values(scene.scales)) {
        for (const src of Object.values(permMap)) assert.ok(assetExists(src), `missing matrix asset ${src}`);
      }
    }
  }

  const manifest = parseSpellsManifest(readJson("spells/manifest.json"));
  assert.ok(manifest.spells.length > 0, "spells/manifest.json must contain spells");
  assert.equal(
    manifest.spells.length,
    manifest.coverageSummary.captured,
    "spells.length must match coverage_summary.captured",
  );
  assert.ok(manifest.projects.length >= 1, "spells manifest must derive active projects");
  assert.ok(manifest.coverageSummary.cataloguedActionIds >= 215);
  assert.equal(filterSpells(manifest.spells, { status: "Anomaly / Needs Review" }).length, 0);
  assert.equal(filterSpells(manifest.spells, { family: "Dragon Breath" }).length, 13);
  assert.ok(filterSpells(manifest.spells, { element: "Fire" }).some((s) => s.id === "093-inferno"));

  for (const sp of manifest.spells) {
    assert.ok(assetExists(sp.beforeSrc), `missing spell before ${sp.beforeSrc}`);
    assert.ok(assetExists(sp.afterSrc), `missing spell after ${sp.afterSrc}`);
    if (sp.status === "Fixed") {
      assert.ok(
        sp.gifSrc || (sp.beforeVideoSrc && sp.afterVideoSrc),
        `${sp.id} must include animated loop or paired before/after MP4`,
      );
    }
    if (sp.gifSrc) {
      assert.ok(assetExists(sp.gifSrc), `missing spell loop ${sp.gifSrc}`);
      const loopBytes = statSync(join(PREVIEWS_DIR, sp.gifSrc.replace(/^\.\//, ""))).size;
      assert.ok(loopBytes > 0 && loopBytes <= 1024 * 1024, `${sp.id} loop exceeds 1MB`);
    }
    if (sp.mp4Src) assert.ok(assetExists(sp.mp4Src), `missing spell mp4 ${sp.mp4Src}`);
    if (sp.beforeVideoSrc) assert.ok(assetExists(sp.beforeVideoSrc), `missing spell before_video ${sp.beforeVideoSrc}`);
    if (sp.afterVideoSrc) assert.ok(assetExists(sp.afterVideoSrc), `missing spell after_video ${sp.afterVideoSrc}`);
    assert.ok(sp.finding.length > 20, `${sp.id} missing audit finding`);

    const repro = buildSpellRepro(sp);
    assert.doesNotMatch(repro.cli, /--ability-id/, `${sp.id} must not emit --ability-id`);
    assert.match(repro.cli, /--sim-setup effect\.toml/, `${sp.id} must emit --sim-setup effect.toml`);
  }
  assert.match(buildSpellRepro(manifest.spells.find((s) => s.id === "098-lightning")!).toml, /^preview_ability = 98$/m);
  const bmagicSpell = manifest.spells.find((s) => s.id === "bmagic-111-prism") ?? {
    id: "bmagic-111-prism",
    abilityId: null,
    name: "Prism",
    element: "Holy",
    family: "Overlay",
    status: "Verified" as const,
    beforeSrc: "",
    afterSrc: "",
    hasAudio: false,
    beforeLabel: "Before",
    afterLabel: "After",
    checklist: { shadowsPreserved: true, groundedAnchor: true, noStrayPixels: true, vanillaParity: true },
    finding: "",
  };
  assert.match(buildSpellRepro(bmagicSpell).toml, /^preview_bmagic = 111$/m);
  assert.match(buildSpellRepro(manifest.spells.find((s) => s.id === "aura-poison")!).toml, /^preview_aura = 5$/m);

  const openBof3SpellRepro = buildSpellRepro(manifest.spells.find((s) => s.id === "098-lightning")!, "openbof3");
  assert.equal(openBof3SpellRepro.launcher, "bof3-client");
  assert.match(openBof3SpellRepro.cli, /^bof3-client .*--preset balanced.*--sim-setup effect\.toml/);

  // Verify SpellItemSchema accepts paired before_video/after_video + hasAudio/audioNote + multi-project routing
  const syntheticSpell = parseSpellsManifest({
    schema: 1,
    title: "Paired Spell Test",
    projects: ["enhanced", "openbof3"],
    coverage_summary: {
      captured: 1,
      catalogued_action_ids: 1,
      dragon_breaths: 0,
      four_tier_sets: 0,
      pending_audit_note: "",
    },
    spells: [
      {
        id: "105-kyrie",
        project: "openbof3",
        ability_id: 105,
        name: "Kyrie",
        element: "Holy",
        family: "Holy",
        status: "Fixed",
        before: "spells/207-kyrie-before.webp",
        after: "spells/207-kyrie-after.webp",
        vanilla: "spells/207-kyrie-vanilla.webp",
        vanilla_crop: "spells/207-kyrie-vanilla-crop.webp",
        vanilla_poster: "spells/207-kyrie-vanilla-poster.webp",
        vanilla_label: "Vanilla PS1",
        before_video: "shorts/kyrie-before.mp4",
        after_video: "shorts/kyrie-after.mp4",
        vanilla_video: "shorts/kyrie-vanilla.mp4",
        hasAudio: true,
        audioNote: "Original engine playback audio",
        checklist: { shadows_preserved: true, grounded_anchor: true, no_stray_pixels: true, vanilla_parity: true },
        finding: "Full-arc paired before/after capture.",
      },
    ],
  });
  assert.deepEqual(syntheticSpell.projects, ["enhanced", "openbof3"]);
  assert.equal(syntheticSpell.spells[0]?.project, "openbof3");
  assert.equal(syntheticSpell.spells[0]?.vanillaSrc, "./spells/207-kyrie-vanilla.webp");
  assert.equal(syntheticSpell.spells[0]?.vanillaCrop?.src, "./spells/207-kyrie-vanilla-crop.webp");
  assert.equal(syntheticSpell.spells[0]?.vanillaPosterSrc, "./spells/207-kyrie-vanilla-poster.webp");
  assert.equal(syntheticSpell.spells[0]?.vanillaVideoSrc, "./shorts/kyrie-vanilla.mp4");
  assert.equal(syntheticSpell.spells[0]?.vanillaLabel, "Vanilla PS1");
  assert.equal(syntheticSpell.spells[0]?.beforeVideoSrc, "./shorts/kyrie-before.mp4");
  assert.equal(syntheticSpell.spells[0]?.afterVideoSrc, "./shorts/kyrie-after.mp4");
  assert.equal(syntheticSpell.spells[0]?.hasAudio, true);
  assert.equal(syntheticSpell.spells[0]?.audioNote, "Original engine playback audio");
});

test("data-driven repro and share helpers route launchers by project with zero private leaks", () => {
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const wave4 = datasets.find((d) => d.id === "wave4")!;
  const wave4Repro = buildMatrixRepro(wave4, wave4.scenes[0]!, "modern", "2x");
  assert.match(wave4Repro.cli, /^bof3-enhanced .*--preset modern-hd.*--mods-dir \.\/mods/);
  assert.match(wave4Repro.toml, /\[video\]\nscene_preset = "diorama"/);

  const shadows = datasets.find((d) => d.id === "shadows")!;
  const shadowRepro = buildMatrixRepro(shadows, shadows.scenes[0]!, "125", "1x");
  assert.match(shadowRepro.toml, /shadow_strength = 125/);
  assert.match(shadowRepro.toml, /hide_painted_shadows = true/);

  const catalog = parseCatalog(readJson("catalog.json"));
  const loadTrack = (id: string) => {
    const entry = catalog.tracks.find((t) => t.id === id)!;
    return parseTrackManifest(entry, readJson(entry.manifest));
  };

  const cineRepro = buildTrackRepro(loadTrack("cinematic-atmosphere"));
  assert.equal(cineRepro.launcher, "bof3-enhanced");
  assert.match(cineRepro.toml, /color_grade = "filmic_neutral"/);

  const assetsRepro = buildTrackRepro(loadTrack("modern-assets"));
  assert.match(assetsRepro.cli, /^bof3-enhanced .*--mods-dir \.\/mods/);

  const stage2Track = loadTrack("openbof3-stage2-modern-4plane");
  const stage2Repro = buildTrackRepro(stage2Track);
  assert.equal(stage2Repro.launcher, "bof3-client");
  assert.match(stage2Repro.cli, /^bof3-client .*--preset balanced.*--widescreen 16:9/);
  assert.doesNotMatch(stage2Repro.cli, /bof3-enhanced|openbof3|bof3-studio/i);

  const studioRepro = buildTrackRepro({ ...stage2Track, id: "studio-demo", project: "studio" });
  assert.equal(studioRepro.launcher, "studio");
  assert.match(studioRepro.cli, /\/studio\//);
  assert.doesNotMatch(studioRepro.cli, /bof3-enhanced|bof3-studio/i);

  const declarativeRepro = buildTrackRepro({
    ...stage2Track,
    repro: { launcher: "bof3-client", preset: "diorama", args: ["--capture-audio"], area: 75, encounter: 36, origin: [34, 26.5], cameraOffsetY: 12 },
  });
  assert.match(declarativeRepro.cli, /--preset diorama.*--capture-audio/);
  assert.match(declarativeRepro.toml, /# area_id=75[\s\S]*# encounter_id=36[\s\S]*# origin=\(34, 26\.5\)[\s\S]*# camera_offset_y=12/);

  const popoverSrc = readFileSync(join(REPO_ROOT, "src/lib/components/studio/RunInGamePopover.svelte"), "utf8");
  assert.doesNotMatch(popoverSrc, />bof3-enhanced<\/Badge>/, "RunInGamePopover must not hardcode bof3-enhanced badge");

  assert.equal(
    buildRawAssetUrl("./modern-assets/area-136-modern.webp"),
    "https://raw.githubusercontent.com/raulcorreia7/bof3-previews/main/public/previews/modern-assets/area-136-modern.webp",
  );
  assert.equal(
    buildDirectPagesUrl("./shorts/dynamic-water-fx.mp4"),
    "https://raulcorreia7.github.io/bof3-previews/shorts/dynamic-water-fx.mp4",
  );
  assert.equal(
    buildCanonicalMediaUrl("./shorts/v0150-ocean-after.mp4"),
    "https://raulcorreia7.github.io/bof3-previews/shorts/v0150-ocean-after.mp4",
  );
  const discord = buildDiscordSnippet({
    title: "Dynamic Water FX",
    pr: "#307",
    mp4Path: "./shorts/dynamic-water-fx.mp4",
    urlState: { view: "compare", short: "dynamic-water-fx" },
  });
  assert.match(discord, /\*\*#307 \| Dynamic Water FX\*\*/);
  assert.doesNotMatch(discord, /[\u2014\u2013]/);

  const bugRepro = buildBugReproSnippet({
    title: "Black Ship boost counter",
    pr: "modpacks#58",
    domain: "Modern Assets",
    trackId: "modern-assets",
    pairLabel: "Vanilla vs Modern",
    cli: "bof3-enhanced --preset modern-hd",
    urlState: { project: "assets", view: "compare", track: "modern-assets" },
  });
  assert.match(bugRepro, /PR: modpacks#58[\s\S]*CLI: bof3-enhanced --preset modern-hd/);
  assert.doesNotMatch(bugRepro, /[\u2014\u2013]/);
});

test("zero orphaned media, zero retired artifacts, strict privacy boundary, and clean prose/architecture gates", () => {
  assert.ok(!existsSync(join(PREVIEWS_DIR, "layout-lab")), "retired layout-lab must stay deleted");
  assert.ok(!existsSync(join(PREVIEWS_DIR, "og-card.png")), "legacy og-card.png must stay deleted");
  assert.doesNotMatch(readFileSync(join(PREVIEWS_DIR, "catalog.json"), "utf8"), /layout[- ]lab/i);

  const referenced = new Set<string>(["catalog.json", "matrix.json", "site.json", "shorts/manifest.json", "spells/manifest.json"]);
  const addRef = (p?: string) => {
    if (p) referenced.add(p.replace(/^\.\//, "").replace(/^\/+/, ""));
  };
  const catalog = parseCatalog(readJson("catalog.json"));
  for (const track of catalog.tracks) {
    addRef(track.manifest);
    const parsed = parseTrackManifest(track, readJson(track.manifest));
    assert.doesNotMatch(parsed.title, /\s{2,}\/\s{2,}/, `dirty title in ${track.id}`);
    addRef(parsed.overviewImage);
    for (const entry of parsed.entries) {
      assert.doesNotMatch(entry.title, /\s{2,}\/\s{2,}/, `dirty entry title in ${track.id}/${entry.id}`);
      for (const pair of entry.pairs) {
        addRef(pair.beforeSrc);
        addRef(pair.afterSrc);
      }
      for (const opt of [
        entry.clipSrc,
        entry.posterSrc,
        entry.gifSrc,
        entry.beforeVideoSrc,
        entry.afterVideoSrc,
        entry.vanillaSrc,
        entry.vanillaVideoSrc,
        entry.vanillaPosterSrc,
      ]) {
        addRef(opt);
      }
      if (entry.zoom?.kind === "image") addRef(entry.zoom.src);
      if (entry.vanillaCrop?.kind === "image") addRef(entry.vanillaCrop.src);
    }
  }
  for (const sh of parseShortsManifest(readJson("shorts/manifest.json"))) {
    for (const opt of [
      sh.videoSrc,
      sh.posterSrc,
      sh.beforeVideoSrc,
      sh.afterVideoSrc,
      sh.vanillaVideoSrc,
      sh.vanillaPosterSrc,
    ]) {
      addRef(opt);
    }
  }
  for (const ds of parseMatrixManifest(readJson("matrix.json"))) {
    for (const sc of ds.scenes) {
      for (const scaleMap of Object.values(sc.scales)) {
        for (const src of Object.values(scaleMap)) addRef(src);
      }
    }
  }
  for (const sp of parseSpellsManifest(readJson("spells/manifest.json")).spells) {
    for (const opt of [
      sp.beforeSrc,
      sp.afterSrc,
      sp.vanillaSrc,
      sp.vanillaPosterSrc,
      sp.gifSrc,
      sp.mp4Src,
      sp.beforeVideoSrc,
      sp.afterVideoSrc,
      sp.vanillaVideoSrc,
    ]) {
      addRef(opt);
    }
    if (sp.vanillaCrop?.kind === "image") addRef(sp.vanillaCrop.src);
  }

  const ALLOWED_PUBLIC_EXTS = new Set([".webp", ".mp4", ".json"]);
  const forbiddenRawFiles: string[] = [];
  const orphans: string[] = [];
  for (const full of walkFiles(PREVIEWS_DIR)) {
    const rel = relative(PREVIEWS_DIR, full).replace(/\\/g, "/");
    const ext = rel.slice(rel.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_PUBLIC_EXTS.has(ext)) forbiddenRawFiles.push(rel);
    if (!referenced.has(rel)) orphans.push(rel);
  }
  assert.equal(
    forbiddenRawFiles.length,
    0,
    `uncompressed/raw/legacy media files forbidden in public/previews/ (use npm run pack-media): ${forbiddenRawFiles.join(", ")}`,
  );
  assert.equal(orphans.length, 0, `orphaned media files: ${orphans.slice(0, 10).join(", ")}`);

  // Optimal asset compression gate on scripts/pack-media.ts and vite.config.ts
  assert.equal(PACK_MEDIA_MAX_MP4_BYTES, 8 * 1024 * 1024);
  const mp4Args = buildMp4EncodeArgs({
    input: "in.mp4",
    output: "out.mp4",
    vf: "format=yuv420p",
    fps: 30,
    crf: "19",
    audioCodec: "aac",
  });
  assert.ok(mp4Args.includes("-preset") && mp4Args[mp4Args.indexOf("-preset") + 1] === "slow", "pack-media MP4 must use -preset slow");
  assert.ok(mp4Args.includes("-movflags") && mp4Args[mp4Args.indexOf("-movflags") + 1] === "+faststart", "pack-media MP4 must use +faststart");

  const posterArgs = buildPosterEncodeArgs("in.mp4", "poster.webp");
  assert.ok(
    posterArgs.includes("-compression_level") && posterArgs[posterArgs.indexOf("-compression_level") + 1] === "6",
    "pack-media poster WebP must use -compression_level 6 (-m 6)",
  );

  const cwebpStill = buildLosslessStillArgs("in.png", "out.webp", true);
  assert.equal(cwebpStill.cmd, "cwebp");
  assert.ok(cwebpStill.args.includes("-lossless") && cwebpStill.args.includes("-z") && cwebpStill.args[cwebpStill.args.indexOf("-z") + 1] === "9");

  const ffmpegStill = buildLosslessStillArgs("in.png", "out.webp", false);
  assert.equal(ffmpegStill.cmd, "ffmpeg");
  assert.ok(
    ffmpegStill.args.includes("-lossless") &&
      ffmpegStill.args[ffmpegStill.args.indexOf("-lossless") + 1] === "1" &&
      ffmpegStill.args.includes("-compression_level") &&
      ffmpegStill.args[ffmpegStill.args.indexOf("-compression_level") + 1] === "6",
  );

  const viteSrc = readFileSync(join(REPO_ROOT, "vite.config.ts"), "utf8");
  assert.match(viteSrc, /"-compression_level",\s*"6"/, "vite.config.ts OG cover encoder must use -compression_level 6");

  for (const dir of ["src", "scripts", "test"]) {
    for (const full of walkFiles(join(REPO_ROOT, dir))) {
      assert.doesNotMatch(full, /\.(js|mjs|cjs)$/, `handwritten JS file forbidden: ${full}`);
    }
  }
  for (const name of readdirSync(REPO_ROOT)) {
    if (!statSync(join(REPO_ROOT, name)).isDirectory()) {
      assert.doesNotMatch(name, /\.(js|mjs|cjs)$/, `handwritten root JS file forbidden: ${name}`);
    }
  }

  assert.ok(existsSync(join(REPO_ROOT, "components.json")), "missing shadcn-svelte components.json");
  const pkgRaw = readFileSync(join(REPO_ROOT, "package.json"), "utf8");
  for (const banned of ["solid-js", "vite-plugin-solid", "img-comparison-slider", '"react"']) {
    assert.ok(!pkgRaw.includes(banned), `legacy dependency ${banned} forbidden`);
  }

  const css = readFileSync(join(REPO_ROOT, "src/index.css"), "utf8");
  assert.match(css, /\.bof3-wipe-stage[^}]*touch-action:\s*none/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /touch-action:\s*pan-y/);

  const privatePrefixes = [
    ["bof3", "studio"].join("-"),
    ["remaster", "assets"].join("-"),
    ["bof3", "new"].join("-"),
    ["bof3", "private"].join("-"),
  ];
  const privateRepoUrl = ["github\\.com/raulcorreia7", "bof3/"].join("/");
  const privateTokenRe = new RegExp(`${privateRepoUrl}|${privatePrefixes.join("|")}`, "i");
  for (const full of [
    ...walkFiles(join(REPO_ROOT, "src")),
    join(REPO_ROOT, "index.html"),
    join(REPO_ROOT, "vite.config.ts"),
    join(PREVIEWS_DIR, "site.json"),
  ]) {
    assert.doesNotMatch(readFileSync(full, "utf8"), privateTokenRe, `private repo reference leaked in ${full}`);
  }
  for (const doc of ["index.html", "README.md", "AGENTS.md"]) {
    const content = readFileSync(join(REPO_ROOT, doc), "utf8");
    assert.doesNotMatch(content, /[\u2014\u2013]/, `${doc} must not contain em/en dashes`);
    if (doc !== "AGENTS.md") assert.doesNotMatch(content, /Layout Lab|GIF Shorts|ryu-adult-3d/i);
  }
  const studioDir = join(REPO_ROOT, "src/lib/components/studio");
  for (const name of readdirSync(studioDir)) {
    if (!name.endsWith(".svelte") && !name.endsWith(".ts")) continue;
    const content = readFileSync(join(studioDir, name), "utf8");
    assert.doesNotMatch(content, /procedural ambient audio|Original ambient audio/i);
    assert.doesNotMatch(content, /[\u2014\u2013]/, `${name} must not contain em/en dashes`);
  }
});

test("Workbench Explorer grouping, project isolation, chronological multi-repo sorting, Command Palette, and stage-scene payloads", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  const datasets = parseMatrixManifest(readJson("matrix.json"));
  const spells = parseSpellsManifest(readJson("spells/manifest.json"));
  const allTracks: PreviewTrack[] = catalog.tracks.map((track) => parseTrackManifest(track, readJson(track.manifest)));

  const enhancedTracks = allTracks.filter((t) => t.project === "enhanced" && !t.archived);
  const enhancedShorts = shorts.filter((s) => s.project === "enhanced");
  assert.ok(!enhancedTracks.some((t) => t.id === "openbof3-v130-craft-feel" || t.id === "modern-assets"));

  const counts = countTracksByMedia(enhancedTracks, enhancedShorts);
  assert.equal(counts.all, enhancedTracks.length);
  assert.equal(filterTracksByMedia(enhancedTracks, enhancedShorts, "motion").length, counts.motion);
  assert.equal(filterTracksByMedia(enhancedTracks, enhancedShorts, "stills").length, counts.stills);

  assert.ok(groupTracksForExplorer(enhancedTracks, enhancedShorts, "domain").some((g) => g.label === "Lighting & Shadows"));
  assert.ok(groupTracksForExplorer(enhancedTracks, enhancedShorts, "pr").some((g) => g.prNum === "323" && g.prUrl?.endsWith("/pull/323")));
  assert.ok(
    groupTracksForExplorer(
      allTracks.filter((t) => t.project === "openbof3"),
      shorts.filter((s) => s.project === "openbof3"),
      "pr",
    ).some((g) => g.id === "pr:milestones"),
  );
  assert.equal(groupTracksForExplorer(enhancedTracks, enhancedShorts, "assets").length, enhancedTracks.length);
  assert.equal(deriveTrackRelease(allTracks.find((t) => t.id === "openbof3-v130-craft-feel")!, shorts), "v1.3.0");
  assert.equal(cleanDisplayTitle("Farm   /   Late sun through the grass"), "Farm / Late sun through the grass");

  // PR link routing & private prefix rejection
  assert.equal(matchesPrFilter("#289 / #323", "323"), true);
  assert.equal(parsePrLink("bof3#571"), null);
  assert.equal(parsePrLink("openbof3#571"), null);
  assert.equal(parsePrLink(`${["bof3", "studio"].join("-")}#12`), null);
  assert.equal(parsePrLink("enhanced#307")?.url, "https://github.com/raulcorreia7/bof3-enhanced/pull/307");
  assert.equal(parsePrLink("modpacks#58")?.url, "https://github.com/raulcorreia7/bof3-modpacks/pull/58");
  assert.equal(parsePrLink("decomp#4126")?.url, "https://github.com/raulcorreia7/bof3-decomp/pull/4126");
  const dualRefs = parsePrRefs("#310 / decomp#4126", "enhanced");
  assert.deepEqual(dualRefs.map((r) => r.repo), ["bof3-enhanced", "bof3-decomp"]);

  // Deterministic multi-repo chronological timestamp sorting (never raw PR numbers)
  const mkTrack = (id: string, pr: string, updatedAt: string, project: PreviewTrack["project"] = "enhanced"): PreviewTrack => ({
    id,
    project,
    title: id,
    category: "Bug Fixes",
    pr,
    updatedAt,
    entries: [],
  });
  const synthetic = [
    mkTrack("decomp-4128", "decomp#4128", "2026-12-29T16:23:11Z"),
    mkTrack("enhanced-316", "enhanced#316", "2026-12-29T17:12:37Z"),
    mkTrack("openbof3-240", "openbof3#240", "2026-12-29T18:30:00Z", "openbof3"),
  ];
  assert.deepEqual(sortTracksChronologically(synthetic).map((t) => t.id), ["openbof3-240", "enhanced-316", "decomp-4128"]);
  assert.deepEqual(groupTracksForExplorer(synthetic, [], "pr").map((g) => g.pr), ["openbof3#240", "enhanced#316", "decomp#4128"]);

  const timeline = groupTracksForExplorer([
    ...synthetic, mkTrack("undated", "enhanced#900", ""),
    mkTrack("same-time", "enhanced#317", "2026-12-29T18:12:37+01:00"),
  ], [], "timeline");
  assert.deepEqual(timeline.flatMap(g => g.tracks.map(r => r.track.id)),
    ["openbof3-240", "same-time", "enhanced-316", "decomp-4128", "undated"]);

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

  // repro -> bof3:stage-scene payloads (Track, Matrix, Spells)
  const cineTrack = enhancedTracks.find((t) => t.id === "cinematic-atmosphere")!;
  const farmAsset = getTrackAssets(cineTrack, enhancedShorts).find((a) => a.title === "Farm / Late sun through the grass")!;
  const trackStage = buildStageSceneFromTrack(cineTrack, farmAsset);
  assert.equal(trackStage.area, "area_013");
  assert.equal(trackStage.vblank, 4250);
  const aspects = datasets.find((d) => d.id === "aspects")!;
  assert.equal(buildStageSceneFromMatrix(aspects, aspects.scenes[0]!, "21x9", "1x").aspect, "21:9");
  assert.equal(buildStageSceneFromSpell(spells.spells.find((s) => s.id === "098-lightning")!).abilityId, 98);
  assert.equal(buildStageSceneFromSpell(spells.spells.find((s) => s.id === "aura-poison")!).auraIndex, 5);
});
