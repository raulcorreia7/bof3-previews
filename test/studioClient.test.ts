import assert from "node:assert/strict";
import { test } from "node:test";
import {
  attachDiscFiles,
  ByteRangeStreamHost,
  EMPTY_INPUTS_STATE,
  StudioApiClient,
} from "../src/lib/studioInputs.ts";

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
