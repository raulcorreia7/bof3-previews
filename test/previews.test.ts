import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  categoryCounts,
  filterTracks,
  parseCatalog,
  parseMatrixManifest,
  parseShortsManifest,
  parseTrackManifest,
  type PreviewTrack,
  viewerTrack,
} from "../src/previews/model.ts";
import { buildMatrixRepro, buildTrackRepro } from "../src/previews/repro.ts";

const PREVIEWS_DIR = fileURLToPath(new URL("../public/previews", import.meta.url));

function readJson(relPath: string): unknown {
  return JSON.parse(readFileSync(join(PREVIEWS_DIR, relPath), "utf8"));
}

function assetExists(resolvedPath: string): boolean {
  const clean = resolvedPath.replace(/^\.\//, "");
  return existsSync(join(PREVIEWS_DIR, clean));
}

test("seeded catalog and all track manifests parse with valid assets", () => {
  const catalog = parseCatalog(readJson("catalog.json"));
  assert.equal(catalog.schema, 1);
  assert.ok(catalog.tracks.length >= 3);

  const tracks: PreviewTrack[] = catalog.tracks.map((track) => {
    if (track.kind === "viewer") {
      assert.ok(track.viewer && assetExists(track.viewer), `missing viewer ${track.viewer}`);
      for (const board of track.renders) {
        assert.ok(assetExists(board.src), `missing render ${board.src}`);
      }
      return viewerTrack(track);
    }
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
      if (entry.zoom?.src) {
        assert.ok(assetExists(entry.zoom.src), `missing zoom ${entry.zoom.src}`);
      }
    }
    return parsed;
  });

  const counts = categoryCounts(tracks);
  assert.ok(counts["3D Models"] >= 1);
  assert.ok(counts["Asset Packs"] >= 12);
  assert.ok(counts.Bugfixes >= 8);
  assert.ok(counts.Clips >= 1);
  assert.equal(
    counts.All,
    counts["Lighting & Shadows"]
      + counts.Bugfixes
      + counts["Asset Packs"]
      + counts["3D Models"]
      + counts["UI & Fonts"]
      + counts.Clips,
  );

  const filtered = filterTracks(tracks, "Bugfixes");
  assert.ok(filtered.length >= 3);
  const bugfixIds = new Set(filtered.map((track) => track.id));
  assert.ok(bugfixIds.has("gaist-fix"));
  assert.ok(bugfixIds.has("elevator-fix"));
  assert.ok(bugfixIds.has("gaist-widescreen"));
  assert.ok(
    filtered.every((track) => track.entries.every((entry) => entry.category === "Bugfixes")),
  );
});

test("frozen schema 1 manifest supports string zoom and clips", () => {
  const track = parseTrackManifest(
    {
      id: "lighting-shadows",
      title: "Lighting & Shadows",
      category: "Lighting & Shadows",
      kind: "manifest",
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
      ],
    },
  );

  assert.equal(track.id, "lighting-shadows");
  assert.equal(track.entries.length, 1);
  const entry = track.entries[0]!;
  assert.equal(entry.kind, "compare");
  assert.equal(entry.zoom?.kind, "image");
  assert.equal(entry.zoom?.src, "./lighting-shadows/mcneil-zoom.webp");
  assert.equal(entry.pairs[0]?.beforeSrc, "./lighting-shadows/mcneil-before.webp");
  assert.equal(entry.pairs[0]?.afterSrc, "./lighting-shadows/mcneil-after.webp");
});

test("shorts manifest parses with compact (<1.5MB) MP4s and valid posters", () => {
  const shorts = parseShortsManifest(readJson("shorts/manifest.json"));
  assert.ok(shorts.length >= 8);
  for (const item of shorts) {
    assert.ok(assetExists(item.videoSrc), `missing short video ${item.videoSrc}`);
    assert.ok(assetExists(item.posterSrc), `missing short poster ${item.posterSrc}`);
    const videoFile = join(PREVIEWS_DIR, item.videoSrc.replace(/^\.\//, ""));
    const sizeBytes = statSync(videoFile).size;
    assert.ok(sizeBytes > 0 && sizeBytes < 1.5 * 1024 * 1024, `${item.id} exceeds 1.5MB: ${sizeBytes}`);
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

  const paintedRepro = buildMatrixRepro(shadows, shadows.scenes[0]!, "painted", "1x");
  assert.match(paintedRepro.toml, /hide_painted_shadows = false/);

  const aspects = datasets.find((d) => d.id === "aspects")!;
  const aspectRepro = buildMatrixRepro(aspects, aspects.scenes[0]!, "21x9", "1x");
  assert.match(aspectRepro.cli, /--widescreen 21:9/);
  assert.match(aspectRepro.cli, /--fps 120/);

  const catalog = parseCatalog(readJson("catalog.json"));
  const cineCat = catalog.tracks.find((t) => t.id === "cinematic-atmosphere")!;
  const cineTrack = parseTrackManifest(cineCat, readJson(cineCat.manifest!));
  const cineRepro = buildTrackRepro(cineTrack);
  assert.match(cineRepro.cli, /--preset modern-hd/);
  assert.match(cineRepro.cli, /--internal-res 2/);
  assert.match(cineRepro.toml, /\[video\]/);
  assert.match(cineRepro.toml, /shadow_strength = 135/);
  assert.match(cineRepro.toml, /color_grade = "filmic_neutral"/);
});

test("interactive Layout Lab exists with all 20 permutations and valid sibling assets", () => {
  const labPath = join(PREVIEWS_DIR, "layout-lab/index.html");
  assert.ok(existsSync(labPath), "missing public/previews/layout-lab/index.html");
  const html = readFileSync(labPath, "utf8");
  for (let id = 1; id <= 20; id += 1) {
    assert.match(html, new RegExp(`id:\\s*${id},`), `missing layout permutation #${id}`);
  }
  const refs = [...html.matchAll(/"\.\.\/([^"]+\.webp)"/g)].map((m) => m[1]!);
  assert.ok(refs.length >= 5, "expected sibling webp scene references");
  for (const rel of refs) {
    assert.ok(existsSync(join(PREVIEWS_DIR, rel)), `missing layout-lab asset ${rel}`);
  }
});
