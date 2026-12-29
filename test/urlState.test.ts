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

test("parseUrlState and serializeUrlState round-trip all parameters", () => {
  const query =
    "?cat=Lighting+%26+Shadows&q=wyndia&track=mount-lighting&focus=1&item=mount-lighting%2Farea-039-90-67-mount-lighting&mode=side&pair=showcase&split=72&t=14.5&pixel=1";
  const parsed = parseUrlState(query);
  assert.deepEqual(parsed, {
    cat: "Lighting & Shadows",
    q: "wyndia",
    track: "mount-lighting",
    focus: true,
    item: "mount-lighting/area-039-90-67-mount-lighting",
    mode: "side",
    pair: "showcase",
    split: 72,
    t: 14.5,
    pixel: true,
  });

  const serialized = serializeUrlState(parsed);
  assert.deepEqual(parseUrlState(serialized), parsed);
});

test("serializeUrlState omits default values and produces empty string for default state", () => {
  assert.equal(serializeUrlState(DEFAULT_URL_STATE), "");
  assert.equal(
    serializeUrlState({
      cat: "All",
      q: "   ",
      mode: "slider",
      split: 50,
      pixel: false,
      t: 0,
    }),
    "",
  );
});

test("parseUrlState handles hash fallback and clamps/sanitizes invalid values", () => {
  const fromHash = parseUrlState("", "#cinematic-atmosphere");
  assert.equal(fromHash.track, "cinematic-atmosphere");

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

  const renderRef = formatItemRef("ryu-adult-3d", "ryu-adult-3d-studio", 2);
  assert.equal(renderRef, "ryu-adult-3d/ryu-adult-3d-studio:render:2");
  assert.deepEqual(parseItemRef(renderRef), {
    trackId: "ryu-adult-3d",
    entryId: "ryu-adult-3d-studio",
    renderIndex: 2,
  });

  assert.equal(parseItemRef(""), null);
  assert.equal(parseItemRef("invalid"), null);
  assert.equal(parseItemRef("/leading"), null);
  assert.equal(parseItemRef("trailing/"), null);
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
    track: "mount-lighting",
    item: "mount-lighting/area-039-90-67-mount-lighting",
    mode: "onion",
    split: 65,
    pixel: true,
  });
  const url = new URL(shared);
  assert.equal(url.origin, "https://raulcorreia7.github.io");
  assert.equal(url.pathname, "/bof3-previews/");
  assert.equal(url.hash, "");
  assert.equal(url.searchParams.get("old"), null);
  assert.equal(url.searchParams.get("track"), "mount-lighting");
  assert.equal(url.searchParams.get("item"), "mount-lighting/area-039-90-67-mount-lighting");
  assert.equal(url.searchParams.get("mode"), "onion");
  assert.equal(url.searchParams.get("split"), "65");
  assert.equal(url.searchParams.get("pixel"), "1");

  const asset = resolveAbsoluteAssetUrl(base, "./mount-lighting/before/area-039-90-67.webp");
  assert.equal(
    asset,
    "https://raulcorreia7.github.io/bof3-previews/mount-lighting/before/area-039-90-67.webp",
  );
});

test("fuzzy search matches track titles, scenes, presets, and metrics", () => {
  const tracks = loadAllTracks();

  // Catalog ordering: modern-assets leads, ryu-adult-3d is archived at the end
  assert.equal(tracks[0]?.id, "modern-assets");
  const ryu = tracks.find((t) => t.id === "ryu-adult-3d");
  assert.equal(ryu?.archived, true);
  assert.equal(tracks[tracks.length - 1]?.id, "ryu-adult-3d");

  // Search by scene ID
  const area039 = searchTracks(tracks, "area_039");
  assert.ok(area039.some((t) => t.id === "mount-lighting"));

  // Search by track title / typo-tolerant fuzzy query
  const lantern = searchTracks(tracks, "lantrn");
  assert.ok(lantern.some((t) => t.id === "unlit-lanterns"));

  // Search by preset
  const wave4 = searchTracks(tracks, "wave-4");
  assert.ok(wave4.some((t) => t.id === "modern-assets"));

  // Empty query returns all tracks unchanged
  assert.equal(searchTracks(tracks, "   ").length, tracks.length);
});
