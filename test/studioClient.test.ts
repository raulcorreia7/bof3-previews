import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeB3frPacket } from "../src/lib/studio/b3fr.ts";
import {
  attachDiscFiles,
  ByteRangeStreamHost,
  EMPTY_INPUTS_STATE,
  StudioApiClient,
} from "../src/lib/studioInputs.ts";
import { parseUrlState, serializeUrlState } from "../src/lib/urlState.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("StudioApiClient probes /api/v1/capabilities and reads /api/v1/studio/* endpoints", async () => {
  const seen: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    seen.push(url);
    if (url.endsWith("/api/v1/capabilities")) {
      return jsonResponse({
        schema: 1,
        studio: true,
        workspaces: ["engine", "catalog", "tables"],
        engine_backend: "mock",
        disc_attached: true,
        static_ui: true,
      });
    }
    if (url.endsWith("/api/v1/studio/stats")) {
      return jsonResponse({ logical_assets: 128, unique_blobs: 96, saved_bytes: 4096 });
    }
    if (url.includes("/api/v1/studio/assets?q=ryu")) {
      return jsonResponse({ assets: [{ id: "spr_ryu", kind: "sprite" }] });
    }
    return new Response("not found", { status: 404 });
  };

  const client = new StudioApiClient({ baseUrl: "http://127.0.0.1:8765/", fetchImpl });
  const caps = await client.probeCapabilities();
  assert.equal(caps.available, true);
  assert.equal(caps.studio, true);
  assert.deepEqual(caps.workspaces, ["engine", "catalog", "tables"]);
  assert.equal(caps.discAttached, true);
  assert.equal(caps.staticUi, true);

  const stats = await client.getStats();
  assert.equal(stats?.logical_assets, 128);

  const assets = await client.listAssets("ryu");
  assert.equal(assets?.assets?.[0]?.id, "spr_ryu");
  assert.equal(seen.length, 3);
});

test("StudioApiClient degrades cleanly on static 404 hosts and rejects untrusted public HTTP URLs", async () => {
  const staticClient = new StudioApiClient({
    baseUrl: "",
    fetchImpl: async () => new Response("<html>404</html>", { status: 404 }),
  });
  const caps = await staticClient.probeCapabilities();
  assert.equal(caps.available, false);
  assert.equal(caps.studio, false);
  assert.equal(await staticClient.getStats(), null);

  let called = false;
  const untrustedClient = new StudioApiClient({
    baseUrl: "http://example.com:8765",
    fetchImpl: async () => {
      called = true;
      return jsonResponse({ studio: true });
    },
  });
  assert.equal((await untrustedClient.probeCapabilities()).available, false);
  assert.equal(called, false);
});

test("ByteRangeStreamHost slices local buffers cleanly and serves cache hits on repeat reads", async () => {
  const raw = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]);
  const disc = attachDiscFiles([
    {
      name: "track1.bin",
      size: raw.byteLength,
      slice: (start = 0, end = raw.byteLength) => ({
        arrayBuffer: async () => raw.slice(start, end).buffer,
      }),
    },
  ]);
  const host = new ByteRangeStreamHost({ ...EMPTY_INPUTS_STATE, disc });
  const first = await host.handleReadRange({
    type: "bof3:read-range",
    requestId: "r1",
    resource: "disc",
    offset: 2,
    length: 4,
  });
  assert.equal(first.ok, true);
  assert.equal(first.cacheHit, false);
  assert.deepEqual(Array.from(new Uint8Array(first.buffer!)), [30, 40, 50, 60]);

  const second = await host.handleReadRange({
    type: "bof3:read-range",
    requestId: "r2",
    resource: "disc",
    offset: 2,
    length: 4,
  });
  assert.equal(second.ok, true);
  assert.equal(second.cacheHit, true);
  assert.equal(host.getTelemetry().cacheHitPct, 50);
});

test("decodeB3frPacket parses valid 16-byte B3FR RGBA8 frames and rejects corrupt buffers", () => {
  const width = 4;
  const height = 2;
  const buf = new ArrayBuffer(16 + width * height * 4);
  const view = new DataView(buf);
  view.setUint8(0, 0x42); // B
  view.setUint8(1, 0x33); // 3
  view.setUint8(2, 0x46); // F
  view.setUint8(3, 0x52); // R
  view.setUint16(4, width, true);
  view.setUint16(6, height, true);
  view.setUint32(8, 42, true);
  view.setUint8(12, 0); // RGBA8
  view.setUint8(13, 1); // playing
  new Uint8Array(buf, 16).fill(0xab);

  const pkt = decodeB3frPacket(buf);
  assert.ok(pkt);
  assert.equal(pkt.width, 4);
  assert.equal(pkt.height, 2);
  assert.equal(pkt.frameIndex, 42);
  assert.equal(pkt.format, "rgba8");
  assert.equal(pkt.mode, "playing");
  assert.equal(pkt.payload.byteLength, 32);
  assert.equal(pkt.payload[0], 0xab);

  // Reject truncated and bad-magic buffers
  assert.equal(decodeB3frPacket(buf.slice(0, 10)), null);
  const badMagic = buf.slice(0);
  new Uint8Array(badMagic)[0] = 0x00;
  assert.equal(decodeB3frPacket(badMagic), null);
});

test("urlState round-trips view=studio and tab parameter without affecting compare URLs", () => {
  const parsed = parseUrlState("?view=studio&tab=engine");
  assert.equal(parsed.view, "studio");
  assert.equal(parsed.tab, "engine");
  assert.equal(serializeUrlState(parsed), "?view=studio&tab=engine");
  assert.equal(serializeUrlState({ view: "studio", tab: "overview" }), "?view=studio");
  assert.equal(serializeUrlState({ view: "compare" }), "");
});

test("StudioApiClient builds ws:// and wss:// engine stream URLs and posts authoring mutations", async () => {
  const client = new StudioApiClient({
    baseUrl: "https://studio.example.test",
    fetchImpl: async () => jsonResponse({ ok: true }),
  });
  assert.equal(
    client.buildEngineWsUrl(320, 180, 30),
    "wss://studio.example.test/api/v1/studio/engine/ws?w=320&h=180&hz=30",
  );
  const localClient = new StudioApiClient({
    baseUrl: "",
    fetchImpl: async () => jsonResponse({ ok: true }),
  });
  assert.equal(
    localClient.buildEngineWsUrl(160, 90, 24, "http://127.0.0.1:8765/?view=studio"),
    "ws://127.0.0.1:8765/api/v1/studio/engine/ws?w=160&h=90&hz=24",
  );
  assert.deepEqual(await client.setEngineMode("step"), { ok: true });
  assert.deepEqual(await client.undo(), { ok: true });
});
