import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { decodeB3frPacket } from "../src/lib/studio/b3fr.ts";
import {
  computeModInstallStatus,
  parseModCatalogToml,
  parseModStateToml,
  serializeModStateToml,
  verifySha256,
} from "../src/lib/studio/modCatalog.ts";
import {
  attachDiscFiles,
  autoWireStudioServer,
  buildLaunchSceneMessage,
  buildPlaySlicePayload,
  ByteRangeStreamHost,
  discoverStudioServer,
  EMPTY_INPUTS_STATE,
  hasLiveEngineReady,
  loadPersistedInputs,
  probeStudioServer,
  savePersistedInputs,
  StudioApiClient,
  type Bof3StageScenePayload,
  type StudioInputsState,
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

test("hasLiveEngineReady and buildLaunchSceneMessage gate on health.disc and health.slices with zero /runtime/ fallback", async () => {
  const slicelessNoDisc = await probeStudioServer("http://127.0.0.1:8765", {
    autoDetected: true,
    fetchImpl: async () => jsonResponse({ ok: true, disc: false, slices: false }),
  });
  assert.equal(slicelessNoDisc.kind, "connected");
  if (slicelessNoDisc.kind === "connected") {
    assert.equal(slicelessNoDisc.engineUrl, undefined, "must never invent phantom /runtime/ fallback");
    assert.equal(slicelessNoDisc.hasDisc, false);
    assert.equal(slicelessNoDisc.hasSlices, false);
  }
  assert.equal(
    hasLiveEngineReady({ ...EMPTY_INPUTS_STATE, studioServer: slicelessNoDisc }),
    false,
    "server with disc:false and no local disc must never report Ready",
  );

  const stage: Bof3StageScenePayload = {
    kind: "track",
    project: "enhanced",
    id: "boss-shadows-fix/gaist",
    title: "Gaist",
    area: "fight_035",
    preset: "diorama",
    renderer: "vulkan",
    videoSettings: { soft_shadows: 2 },
    cli: "bof3-enhanced --preset modern-hd",
    toml: "[video]\nsoft_shadows = 2\n",
  };

  // Sliceless server with disc + engine -> 1 bof3:play-slice message WITHOUT sliceId or stateUrl
  const slicelessWithDisc = await discoverStudioServer("http://127.0.0.1:8765", {
    autoDetected: true,
    fetchImpl: async (input) => {
      const s = String(input);
      if (s.endsWith("/api/v1/health")) {
        return jsonResponse({ ok: true, disc: true, slices: false, engine_url: "/engines/latest/" });
      }
      return new Response("not found", { status: 404 });
    },
  });
  assert.equal(hasLiveEngineReady({ ...EMPTY_INPUTS_STATE, studioServer: slicelessWithDisc }), true);
  const directSlice = buildPlaySlicePayload(stage, slicelessWithDisc);
  assert.equal(directSlice.sliceId, undefined, "sliceless server must omit sliceId");
  assert.equal(directSlice.stateUrl, undefined, "sliceless server must omit stateUrl");
  const directMsg = buildLaunchSceneMessage(stage, slicelessWithDisc);
  assert.equal(directMsg.type, "bof3:play-slice");

  // Slice-capable server -> 1 bof3:load-state message WITH sliceId & stateUrl
  const sliceServer = await probeStudioServer("http://127.0.0.1:8765", {
    autoDetected: false,
    fetchImpl: async () => jsonResponse({ ok: true, disc: true, slices: true, engine_url: "/engines/latest/" }),
  });
  const sliceMsg = buildLaunchSceneMessage(stage, sliceServer);
  assert.equal(sliceMsg.type, "bof3:load-state");
  assert.equal(sliceMsg.payload.sliceId, "track:boss-shadows-fix/gaist");
  assert.equal(
    sliceMsg.payload.stateUrl,
    "http://127.0.0.1:8765/api/v1/slices/track%3Aboss-shadows-fix%2Fgaist/state",
  );
});

test("ByteRangeStreamHost enforces HTTP 206 + If-Range ETag, preserves LRU cache on updateState, and merges telemetry", async () => {
  // 1. Reject HTTP 200 OK without reading body (prevents 700 MiB OOM)
  let bodyRead = false;
  let bodyCancelled = false;
  const oomGuardHost = new ByteRangeStreamHost(
    {
      ...EMPTY_INPUTS_STATE,
      disc: {
        kind: "url",
        url: "https://cdn.example.test/disc.bin",
        manifestType: "range",
        totalBytes: 0,
        label: "disc.bin",
      },
    },
    {
      fetchImpl: (async () =>
        ({
          status: 200,
          ok: true,
          headers: new Headers(),
          body: {
            cancel: async () => {
              bodyCancelled = true;
            },
          },
          arrayBuffer: async () => {
            bodyRead = true;
            return new ArrayBuffer(1024);
          },
        }) as unknown as Response) as typeof fetch,
    },
  );
  const badRes = await oomGuardHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "oom-1",
    resource: "disc",
    offset: 0,
    length: 16,
  });
  assert.equal(badRes.ok, false);
  assert.equal(bodyRead, false, "must never call arrayBuffer() on HTTP 200 OK");
  assert.equal(bodyCancelled, true, "must cancel response body on non-206");

  // 2. Sends If-Range with strong ETag on subsequent requests & rejects ETag change
  const seenHeaders: Record<string, string>[] = [];
  let callNum = 0;
  const etagHost = new ByteRangeStreamHost(
    {
      ...EMPTY_INPUTS_STATE,
      disc: {
        kind: "url",
        url: "https://cdn.example.test/disc.bin",
        manifestType: "range",
        totalBytes: 0,
        label: "disc.bin",
      },
    },
    {
      fetchImpl: (async (_url, init) => {
        callNum += 1;
        seenHeaders.push((init?.headers as Record<string, string>) ?? {});
        if (callNum === 1) {
          return new Response(new Uint8Array([1, 2, 3, 4]), {
            status: 206,
            headers: { ETag: '"abc123"', "Content-Range": "bytes 0-3/100" },
          });
        }
        return new Response(new Uint8Array([5, 6, 7, 8]), {
          status: 206,
          headers: { ETag: '"changed"', "Content-Range": "bytes 4-7/100" },
        });
      }) as typeof fetch,
    },
  );
  const r1 = await etagHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "e1",
    resource: "disc",
    offset: 0,
    length: 4,
  });
  assert.equal(r1.ok, true);
  assert.equal(seenHeaders[0]?.["If-Range"], undefined);

  // updateState with semantically identical disc preserves LRU cache
  etagHost.updateState({
    ...EMPTY_INPUTS_STATE,
    disc: {
      kind: "url",
      url: "https://cdn.example.test/disc.bin",
      manifestType: "range",
      totalBytes: 100,
      label: "disc.bin",
    },
  });
  const cached = await etagHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "e-cache",
    resource: "disc",
    offset: 0,
    length: 4,
  });
  assert.equal(cached.ok, true);
  assert.equal(cached.cacheHit, true, "updateState with identical disc must preserve LRU cache");

  // Second uncached read sends If-Range and rejects changed ETag
  const r2 = await etagHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "e2",
    resource: "disc",
    offset: 4,
    length: 4,
  });
  assert.equal(seenHeaders[1]?.["If-Range"], '"abc123"');
  assert.equal(r2.ok, false);

  // 3. Telemetry merges both FPS/frameMs and BlockCache bytesStreamed/requests/cacheHitRate
  const merged = etagHost.mergeRuntimeTelemetry({
    type: "bof3:telemetry",
    fps: 59.9,
    frameMs: 16.6,
    bytesStreamed: 65536,
    totalBytes: 442938048,
    requests: 10,
    hits: 8,
    cacheHitRate: 0.8,
  });
  assert.equal(merged.fps, 59.9);
  assert.equal(merged.frameMs, 16.6);
  assert.equal(merged.streamedBytes, 65536);
  assert.equal(merged.totalDiscBytes, 442938048);
  assert.equal(merged.rangeRequests, 10);
  assert.equal(merged.cacheHitPct, 80);
});

test("discovery.ts persists ONLY origin:'user' overrides and never lets query/auto poison localStorage", () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: mockStorage,
    configurable: true,
    writable: true,
  });

  try {
    // 1. Query override must NOT poison localStorage
    const fromQuery = loadPersistedInputs("?engine=https://temp.example/wasm/&studio=http://127.0.0.1:8787");
    assert.equal(fromQuery.engine.kind, "url");
    if (fromQuery.engine.kind === "url") assert.equal(fromQuery.engine.origin, "query");
    if (fromQuery.studioServer.kind === "connected") assert.equal(fromQuery.studioServer.origin, "query");
    savePersistedInputs(fromQuery);
    assert.equal(store.size, 0, "query overrides must never write to localStorage");

    // 2. Auto-wired same-origin server must NOT write to localStorage
    const autoState = autoWireStudioServer(EMPTY_INPUTS_STATE, {
      kind: "connected",
      url: "http://127.0.0.1:8765",
      engineUrl: "http://127.0.0.1:8765/engines/latest/",
      discUrl: "http://127.0.0.1:8765/api/v1/disc/range",
      hasDisc: true,
      autoDetected: true,
      origin: "auto",
      label: "127.0.0.1:8765",
    });
    savePersistedInputs(autoState);
    assert.equal(store.size, 0, "auto-detected server/engine/disc must never write to localStorage");

    // 3. Explicit user override DOES persist, and a subsequent query visit preserves user value without poisoning
    const userState: StudioInputsState = {
      ...EMPTY_INPUTS_STATE,
      engine: {
        kind: "url",
        url: "https://saved-user.example/wasm/",
        label: "saved-user",
        origin: "user",
      },
    };
    savePersistedInputs(userState);
    assert.equal(store.size, 1);

    const temporaryVisit = loadPersistedInputs("?engine=https://ephemeral.example/wasm/");
    savePersistedInputs(temporaryVisit);

    const cleanReload = loadPersistedInputs("");
    assert.equal(cleanReload.engine.kind, "url");
    if (cleanReload.engine.kind === "url") {
      assert.equal(cleanReload.engine.url, "https://saved-user.example/wasm/");
      assert.equal(cleanReload.engine.origin, "user");
    }
  } finally {
    if (prevStorage) Object.defineProperty(globalThis, "localStorage", prevStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
});

test("modCatalog parses schema-1 catalog.toml, round-trips mod_state.toml, computes update status, and verifies SHA-256", async () => {
  const payload = new TextEncoder().encode("bof3-pack-bytes");
  const digest = createHash("sha256").update(payload).digest("hex");
  const catalogToml = `
schema = 1
version = 1

[[packs]]
id = "widescreen-hud"
name = "Widescreen HUD"
description = "16:9 classic HUD pack"
version = "1.2.0"
category = "ui"
default_enabled = true
url = "widescreen-hud.pk4"
sha256 = "${digest}"
bytes = ${payload.byteLength}
`;

  const parsed = parseModCatalogToml(
    catalogToml,
    "https://github.com/raulcorreia7/bof3-mods/releases/latest/download/catalog.toml",
  );
  assert.equal(parsed.schema, 1);
  assert.equal(parsed.packs.length, 1);
  const pack = parsed.packs[0]!;
  assert.equal(pack.id, "widescreen-hud");
  assert.equal(
    pack.url,
    "https://github.com/raulcorreia7/bof3-mods/releases/latest/download/widescreen-hud.pk4",
  );
  assert.equal(await verifySha256(payload, pack.sha256), true);
  assert.equal(await verifySha256(new Uint8Array([0]), pack.sha256), false);

  assert.equal(computeModInstallStatus(pack, undefined), "not-installed");
  assert.equal(
    computeModInstallStatus(pack, { id: pack.id, enabled: true, version: "1.1.0", sha256: "0".repeat(64) }),
    "update-available",
  );
  assert.equal(
    computeModInstallStatus(pack, { id: pack.id, enabled: true, version: "1.2.0", sha256: digest }),
    "up-to-date",
  );

  const stateText = serializeModStateToml({
    schema: 1,
    mods: {
      "widescreen-hud": {
        id: "widescreen-hud",
        enabled: false,
        version: "1.2.0",
        sha256: digest,
        filename: "widescreen-hud.pk4",
      },
    },
  });
  const roundTripped = parseModStateToml(stateText);
  assert.equal(roundTripped.mods["widescreen-hud"]?.enabled, false);
  assert.equal(roundTripped.mods["widescreen-hud"]?.sha256, digest);
});

test("discoverStudioServer skips /api/v1/disc/info when health reports disc=false", async () => {
  const seen: string[] = [];
  const server = await discoverStudioServer("http://127.0.0.1:8765", {
    autoDetected: true,
    fetchImpl: async (input) => {
      const s = String(input);
      seen.push(s);
      if (s.endsWith("/api/v1/health")) {
        return jsonResponse({ ok: true, disc: false, capture: false });
      }
      if (s.endsWith("/api/v1/engines")) {
        return jsonResponse({ engines: [] });
      }
      if (s.endsWith("/api/v1/mods/list")) {
        return jsonResponse({ packs: [] });
      }
      return new Response("not found", { status: 404 });
    },
  });
  assert.equal(server.kind, "connected");
  assert.equal(
    seen.some((u) => u.endsWith("/api/v1/disc/info")),
    false,
    "must not probe /api/v1/disc/info when health.disc is false",
  );
});
