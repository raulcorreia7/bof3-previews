import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  parseCatalog,
  parseTrackManifest,
  type PreviewTrack,
  viewerTrack,
} from "../src/previews/model.ts";
import {
  buildShareUrl,
  DEFAULT_URL_STATE,
  formatItemRef,
  formatTimestamp,
  parseItemRef,
  parseUrlState,
  resolveAbsoluteAssetUrl,
  searchTracks,
  serializeUrlState,
} from "../src/previews/urlState.ts";

const PREVIEWS_DIR = fileURLToPath(new URL("../public/previews", import.meta.url));

function loadAllTracks(): PreviewTrack[] {
  const catalog = parseCatalog(
    JSON.parse(readFileSync(join(PREVIEWS_DIR, "catalog.json"), "utf8")),
  );
  return catalog.tracks.map((track) => {
    if (track.kind === "viewer") return viewerTrack(track);
    const raw = JSON.parse(readFileSync(join(PREVIEWS_DIR, track.manifest!), "utf8"));
    return parseTrackManifest(track, raw);
  });
}

test("parseUrlState and serializeUrlState round-trip compare view parameters", () => {
  const query =
    "?cat=Lighting+%26+Shadows&q=wyndia&track=mount-lighting&focus=1&item=mount-lighting%2Farea-039-90-67-mount-lighting&mode=side&pair=showcase&split=72&t=14.5&pixel=1";
  const parsed = parseUrlState(query);
  assert.equal(parsed.project, "enhanced");
  assert.equal(parsed.view, "compare");
  assert.equal(parsed.cat, "Lighting & Shadows");
  assert.equal(parsed.q, "wyndia");
  assert.equal(parsed.track, "mount-lighting");
  assert.equal(parsed.focus, true);
  assert.equal(parsed.item, "mount-lighting/area-039-90-67-mount-lighting");
  assert.equal(parsed.mode, "side");
  assert.equal(parsed.pair, "showcase");
  assert.equal(parsed.split, 72);
  assert.equal(parsed.t, 14.5);
  assert.equal(parsed.pixel, true);

  const serialized = serializeUrlState(parsed);
  assert.deepEqual(parseUrlState(serialized), parsed);
});

test("parseUrlState auto-routes legacy ?track=, ?short=, ?ds=, and project links cleanly", () => {
  const legacyTrack = parseUrlState("?view=tracks&track=mount-lighting&item=mount-lighting%2Farea-039-90-67-mount-lighting");
  assert.equal(legacyTrack.view, "compare");
  assert.equal(legacyTrack.project, "enhanced");
  assert.equal(legacyTrack.track, "mount-lighting");

  const openBof3 = parseUrlState("?track=openbof3-v130-craft-feel");
  assert.equal(openBof3.project, "openbof3");
  assert.equal(openBof3.view, "compare");

  const wave4Matrix = parseUrlState("?ds=wave4&scene=area-136&a=vanilla&b=modern");
  assert.equal(wave4Matrix.project, "assets");
  assert.equal(wave4Matrix.view, "matrix");

  const legacyHash = parseUrlState("", "#cinematic-atmosphere");
  assert.equal(legacyHash.view, "compare");
  assert.equal(legacyHash.track, "cinematic-atmosphere");

  const implicitMatrix = parseUrlState("?ds=shadows&scene=area-136&a=0&b=135");
  assert.equal(implicitMatrix.view, "matrix");
  assert.equal(implicitMatrix.project, "enhanced");
  assert.equal(implicitMatrix.ds, "shadows");

  const defaultRoot = parseUrlState("");
  assert.equal(defaultRoot.view, "compare");
  assert.equal(defaultRoot.project, "enhanced");
});

test("legacy shorts and matrix views round-trip cleanly", () => {
  const shortsState = parseUrlState("?view=shorts&short=black-ship-lighting&t=2.4");
  assert.equal(shortsState.view, "compare");
  assert.equal(shortsState.short, "black-ship-lighting");
  assert.equal(shortsState.t, 2.4);
  assert.deepEqual(parseUrlState(serializeUrlState(shortsState)), shortsState);

  const matrixSlider = parseUrlState(
    "?project=assets&view=matrix&ds=wave4&scene=area-136&a=vanilla&b=modern&scale=2x&split=64&pixel=1",
  );
  assert.equal(matrixSlider.project, "assets");
  assert.equal(matrixSlider.view, "matrix");
  assert.equal(matrixSlider.layout, "slider");
  assert.equal(matrixSlider.scale, "2x");
  assert.equal(matrixSlider.split, 64);
  assert.equal(matrixSlider.pixel, true);
  assert.deepEqual(parseUrlState(serializeUrlState(matrixSlider)), matrixSlider);

  const matrixGrid = parseUrlState(
    "?view=matrix&ds=shadows&scene=area-005&layout=grid&multi=0,75,100,135",
  );
  assert.equal(matrixGrid.view, "matrix");
  assert.equal(matrixGrid.layout, "grid");
  assert.deepEqual(matrixGrid.multi, ["0", "75", "100", "135"]);
  assert.deepEqual(parseUrlState(serializeUrlState(matrixGrid)), matrixGrid);
});

test("serializeUrlState omits default values for default compare state", () => {
  assert.equal(serializeUrlState(DEFAULT_URL_STATE), "");
  assert.equal(serializeUrlState({ project: "enhanced", view: "compare", t: 0 }), "");
});

test("parseUrlState clamps and sanitizes invalid values", () => {
  const sanitized = parseUrlState(
    "?cat=InvalidCat&mode=bogus&split=999&t=-4&item=no-slash&pixel=0&focus=0",
  );
  assert.equal(sanitized.cat, "All");
  assert.equal(sanitized.mode, "slider");
  assert.equal(sanitized.split, 100);
  assert.equal(sanitized.t, null);
  assert.equal(sanitized.item, null);
  assert.equal(sanitized.pixel, false);
  assert.equal(sanitized.focus, false);
  assert.equal(parseUrlState("?split=-20").split, 0);
});

test("parseItemRef and formatItemRef handle standard entries and viewer render boards", () => {
  const std = formatItemRef("mount-lighting", "area-039-90-67-mount-lighting");
  assert.equal(std, "mount-lighting/area-039-90-67-mount-lighting");
  assert.deepEqual(parseItemRef(std), {
    trackId: "mount-lighting",
    entryId: "area-039-90-67-mount-lighting",
  });

  const renderRef = formatItemRef("guardian-party", "battle-47-command-guardian-party", 2);
  assert.equal(renderRef, "guardian-party/battle-47-command-guardian-party:render:2");
  assert.deepEqual(parseItemRef(renderRef), {
    trackId: "guardian-party",
    entryId: "battle-47-command-guardian-party",
    renderIndex: 2,
  });

  assert.equal(parseItemRef(""), null);
  assert.equal(parseItemRef("invalid"), null);
});

test("formatTimestamp formats seconds cleanly", () => {
  assert.equal(formatTimestamp(0), "0:00");
  assert.equal(formatTimestamp(5.9), "0:05");
  assert.equal(formatTimestamp(83.2), "1:23");
  assert.equal(formatTimestamp(3665), "1:01:05");
});

test("buildShareUrl and resolveAbsoluteAssetUrl construct clean URLs", () => {
  const base = "https://raulcorreia7.github.io/bof3-previews/?old=1#hash";
  const shared = buildShareUrl(base, {
    project: "assets",
    view: "matrix",
    ds: "wave4",
    scene: "area-136",
    a: "vanilla",
    b: "modern",
    scale: "2x",
  });
  const url = new URL(shared);
  assert.equal(url.origin, "https://raulcorreia7.github.io");
  assert.equal(url.pathname, "/bof3-previews/");
  assert.equal(url.hash, "");
  assert.equal(url.searchParams.get("project"), "assets");
  assert.equal(url.searchParams.get("view"), "matrix");
  assert.equal(url.searchParams.get("ds"), "wave4");
  assert.equal(url.searchParams.get("scene"), "area-136");
  assert.equal(url.searchParams.get("a"), "vanilla");
  assert.equal(url.searchParams.get("b"), "modern");
  assert.equal(url.searchParams.get("scale"), "2x");

  const asset = resolveAbsoluteAssetUrl(base, "./shorts/black-ship-lighting.mp4");
  assert.equal(
    asset,
    "https://raulcorreia7.github.io/bof3-previews/shorts/black-ship-lighting.mp4",
  );
});

test("parseUrlState round-trips diff inspection mode and spells deep links", () => {
  const diffState = parseUrlState("?track=mount-lighting&item=mount-lighting%2Farea-039-90-67-mount-lighting&mode=diff");
  assert.equal(diffState.mode, "diff");
  assert.deepEqual(parseUrlState(serializeUrlState(diffState)), diffState);

  const spellState = parseUrlState("?domain=spells&spell=098-lightning");
  assert.equal(spellState.view, "spells");
  assert.equal(spellState.spell, "098-lightning");
  assert.deepEqual(parseUrlState(serializeUrlState(spellState)), {
    ...DEFAULT_URL_STATE,
    view: "spells",
    spell: "098-lightning",
  });
});

test("parseUrlState and serializeUrlState round-trip Explorer grouping and PR deep links", () => {
  const prDeep = parseUrlState("?group=pr&pr=307");
  assert.equal(prDeep.project, "enhanced");
  assert.equal(prDeep.view, "compare");
  assert.equal(prDeep.group, "pr");
  assert.equal(prDeep.pr, "307");
  assert.deepEqual(parseUrlState(serializeUrlState(prDeep)), prDeep);

  const implicitPrGroup = parseUrlState("?pr=%23289");
  assert.equal(implicitPrGroup.group, "pr");
  assert.equal(implicitPrGroup.pr, "289");
  assert.equal(serializeUrlState(implicitPrGroup), "?group=pr&pr=289");

  const releaseGroup = parseUrlState("?group=release&track=luminous-materials");
  assert.equal(releaseGroup.group, "release");
  assert.equal(releaseGroup.track, "luminous-materials");
  assert.deepEqual(parseUrlState(serializeUrlState(releaseGroup)), releaseGroup);

  const assetsGroup = parseUrlState("?group=assets");
  assert.equal(assetsGroup.group, "assets");
  assert.equal(serializeUrlState(assetsGroup), "?group=assets");
});

test("fuzzy search matches track titles, PR numbers, scenes, presets, and metrics", () => {
  const tracks = loadAllTracks();
  assert.ok(tracks.some((t) => t.id === "dynamic-water-fx"));
  assert.ok(tracks.some((t) => t.id === "angler-thunder"));
  assert.ok(!tracks.some((t) => t.id === "ryu-adult-3d"));

  const pr309 = searchTracks(tracks, "#309");
  assert.ok(pr309.some((t) => t.id === "seamless-transitions"));

  const area039 = searchTracks(tracks, "area_039");
  assert.ok(area039.some((t) => t.id === "mount-lighting"));

  const lantern = searchTracks(tracks, "lantrn");
  assert.ok(lantern.some((t) => t.id === "unlit-lanterns"));

  assert.equal(searchTracks(tracks, "   ").length, tracks.length);
});
