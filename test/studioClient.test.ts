import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { writeDeterministicZip } from "../src/lib/studio/workspaces/wasmCookClient.ts";
import { decodeB3frPacket } from "../src/lib/studio/b3fr.ts";
import {
  clearAllPersistedDiscCaches,
  clearOpfsDiscCache,
  HANDLE_DB_NAME,
  HANDLE_STORE_NAME,
  LAST_FILES_KEY,
  LAST_FOLDER_KEY,
  loadFileHandles,
  loadOpfsDiscCache,
  loadSavedFolderRecord,
  OPFS_CACHE_FILES_DIR,
  type OpfsDirectoryLike,
  type OpfsFileHandleLike,
  readOpfsDiscManifest,
  type ReadableFileHandle,
  restorePersistedDiscCache,
  sanitizeRelativePath,
  saveDirectoryHandle,
  saveFileHandles,
  saveOpfsDiscCache,
  selectCacheableFolderFiles,
  selectPrimaryEntryPath,
  toOpfsCacheMeta,
  type WritableDirectoryHandle,
} from "../src/lib/studio/folderStore.ts";
import {
  computeModInstallStatus,
  previewPacks,
  parseModCatalogToml,
  parseModStateToml,
  serializeModStateToml,
  verifySha256,
} from "../src/lib/studio/modCatalog.ts";
import {
  applyLocalFolderScan,
  attachDiscFiles,
  mergeModInputs,
  ByteRangeStreamHost,
  countActiveInputs,
  formatStreamTelemetry,
  hasLiveEngineReady,
  makeLocalInputFile,
  scanLocalFolderFiles,
} from "../src/lib/studio/streamHost.ts";
import {
  PREVIEW_EXAMPLES,
  describePreviewReply,
  parsePreviewScript,
  trustedRuntimeOrigin,
  validatePreviewSteps,
  buildLaunchSceneMessage,
  buildLoadStateMessage,
  buildMountInputsMessage,
  buildPlaySlicePayload,
  canDispatchRuntimeScene,
  canMountRuntimeInputs,
  isAllowedRuntimeOrigin,
  postLaunchSceneIfReady,
  postLoadStateMessage,
  postMountInputsIfReady,
  reduceLiveRuntimeMessage,
  resolveRuntimeOrigin,
  resolveStudioEmbedUrl,
} from "../src/lib/studio/protocol.ts";
import {
  autoWireStudioServer,
  defaultStudioServerBase,
  isValidRuntimeUrl,
  loadPersistedInputs,
  parseSourcesToml,
  savePersistedInputs,
  StudioApiClient,
} from "../src/lib/studio/discovery.ts";
import {
  type Bof3RuntimeMessage,
  type Bof3StageScenePayload,
  type ByteSliceSource,
  EMPTY_INPUTS_STATE,
  INITIAL_LIVE_RUNTIME_STATE,
  type StudioInputsState,
} from "../src/lib/studio/types.ts";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeStudioFetch(
  health: Record<string, unknown>,
  extras: {
    discInfo?: Record<string, unknown>;
    engines?: Record<string, unknown>;
    mods?: Record<string, unknown>;
    seen?: string[];
  } = {},
): typeof fetch {
  return (async (input) => {
    const s = String(input);
    extras.seen?.push(s);
    if (s.endsWith("/api/v1/health")) return jsonResponse(health);
    if (s.endsWith("/api/v1/disc/info") && extras.discInfo) return jsonResponse(extras.discInfo);
    if (s.endsWith("/api/v1/engines")) return jsonResponse(extras.engines ?? { engines: [] });
    if (s.endsWith("/api/v1/mods/list")) return jsonResponse(extras.mods ?? { packs: [] });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

test("StudioApiClient probes capabilities, reads studio endpoints, builds WS URLs, and rejects untrusted hosts", async () => {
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
        binary_ws: false,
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
    return jsonResponse({ ok: true });
  };

  const client = new StudioApiClient({ baseUrl: "http://127.0.0.1:8765/", fetchImpl });
  const caps = await client.probeCapabilities();
  assert.equal(caps.available, true);
  assert.equal(caps.studio, true);
  assert.deepEqual(caps.workspaces, ["engine", "catalog", "tables"]);
  assert.equal(caps.binaryWs, false);
  assert.equal(caps.discAttached, true);
  assert.equal(caps.staticUi, true);
  assert.equal((await client.getStats())?.logical_assets, 128);
  assert.equal((await client.listAssets("ryu"))?.assets?.[0]?.id, "spr_ryu");
  assert.deepEqual(await client.setEngineMode("step"), { ok: true });
  assert.deepEqual(await client.undo(), { ok: true });
  assert.equal(seen.length, 5);

  const httpsClient = new StudioApiClient({
    baseUrl: "https://studio.example.test",
    fetchImpl: async () => jsonResponse({ ok: true }),
  });
  assert.equal(
    httpsClient.buildEngineWsUrl(320, 180, 30),
    "wss://studio.example.test/api/v1/studio/engine/ws?w=320&h=180&hz=30",
  );
  assert.equal(defaultStudioServerBase(true, "https://studio.example.test"), "");
  assert.equal(defaultStudioServerBase(false, "http://studio.lan"), "http://127.0.0.1:8765");
  assert.equal(defaultStudioServerBase(true, "null"), "http://127.0.0.1:8765");
  const localClient = new StudioApiClient({
    baseUrl: "",
    fetchImpl: async () => new Response("<html>404</html>", { status: 404 }),
  });
  assert.equal(
    localClient.buildEngineWsUrl(160, 90, 24, "http://127.0.0.1:8765/?view=studio"),
    "ws://127.0.0.1:8765/api/v1/studio/engine/ws?w=160&h=90&hz=24",
  );
  assert.equal((await localClient.probeCapabilities()).available, false);
  assert.equal(await localClient.getStats(), null);

  let called = false;
  const untrusted = new StudioApiClient({
    baseUrl: "http://example.com:8765",
    fetchImpl: async () => {
      called = true;
      return jsonResponse({ studio: true });
    },
  });
  assert.equal((await untrusted.probeCapabilities()).available, false);
  assert.equal(called, false);
});

test("decodeB3frPacket parses valid 16-byte B3FR RGBA8 frames and rejects corrupt buffers", () => {
  const width = 4;
  const height = 2;
  const buf = new ArrayBuffer(16 + width * height * 4);
  const view = new DataView(buf);
  view.setUint8(0, 0x42);
  view.setUint8(1, 0x33);
  view.setUint8(2, 0x46);
  view.setUint8(3, 0x52);
  view.setUint16(4, width, true);
  view.setUint16(6, height, true);
  view.setUint32(8, 42, true);
  view.setUint8(12, 0);
  view.setUint8(13, 1);
  new Uint8Array(buf, 16).fill(0xab);

  const pkt = decodeB3frPacket(buf);
  assert.ok(pkt);
  assert.equal(pkt.width, 4);
  assert.equal(pkt.height, 2);
  assert.equal(pkt.frameIndex, 42);
  assert.equal(pkt.format, "rgba8");
  assert.equal(pkt.mode, "playing");
  assert.equal(pkt.payload.byteLength, 32);
  assert.equal(pkt.payload.buffer, buf);
  assert.equal(pkt.payload[0], 0xab);

  assert.equal(decodeB3frPacket(buf.slice(0, 10)), null);
  const badMagic = buf.slice(0);
  new Uint8Array(badMagic)[0] = 0x00;
  assert.equal(decodeB3frPacket(badMagic), null);
});

test("ByteRangeStreamHost enforces zero-copy File.slice, HTTP 206 + If-Range ETag, LRU preservation, and telemetry merge", async () => {
  // 1. Local zero-copy File.slice() + LRU cache hit + mod byte-range read
  const virtualDiscSize = 650 * 1024 * 1024;
  const sliceCalls: [number, number][] = [];
  const fakeDisc: ByteSliceSource = {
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
  const fakeMod: ByteSliceSource = {
    name: "wave4-sprites.pk4",
    size: 4096,
    slice(start = 0, end = 0) {
      return { arrayBuffer: async () => new Uint8Array(Math.max(0, end - start)).fill(0x5a).buffer };
    },
  };
  const localState: StudioInputsState = {
    studioServer: { kind: "none" },
    engine: { kind: "url", url: "http://127.0.0.1:8080/", label: "127.0.0.1:8080" },
    disc: attachDiscFiles([fakeDisc]),
    mods: [makeLocalInputFile(fakeMod)],
    saves: [],
  };
  assert.equal(countActiveInputs(localState), 3);
  assert.equal(hasLiveEngineReady(localState), true);
  assert.equal(hasLiveEngineReady(EMPTY_INPUTS_STATE), false);
  const mountMsg = buildMountInputsMessage(localState);
  assert.equal(mountMsg.type, "bof3:mount-inputs");
  assert.equal(mountMsg.disc.kind, "local");
  assert.equal(mountMsg.mods.length, 1);

  const localHost = new ByteRangeStreamHost(localState);
  const l1 = await localHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "local-1",
    resource: "disc",
    offset: 2048,
    length: 2048,
  });
  const l2 = await localHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "local-2",
    resource: "disc",
    offset: 2048,
    length: 2048,
  });
  assert.equal(l1.ok, true);
  assert.equal(l1.cacheHit, false);
  assert.equal(l2.ok, true);
  assert.equal(l2.cacheHit, true);
  assert.deepEqual(sliceCalls, [[2048, 4096]]);
  const localTel = localHost.getTelemetry();
  assert.equal(localTel.streamedBytes, 2048);
  assert.equal(localTel.cacheHitPct, 50);
  assert.match(formatStreamTelemetry(localTel), /Streamed: 0\.0 MB \/ 650 MB \| Cache Hit 50%/);

  const modRead = await localHost.handleReadRange({
    type: "bof3:read-range",
    requestId: "local-mod",
    resource: "mod",
    name: "wave4-sprites.pk4",
    offset: 0,
    length: 64,
  });
  assert.equal(modRead.ok, true);
  assert.equal(new Uint8Array(modRead.buffer!)[0], 0x5a);

  // 2. Reject HTTP 200 OK without reading body (prevents 700 MiB OOM)
  let bodyRead = false;
  let bodyCancelled = false;
  const oomGuardHost = new ByteRangeStreamHost(
    {
      ...EMPTY_INPUTS_STATE,
      disc: { kind: "url", url: "https://cdn.example.test/disc.bin", manifestType: "range", totalBytes: 0, label: "disc.bin" },
    },
    {
      fetchImpl: (async () =>
        ({
          status: 200,
          ok: true,
          headers: new Headers(),
          body: { cancel: async () => { bodyCancelled = true; } },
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

  // 3. HTTP 206 + If-Range strong ETag + updateState LRU preservation + ETag change rejection
  const seenHeaders: Record<string, string>[] = [];
  let callNum = 0;
  const etagHost = new ByteRangeStreamHost(
    {
      ...EMPTY_INPUTS_STATE,
      disc: { kind: "url", url: "https://cdn.example.test/disc.bin", manifestType: "range", totalBytes: 0, label: "disc.bin" },
    },
    {
      fetchImpl: (async (_url, init) => {
        callNum += 1;
        seenHeaders.push((init?.headers as Record<string, string>) ?? {});
        return new Response(new Uint8Array(callNum === 1 ? [1, 2, 3, 4] : [5, 6, 7, 8]), {
          status: 206,
          headers: {
            ETag: callNum === 1 ? '"abc123"' : '"changed"',
            "Content-Range": callNum === 1 ? "bytes 0-3/100" : "bytes 4-7/100",
          },
        });
      }) as typeof fetch,
    },
  );
  assert.equal((await etagHost.handleReadRange({ type: "bof3:read-range", requestId: "e1", resource: "disc", offset: 0, length: 4 })).ok, true);
  assert.equal(seenHeaders[0]?.["If-Range"], undefined);
  assert.equal(seenHeaders[0]?.Range, "bytes=0-3");

  etagHost.updateState({
    ...EMPTY_INPUTS_STATE,
    disc: { kind: "url", url: "https://cdn.example.test/disc.bin", manifestType: "range", totalBytes: 100, label: "disc.bin" },
  });
  const cached = await etagHost.handleReadRange({ type: "bof3:read-range", requestId: "e-cache", resource: "disc", offset: 0, length: 4 });
  assert.equal(cached.ok, true);
  assert.equal(cached.cacheHit, true, "updateState with identical disc must preserve LRU cache");

  const r2 = await etagHost.handleReadRange({ type: "bof3:read-range", requestId: "e2", resource: "disc", offset: 4, length: 4 });
  assert.equal(seenHeaders[1]?.["If-Range"], '"abc123"');
  assert.equal(r2.ok, false);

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
  assert.equal(merged.streamedBytes, 65536);
  assert.equal(merged.cacheHitPct, 80);
});

test("StudioApiClient discovery and launch gating respect health.disc, health.mods, health.slices, and /engines/latest/", async () => {
  // 1. Sliceless, discless server: zero /runtime/ fallback, not Ready, skips /disc/info and /mods/list
  const noDiscSeen: string[] = [];
  const noDisc = await new StudioApiClient({
    baseUrl: "http://127.0.0.1:8765",
    fetchImpl: makeStudioFetch({ ok: true, disc: false, slices: false, studio: false }, { seen: noDiscSeen }),
  }).discover({ autoDetected: true });
  assert.equal(noDisc.kind, "connected");
  if (noDisc.kind === "connected") {
    assert.equal(noDisc.engineUrl, undefined, "must never invent phantom /runtime/ fallback");
    assert.equal(noDisc.hasDisc, false);
    assert.equal(noDisc.hasSlices, false);
    assert.equal(noDisc.hasMods, false);
  }
  assert.equal(hasLiveEngineReady({ ...EMPTY_INPUTS_STATE, studioServer: noDisc }), false);
  assert.equal(noDiscSeen.some((u) => u.endsWith("/api/v1/disc/info")), false);
  assert.equal(noDiscSeen.some((u) => u.endsWith("/api/v1/mods/list")), false);

  // Explicit mods:false overrides studio:true; legacy studio:true probes /api/v1/mods/list
  const modsFalseSeen: string[] = [];
  await new StudioApiClient({
    fetchImpl: makeStudioFetch({ ok: true, mods: false, studio: true }, { seen: modsFalseSeen }),
  }).discover({ autoDetected: true });
  assert.equal(modsFalseSeen.some((u) => u.endsWith("/api/v1/mods/list")), false);

  const legacySeen: string[] = [];
  const legacyServer = await new StudioApiClient({
    fetchImpl: makeStudioFetch(
      { ok: true, studio: true },
      { mods: { packs: [{ id: "hd-ui", name: "hd-ui.pk4" }] }, seen: legacySeen },
    ),
  }).discover({ autoDetected: true });
  assert.equal(legacySeen.some((u) => u.endsWith("/api/v1/mods/list")), true);
  if (legacyServer.kind === "connected") {
    assert.equal(legacyServer.hasMods, true);
    assert.equal(legacyServer.serverMods?.length, 1);
  }

  // 2. Full 4-endpoint auto-discovery + autoWireStudioServer + bare dir & /engines/latest/ normalization
  const fullSeen: string[] = [];
  const full = await new StudioApiClient({
    baseUrl: "http://192.168.100.30:8765",
    fetchImpl: makeStudioFetch(
      { ok: true, disc: true, mods: true, slices: false },
      {
        discInfo: { serial: "SLUS-00422", total_bytes: 442938048, sector_size: 2352 },
        engines: { engines: [{ id: "bof3-enhanced", shell: "enhanced/index.html" }] },
        mods: { packs: [{ id: "wave4", name: "wave4.pk4", size: 4096 }] },
        seen: fullSeen,
      },
    ),
  }).discover({ autoDetected: true });
  assert.equal(full.kind, "connected");
  assert.equal(fullSeen.length, 4);
  const autoWired = autoWireStudioServer(EMPTY_INPUTS_STATE, full);
  assert.equal(hasLiveEngineReady(autoWired), true);
  if (autoWired.disc.kind === "url") assert.equal(autoWired.disc.url, "http://192.168.100.30:8765/api/v1/disc/range");
  if (autoWired.engine.kind === "url") assert.equal(autoWired.engine.url, "http://192.168.100.30:8765/engines/enhanced/index.html");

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
  const directSlice = buildPlaySlicePayload(stage, full);
  assert.equal(directSlice.sliceId, undefined, "sliceless server must omit sliceId");
  assert.equal(directSlice.stateUrl, undefined, "sliceless server must omit stateUrl");
  assert.equal(buildLaunchSceneMessage(stage, full).type, "bof3:play-slice");

  const sliceServer = await new StudioApiClient({
    baseUrl: "http://127.0.0.1:8765",
    fetchImpl: makeStudioFetch({ ok: true, disc: true, slices: true, engine_url: "/engines/latest/" }),
  }).discover();
  const sliceMsg = buildLaunchSceneMessage(stage, sliceServer);
  assert.equal(sliceMsg.type, "bof3:load-state");
  assert.equal(sliceMsg.payload.sliceId, "track:boss-shadows-fix/gaist");
  assert.equal(sliceMsg.payload.stateUrl, "http://127.0.0.1:8765/api/v1/slices/track%3Aboss-shadows-fix%2Fgaist/state");

  // 3. Static 404 stops at 1 request; bare engine IDs & /engines/latest/ resolve cleanly
  const offlineCalls: string[] = [];
  const staticHost = await new StudioApiClient({
    fetchImpl: (async (url) => {
      offlineCalls.push(String(url));
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  }).discover();
  assert.equal(staticHost.kind, "none");
  assert.deepEqual(offlineCalls, ["/api/v1/health"]);

  const bareEngine = await new StudioApiClient({
    fetchImpl: makeStudioFetch({ ok: true, disc: false }, { engines: { engines: ["bof3-enhanced"] } }),
  }).discover({ autoDetected: true });
  if (bareEngine.kind === "connected") {
    assert.equal(bareEngine.engineUrl, "/engines/bof3-enhanced/");
    assert.equal(resolveStudioEmbedUrl(bareEngine.engineUrl), "/engines/bof3-enhanced/?embed=studio");
  }
  assert.equal(resolveStudioEmbedUrl("/engines/bof3-enhanced/?foo=1#top"), "/engines/bof3-enhanced/?foo=1&embed=studio#top");
  assert.equal(resolveStudioEmbedUrl("blob:https://example.test/1234"), "blob:https://example.test/1234");

  const latest = await new StudioApiClient({
    fetchImpl: makeStudioFetch(
      { ok: true, disc: false, default_engine: "bof3-enhanced", engine_url: "/engines/latest/" },
      { engines: { engines: ["alpha", "bof3-enhanced"], default: "bof3-enhanced", latest: "/engines/latest/" } },
    ),
  }).discover({ autoDetected: true });
  const keepUser = autoWireStudioServer(
    {
      ...EMPTY_INPUTS_STATE,
      engine: { kind: "url", url: "https://custom.example/wasm/", label: "custom", origin: "user" },
    },
    latest,
  );
  if (keepUser.engine.kind === "url") assert.equal(keepUser.engine.url, "https://custom.example/wasm/");
});

test("Studio picks the same engine regardless of listing order", async () => {
  const cases: [unknown[], string][] = [
    [["v1.9.0", "v1.10.0-rc.2", "v1.10.0"], "v1.10.0"],
    [["preview-2026-03-01", "preview-2026-12-01"], "preview-2026-12-01"],
    [[{ id: "a", version: "2.0.0", timestamp: 1700000000 },
      { id: "b", version: "2.0.0", timestamp: "2025-01-01T00:00:00Z" }], "b"],
    [["beta", "alpha"], "alpha"],
    [[{ id: "stable", latest: true }, "v99.0.0"], "stable"],
  ];
  for (const [entries, expected] of cases) {
    for (const engines of [entries, entries.toReversed()]) {
      const server = await new StudioApiClient({
        fetchImpl: makeStudioFetch({ ok: true }, { engines: { engines } }),
      }).discover();
      assert.equal(server.kind, "connected");
      assert.equal(server.engineUrl, `/engines/${expected}/`);
      const { engine } = autoWireStudioServer(EMPTY_INPUTS_STATE, { ...server, engineUrl: undefined });
      assert.equal(engine.kind, "url");
      assert.equal(engine.url, server.engineUrl);
    }
  }
});

test("discovery.ts persists ONLY origin:'user' overrides and never lets query/auto poison localStorage", () => {
  const store = new Map<string, string>();
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    configurable: true,
    writable: true,
  });

  try {
    const fromQuery = loadPersistedInputs("?engine=https://temp.example/wasm/&studio=http://127.0.0.1:8787");
    if (fromQuery.engine.kind === "url") assert.equal(fromQuery.engine.origin, "query");
    if (fromQuery.studioServer.kind === "connected") assert.equal(fromQuery.studioServer.origin, "query");
    savePersistedInputs(fromQuery);
    assert.equal(store.size, 0, "query overrides must never write to localStorage");
    assert.equal(loadPersistedInputs("?engine=javascript:alert(1)").engine.kind, "none");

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

    savePersistedInputs({
      ...EMPTY_INPUTS_STATE,
      engine: { kind: "url", url: "https://saved-user.example/wasm/", label: "saved-user", origin: "user" },
    });
    assert.equal(store.size, 1);

    savePersistedInputs(loadPersistedInputs("?engine=https://ephemeral.example/wasm/"));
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

test("preview mounts verified defaults, honors disabled IDs and gives local archives priority", async t => {
  const blob = new File([new Uint8Array(writeDeterministicZip({
    "mod.toml": new TextEncoder().encode('id = "language-test"'),
  }))], "renamed.pk4");
  const bytes = await blob.arrayBuffer();
  const sha = createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  const catalog = ["brightmaps", "language-test", "broken"].map(id => `
[[packs]]
id = "${id}"
name = "${id}"
url = "${id}.pk4"
default_enabled = true
bytes = ${blob.size}
sha256 = "${id === "broken" ? "0".repeat(64) : sha}"`).join("\n");
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return new Response(url.endsWith(".toml") ? "schema = 1\n" + catalog : bytes);
  });
  const preferred = new File([blob], "renamed.zip");
  const result = await previewPacks("https://example.org/catalog.toml",
    [makeLocalInputFile(preferred), makeLocalInputFile(blob)], false,
    parseModStateToml('[mods."language-test"]\nenabled = false'));
  assert.deepEqual(result.packs.map(p => [p.id, p.file.name, p.enabled]), [
    ["brightmaps", "brightmaps.zip", true], ["language-test", "renamed.zip", false],
  ]);
  assert.deepEqual(result.errors, ["broken unavailable"]);
  assert.ok(calls.every(url => url.startsWith("https://example.org/")));
});

test("replacing or disabling a pack invalidates reads even when its size stays the same", async () => {
  const pack = (value: string) => new File([value], "font.zip");
  const original = mergeModInputs([], [pack("a")]);
  const host = new ByteRangeStreamHost({ ...EMPTY_INPUTS_STATE, mods: original });
  const read = () => host.handleReadRange({
    type: "bof3:read-range", resource: "mod", requestId: "font", name: "font.zip", offset: 0, length: 1,
  });
  assert.equal(new TextDecoder().decode((await read()).buffer), "a");
  host.updateState({ ...EMPTY_INPUTS_STATE, mods: mergeModInputs(original, [pack("b")]) });
  assert.equal(new TextDecoder().decode((await read()).buffer), "b");
  host.updateState(EMPTY_INPUTS_STATE);
  assert.equal((await read()).ok, false);
});

test("modCatalog parses schema-1 catalog.toml, round-trips mod_state.toml, computes update status, and verifies SHA-256", async () => {
  const payload = new TextEncoder().encode("bof3-pack-bytes");
  const digest = createHash("sha256").update(payload).digest("hex");
  const parsed = parseModCatalogToml(
    `schema = 1\nversion = 1\n\n[[packs]]\nid = "widescreen-hud"\nname = "Widescreen HUD"\ndescription = "16:9 classic HUD pack"\nversion = "1.2.0"\ncategory = "ui"\ndefault_enabled = true\nurl = "widescreen-hud.pk4"\nsha256 = "${digest}"\nbytes = ${payload.byteLength}\n`,
    "https://github.com/raulcorreia7/bof3-mods/releases/latest/download/catalog.toml",
  );
  const pack = parsed.packs[0]!;
  assert.equal(pack.url, "https://github.com/raulcorreia7/bof3-mods/releases/latest/download/widescreen-hud.pk4");
  assert.equal(await verifySha256(payload, pack.sha256), true);
  assert.equal(await verifySha256(new Uint8Array([0]), pack.sha256), false);
  assert.equal(computeModInstallStatus(pack, undefined), "not-installed");
  assert.equal(computeModInstallStatus(pack, { id: pack.id, enabled: true, version: "1.1.0", sha256: "0".repeat(64) }), "update-available");
  assert.equal(computeModInstallStatus(pack, { id: pack.id, enabled: true, version: "1.2.0", sha256: digest }), "up-to-date");

  const roundTripped = parseModStateToml(
    serializeModStateToml({
      schema: 1,
      mods: { "widescreen-hud": { id: "widescreen-hud", enabled: false, version: "1.2.0", sha256: digest, filename: "widescreen-hud.pk4" } },
    }),
  );
  assert.equal(roundTripped.mods["widescreen-hud"]?.enabled, false);
  assert.equal(roundTripped.mods["widescreen-hud"]?.sha256, digest);
});

function localStudio(t: TestContext, origin = "http://127.0.0.1:8765") {
  for (const [key, value] of Object.entries({ location: new URL(origin), isSecureContext: true })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return origin;
}

test("URL validation, sources.toml, local folder scan, and Studio embed protocol enforce strict origin and lifecycle contracts", (t) => {
  localStudio(t);
  // 1. Runtime URL allowlist & sources.toml
  for (const ok of [
    "https://example.com/bof3-shell/",
    "http://127.0.0.1:8080/",
    "http://localhost:5173/",
    "http://[::1]:8765/",
    "http://192.168.100.30:8765/",
    "http://100.100.10.2:8765/",
    "http://bof3.ts.net:8765/",
  ]) {
    assert.equal(isValidRuntimeUrl(ok), true, `expected valid runtime URL: ${ok}`);
  }
  for (const bad of ["javascript:alert(1)", "http://insecure.example.com/shell.html", "http://example.com/"]) {
    assert.equal(isValidRuntimeUrl(bad), false, `expected rejected runtime URL: ${bad}`);
  }
  const toml = parseSourcesToml('engine_url = "http://127.0.0.1:8080/"\ndisc_url = "https://cdn.example.com/disc.bin"\ntotal_bytes = 681574400\n');
  assert.equal(toml.engineUrl, "http://127.0.0.1:8080/");
  assert.equal(toml.totalBytes, 681574400);

  // 2. Local folder scanner & deduplication
  const mkFile = (name: string, size: number): ByteSliceSource => ({
    name,
    size,
    slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
  });
  const scanned = scanLocalFolderFiles(
    [
      mkFile("Breath of Fire III (USA).cue", 256),
      mkFile("Breath of Fire III (USA) (Track 1).bin", 442_938_048),
      mkFile("tiny-helper.bin", 1024),
      mkFile("hd-sprites.pk4", 8_388_608),
      mkFile("hd-portraits.zip", 4_194_304),
      mkFile("slot1.mcr", 131_072),
      mkFile("backup.srm", 65_536),
      mkFile("index.html", 4096),
      mkFile("bof3.wasm", 3_145_728),
    ],
    { folderName: "bof3-game", createObjectUrl: (src) => `blob:local/${src.name}` },
  );
  assert.deepEqual(scanned.counts, { disc: 2, mods: 2, saves: 2, engine: 2 });
  assert.equal(scanned.engineEntryUrl, "blob:local/index.html");
  const wired = applyLocalFolderScan(EMPTY_INPUTS_STATE, scanned);
  assert.equal(hasLiveEngineReady(wired), true);
  const wiredTwice = applyLocalFolderScan(wired, scanned);
  assert.equal(wiredTwice.mods.length, 2);
  assert.equal(wiredTwice.saves.length, 2);

  // 3. Origin resolution, postLoadStateMessage strictness, reducer lifecycle, and embed protocol
  assert.equal(resolveRuntimeOrigin("http://127.0.0.1:8765/runtime/index.html", "https://previews.example.com/"), "http://127.0.0.1:8765");
  assert.equal(resolveRuntimeOrigin("/runtime/index.html", "https://previews.example.com/app/"), "https://previews.example.com");
  assert.equal(resolveRuntimeOrigin("blob:https://previews.example.com/550e8400"), "https://previews.example.com");
  assert.equal(resolveRuntimeOrigin("blob:null/550e8400"), null);
  assert.equal(resolveRuntimeOrigin("javascript:alert(1)"), null);
  assert.equal(isAllowedRuntimeOrigin("http://127.0.0.1:8765", "http://127.0.0.1:8765"), true);
  assert.equal(isAllowedRuntimeOrigin("https://evil.example", "http://127.0.0.1:8765"), false);
  assert.equal(isAllowedRuntimeOrigin("null", "null"), false);

  assert.throws(() => buildLoadStateMessage({ preset: "modern-hd", sliceId: "   ", stateUrl: "" }), /requires state, stateUrl, or sliceId/);
  const sent: { message: unknown; targetOrigin: string }[] = [];
  const fakeWindow = { postMessage(message: unknown, targetOrigin: string) { sent.push({ message: structuredClone(message), targetOrigin }); } };
  for (const badOrigin of ["*", "null", null, "http://127.0.0.1:8765/runtime/", "javascript:alert(1)"]) {
    assert.equal(postLoadStateMessage(fakeWindow, badOrigin, { sliceId: "track:water" }), null);
  }
  assert.equal(sent.length, 0);
  const dispatched = postLoadStateMessage(fakeWindow, "http://127.0.0.1:8765", {
    sliceId: "track:water",
    settings: new Proxy({ shadows: true }, {}),
    stateUrl: "http://127.0.0.1:8765/api/v1/slices/water/state",
  });
  assert.ok(dispatched);
  assert.equal(sent.length, 1);

  const ready = reduceLiveRuntimeMessage(INITIAL_LIVE_RUNTIME_STATE, { type: "bof3:ready", version: "1" });
  const mounted = reduceLiveRuntimeMessage(ready, { type: "bof3:mounted" });
  const loaded = reduceLiveRuntimeMessage(mounted, { type: "bof3:state-loaded", sliceId: "track:chrysm" });
  const switched = reduceLiveRuntimeMessage(loaded, { type: "bof3:state-unloaded", reason: "switch" });
  const errored = reduceLiveRuntimeMessage(loaded, { type: "bof3:error", message: "bad snapshot" });
  const recovered = reduceLiveRuntimeMessage(errored, { type: "bof3:state-loaded", sliceId: "spell:001-flare" });
  assert.equal(loaded.phase, "loaded");
  assert.equal(switched.loadedSliceId, null);
  assert.equal(errored.phase, "error");
  assert.equal(recovered.errorMessage, null);

  const fullLoadState: Bof3RuntimeMessage = buildLoadStateMessage({
    sliceId: "track:openbof3-v141/garr-angler-kyrie",
    area: 75,
    encounter: 36,
    spell: { id: "kyrie", abilityId: 105 },
    videoSettings: { widescreen: "16:9" },
  });
  assert.equal(fullLoadState.payload.area, 75);
  assert.deepEqual(fullLoadState.payload.spell, { id: "kyrie", abilityId: 105 });

  const viewportSrc = readFileSync(join(REPO_ROOT, "src/lib/components/studio/LiveEngineViewport.svelte"), "utf8");
  assert.doesNotMatch(viewportSrc, /\.postMessage\([^)]*["']\*["']/, "must never use wildcard '*' targetOrigin");
  assert.match(viewportSrc, /isAllowedRuntimeOrigin\(event\.origin/);
  assert.match(viewportSrc, /new MessageChannel\(\)/);
  assert.match(viewportSrc, /\[channel\.port2\]/);
  assert.match(viewportSrc, /postMountInputsIfReady/);
  assert.match(viewportSrc, /postLaunchSceneIfReady/);
  assert.match(viewportSrc, /streamHost\.updateState\(mountedInputs\)/);
  assert.doesNotMatch(viewportSrc, /bof3:stage-scene/, "must not send 4-message synchronous launch burst");
});

function createMockOpfsDir(name = "root"): OpfsDirectoryLike & {
  dirs: Map<string, ReturnType<typeof createMockOpfsDir>>;
  files: Map<string, Uint8Array>;
} {
  const dirs = new Map<string, ReturnType<typeof createMockOpfsDir>>();
  const files = new Map<string, Uint8Array>();

  const makeFileHandle = (fileName: string): OpfsFileHandleLike => ({
    kind: "file",
    name: fileName,
    async getFile(): Promise<File> {
      const bytes = files.get(fileName);
      if (!bytes) throw new Error(`Missing OPFS file: ${fileName}`);
      return new File([bytes.slice().buffer], fileName);
    },
    async createWritable() {
      const chunks: Uint8Array[] = [];
      return {
        async write(data: Uint8Array | ArrayBuffer | string | Blob) {
          if (typeof data === "string") {
            chunks.push(new TextEncoder().encode(data));
          } else if (data instanceof Uint8Array) {
            chunks.push(data.slice());
          } else if (data instanceof ArrayBuffer) {
            chunks.push(new Uint8Array(data).slice());
          } else {
            chunks.push(new Uint8Array(await data.arrayBuffer()));
          }
        },
        async close() {
          const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
          const merged = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) {
            merged.set(c, off);
            off += c.byteLength;
          }
          files.set(fileName, merged);
        },
      };
    },
  });

  return {
    name,
    dirs,
    files,
    async getDirectoryHandle(child: string, opts?: { create?: boolean }) {
      const existing = dirs.get(child);
      if (existing) return existing;
      if (!opts?.create) throw new DOMException(`Missing OPFS dir: ${child}`, "NotFoundError");
      const next = createMockOpfsDir(child);
      dirs.set(child, next);
      return next;
    },
    async getFileHandle(child: string, opts?: { create?: boolean }) {
      if (!files.has(child) && !opts?.create) throw new Error(`Missing OPFS file: ${child}`);
      if (!files.has(child)) files.set(child, new Uint8Array(0));
      return makeFileHandle(child);
    },
    async removeEntry(child: string) {
      dirs.delete(child);
      files.delete(child);
    },
  };
}

function createMockIdbFactory(): {
  idbFactory: IDBFactory;
  opened: Array<{ name: string; version?: number }>;
  stores: Map<string, Map<string, unknown>>;
} {
  const opened: Array<{ name: string; version?: number }> = [];
  const stores = new Map<string, Map<string, unknown>>();
  const idbFactory = {
    open(name: string, version?: number) {
      opened.push({ name, version });
      const req: Record<string, unknown> = {};
      const db = {
        objectStoreNames: {
          contains: (storeName: string) => stores.has(storeName),
        },
        createObjectStore(storeName: string) {
          if (!stores.has(storeName)) stores.set(storeName, new Map());
        },
        transaction(storeName: string) {
          const map = stores.get(storeName) ?? new Map<string, unknown>();
          stores.set(storeName, map);
          const tx: Record<string, unknown> = {};
          const finish = () => queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
          return Object.assign(tx, {
            objectStore() {
              return {
                put(value: unknown, key: string) {
                  map.set(key, value);
                  finish();
                },
                delete(key: string) {
                  map.delete(key);
                  finish();
                },
                get(key: string) {
                  const getReq: Record<string, unknown> = { result: map.get(key) };
                  queueMicrotask(() => (getReq.onsuccess as (() => void) | undefined)?.());
                  return getReq;
                },
              };
            },
          });
        },
      };
      req.result = db;
      queueMicrotask(() => {
        (req.onupgradeneeded as (() => void) | undefined)?.();
        (req.onsuccess as (() => void) | undefined)?.();
      });
      return req;
    },
  } as unknown as IDBFactory;
  return { idbFactory, opened, stores };
}

test("shared OPFS bof3-disc-cache/v1/manifest.json and IndexedDB bof3-web-handles persist, restore, and forget cleanly", async () => {
  assert.equal(HANDLE_DB_NAME, "bof3-web-handles");
  assert.equal(HANDLE_STORE_NAME, "folders");
  assert.equal(LAST_FOLDER_KEY, "last-disc-folder");
  assert.equal(LAST_FILES_KEY, "last-disc-files");

  assert.equal(sanitizeRelativePath("./disc\\track1.bin"), "disc/track1.bin");
  assert.equal(sanitizeRelativePath("../escape.bin"), null);
  assert.equal(
    selectPrimaryEntryPath([
      { path: "game.bin", size: 440_000_000 },
      { path: "game.cue", size: 256 },
    ]),
    "game.cue",
  );
  assert.equal(
    selectPrimaryEntryPath([
      { path: "tiny.bin", size: 1024 },
      { path: "disc.bin", size: 440_000_000 },
    ]),
    "disc.bin",
  );

  // 1. Save & reload OPFS bof3-disc-cache/v1/manifest.json (kind: "image")
  const opfsRoot = createMockOpfsDir();
  const { idbFactory, opened, stores } = createMockIdbFactory();
  const cueBytes = new TextEncoder().encode('FILE "bof3.bin" BINARY\n');
  const binBytes = new Uint8Array([0x00, 0xff, 0xff, 0xff, 0x42, 0x4f, 0x46, 0x33]);
  const makeSrc = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.byteLength,
    slice: (s = 0, e = bytes.byteLength) => ({
      arrayBuffer: async () => bytes.slice(s, e).buffer,
    }),
  });

  const savedManifest = await saveOpfsDiscCache({
    name: "bof3.cue",
    kind: "image",
    files: [
      { path: "bof3.cue", source: makeSrc("bof3.cue", cueBytes) },
      { path: "bof3.bin", source: makeSrc("bof3.bin", binBytes) },
      { path: "../evil.bin", source: makeSrc("evil.bin", binBytes) },
    ],
    opfsRoot,
  });
  assert.ok(savedManifest);
  assert.equal(savedManifest.version, 1);
  assert.equal(savedManifest.kind, "image");
  assert.equal(savedManifest.entryPath, "bof3.cue");
  assert.equal(savedManifest.totalBytes, cueBytes.byteLength + binBytes.byteLength);
  assert.deepEqual(savedManifest.files, [
    { path: "bof3.cue", size: cueBytes.byteLength },
    { path: "bof3.bin", size: binBytes.byteLength },
  ]);

  assert.equal(OPFS_CACHE_FILES_DIR, "files");
  const v1DirNode = opfsRoot.dirs.get("bof3-disc-cache")?.dirs.get("v1");
  const rawManifestBytes = v1DirNode?.files.get("manifest.json");
  assert.ok(rawManifestBytes, "manifest must live at bof3-disc-cache/v1/manifest.json");
  const storedBinBytes = v1DirNode?.dirs.get("files")?.files.get("bof3.bin");
  assert.ok(storedBinBytes, "payload must live under bof3-disc-cache/v1/files/<path>");
  assert.deepEqual(Array.from(storedBinBytes), Array.from(binBytes));
  const parsedDisk = await readOpfsDiscManifest({ opfsRoot });
  assert.deepEqual(parsedDisk, savedManifest);

  const loaded = await loadOpfsDiscCache({ opfsRoot });
  assert.ok(loaded);
  assert.equal(loaded.files.length, 2);
  assert.deepEqual(Array.from(new Uint8Array(await loaded.files[1]!.arrayBuffer())), Array.from(binBytes));

  // Cross-reader: Enhanced v1/files/<path> layout AND legacy flat v1/<path> layout both restore exact bytes
  const enhancedPayload = new Uint8Array([0x50, 0x53, 0x58, 0x31, 0xaa, 0xbb, 0xcc, 0xdd]);
  const crossRoot = createMockOpfsDir();
  const crossV1 = await (await crossRoot.getDirectoryHandle("bof3-disc-cache", { create: true })).getDirectoryHandle("v1", { create: true });
  const crossFiles = await crossV1.getDirectoryHandle("files", { create: true });
  const efh = await crossFiles.getFileHandle("enhanced-disc.bin", { create: true });
  const efw = await efh.createWritable();
  await efw.write(enhancedPayload);
  await efw.close();
  const emh = await crossV1.getFileHandle("manifest.json", { create: true });
  const emw = await emh.createWritable();
  await emw.write(
    JSON.stringify({
      version: 1,
      name: "enhanced-disc.bin",
      kind: "image",
      entryPath: "enhanced-disc.bin",
      totalBytes: enhancedPayload.byteLength,
      savedAt: 1700000000000,
      files: [{ path: "enhanced-disc.bin", size: enhancedPayload.byteLength }],
    }),
  );
  await emw.close();
  const crossRestored = await restorePersistedDiscCache({ opfsRoot: crossRoot, idbFactory });
  assert.equal(crossRestored.source, "opfs");
  if (crossRestored.source === "opfs") {
    assert.deepEqual(Array.from(new Uint8Array(await crossRestored.files[0]!.arrayBuffer())), Array.from(enhancedPayload));
  }

  // Backward-compatible read of flat v1/<path> layout
  const flatRoot = createMockOpfsDir();
  const flatV1 = await (await flatRoot.getDirectoryHandle("bof3-disc-cache", { create: true })).getDirectoryHandle("v1", { create: true });
  const ffh = await flatV1.getFileHandle("legacy-disc.bin", { create: true });
  const ffw = await ffh.createWritable();
  await ffw.write(enhancedPayload);
  await ffw.close();
  const fmh = await flatV1.getFileHandle("manifest.json", { create: true });
  const fmw = await fmh.createWritable();
  await fmw.write(
    JSON.stringify({
      version: 1,
      name: "legacy-disc.bin",
      kind: "image",
      entryPath: "legacy-disc.bin",
      totalBytes: enhancedPayload.byteLength,
      savedAt: 1700000000000,
      files: [{ path: "legacy-disc.bin", size: enhancedPayload.byteLength }],
    }),
  );
  await fmw.close();
  const flatLoaded = await loadOpfsDiscCache({ opfsRoot: flatRoot });
  assert.ok(flatLoaded);
  assert.deepEqual(Array.from(new Uint8Array(await flatLoaded.files[0]!.arrayBuffer())), Array.from(enhancedPayload));

  await flatV1.getDirectoryHandle(OPFS_CACHE_FILES_DIR, { create: true });
  assert.equal(await loadOpfsDiscCache({ opfsRoot: flatRoot }), null);

  // Incomplete cache (manifest without payload) must return null (zero false-positive Cached badge)
  const brokenRoot = createMockOpfsDir();
  const brokenV1 = await (await brokenRoot.getDirectoryHandle("bof3-disc-cache", { create: true })).getDirectoryHandle("v1", { create: true });
  const bmh = await brokenV1.getFileHandle("manifest.json", { create: true });
  const bmw = await bmh.createWritable();
  await bmw.write(
    JSON.stringify({
      version: 1,
      name: "missing.bin",
      kind: "image",
      entryPath: "missing.bin",
      totalBytes: 8,
      savedAt: 1700000000000,
      files: [{ path: "missing.bin", size: 8 }],
    }),
  );
  await bmw.close();
  assert.equal(await loadOpfsDiscCache({ opfsRoot: brokenRoot }), null);

  // buildMountInputsMessage forwards optional opfsCache metadata
  const discWithOpfs = attachDiscFiles(loaded.files, toOpfsCacheMeta(savedManifest));
  const mountMsg = buildMountInputsMessage({ ...EMPTY_INPUTS_STATE, disc: discWithOpfs });
  assert.equal(mountMsg.disc.kind, "local");
  if (mountMsg.disc.kind === "local") {
    assert.equal(mountMsg.disc.opfsCache?.namespace, "bof3-disc-cache/v1");
    assert.equal(mountMsg.disc.opfsCache?.entryPath, "bof3.cue");
  }

  // 2. IndexedDB bof3-web-handles (version 1, store "folders") saves folder & file handles
  let dirPerm: PermissionState = "prompt";
  const fakeDirHandle: WritableDirectoryHandle = {
    name: "bof3-game",
    async queryPermission() {
      return dirPerm;
    },
    async getDirectoryHandle() {
      throw new Error("none");
    },
    async getFileHandle() {
      throw new Error("none");
    },
    async *values() {
      yield {
        kind: "file" as const,
        name: "disc.bin",
        async getFile() {
          return new File([binBytes], "disc.bin");
        },
      };
    },
  };
  let filePerm: PermissionState = "prompt";
  const fakeFileHandle: ReadableFileHandle = {
    kind: "file",
    name: "bof3.bin",
    async queryPermission() {
      return filePerm;
    },
    async getFile() {
      return new File([binBytes], "bof3.bin");
    },
  };

  assert.equal(await saveDirectoryHandle(fakeDirHandle, { idbFactory }), true);
  assert.equal(await saveFileHandles([fakeFileHandle], { idbFactory }), true);
  assert.ok(opened.every((o) => o.name === "bof3-web-handles" && o.version === 1));
  assert.ok(stores.get("folders")?.has("last-disc-folder"));
  assert.ok(stores.get("folders")?.has("last-disc-files"));
  assert.equal((await loadSavedFolderRecord({ idbFactory }))?.name, "bof3-game");
  assert.equal((await loadFileHandles({ idbFactory }))?.handles.length, 1);

  // 3. restorePersistedDiscCache prioritizes OPFS (zero prompt) -> granted handle -> prompt
  const fromOpfs = await restorePersistedDiscCache({ opfsRoot, idbFactory });
  assert.equal(fromOpfs.source, "opfs");

  await clearOpfsDiscCache({ opfsRoot });
  assert.equal(await readOpfsDiscManifest({ opfsRoot }), null);

  const needsPrompt = await restorePersistedDiscCache({ opfsRoot, idbFactory });
  assert.equal(needsPrompt.source, "prompt");

  dirPerm = "granted";
  const fromDir = await restorePersistedDiscCache({ opfsRoot, idbFactory });
  assert.equal(fromDir.source, "handle-folder");

  dirPerm = "prompt";
  filePerm = "granted";
  const fromFiles = await restorePersistedDiscCache({ opfsRoot, idbFactory });
  assert.equal(fromFiles.source, "handle-files");

  // 4. Folder cache filtering skips non-game files and clearAllPersistedDiscCaches wipes everything
  const filtered = selectCacheableFolderFiles([
    { path: "disc/bof3.bin", source: makeSrc("bof3.bin", binBytes) },
    { path: "mods/mod_state.toml", source: makeSrc("mod_state.toml", cueBytes) },
    { path: "notes/readme.txt", source: makeSrc("readme.txt", cueBytes) },
  ]);
  assert.deepEqual(filtered.map((f) => f.path), ["disc/bof3.bin", "mods/mod_state.toml"]);

  await clearAllPersistedDiscCaches({ opfsRoot, idbFactory });
  assert.equal((await restorePersistedDiscCache({ opfsRoot, idbFactory })).source, "none");
});

test("Studio authorizes explicit same-origin runtime selection and rejects untrusted links", (t) => {
  const origin = localStudio(t, "https://studio.example.com");
  const remote = "https://external.example.com";
  const engine = { kind: "url", url: "/runtime", label: "OpenBOF" } as const;
  assert.equal(trustedRuntimeOrigin({ ...EMPTY_INPUTS_STATE, engine: { ...engine, origin: "query" } }), null);
  assert.equal(trustedRuntimeOrigin({ ...EMPTY_INPUTS_STATE, engine: { ...engine, origin: "user" } }), origin);
  assert.equal(trustedRuntimeOrigin({ ...EMPTY_INPUTS_STATE, engine: { ...engine, url: remote, origin: "user" } }), null);

  const hosted = {
    ...EMPTY_INPUTS_STATE,
    engine: { ...engine, origin: "query" },
    studioServer: { kind: "connected", url: origin, engineUrl: "/runtime", hasDisc: true, autoDetected: true, label: "Studio" },
  } as const;
  assert.equal(trustedRuntimeOrigin(hosted), origin);
  assert.equal(trustedRuntimeOrigin({ ...hosted, engine: { ...hosted.engine, url: "/other" } }), null);
  assert.equal(trustedRuntimeOrigin({ ...hosted, studioServer: { ...hosted.studioServer, url: remote } }), null);
});

test("direct image mounting requires a same-origin opt-in and one local BIN or ISO Blob", async (t) => {
  const origin = localStudio(t);
  const remote = "http://localhost:8765";
  const image = new File(["data"], "disc.BIN");
  const cue = new File(["cue"], "disc.cue");
  const iso = new File(["disc"], "disc.iso");
  const inputs = (...files: File[]) => ({ ...EMPTY_INPUTS_STATE, disc: attachDiscFiles(files) });
  const ready = reduceLiveRuntimeMessage(INITIAL_LIVE_RUNTIME_STATE, {
    type: "bof3:ready", discImage: true, preview: true, live: true,
  });
  const sent: unknown[] = [];
  const target = { postMessage(message: unknown) { sent.push(structuredClone(message)); } };
  assert.equal(postMountInputsIfReady(target, remote, ready, inputs(image)), null);
  assert.equal(postMountInputsIfReady(target, origin, ready, inputs(cue)), null);
  assert.equal(postMountInputsIfReady(target, origin, ready, inputs(image, iso)), null);
  assert.equal(postMountInputsIfReady(target, origin, ready, inputs(image), { live: true }), null);
  assert.equal(sent.length, 0);
  assert.equal(postMountInputsIfReady(target, origin, ready, inputs(image, cue))?.discImage, image);
  assert.equal(await (sent[0] as { discImage: Blob }).discImage.text(), "data");
  assert.equal(postMountInputsIfReady(target, origin, ready, inputs(iso))?.discImage, iso);
  const legacy = reduceLiveRuntimeMessage(INITIAL_LIVE_RUNTIME_STATE, { type: "bof3:ready" });
  assert.equal(postMountInputsIfReady(target, origin, legacy, inputs(image))?.discImage, undefined);

  const receipt = { type: "bof3:mounted", mounted: 1, discImage: true } as const;
  assert.equal(reduceLiveRuntimeMessage(ready, receipt).inputsMounted, false);
  assert.equal(reduceLiveRuntimeMessage(ready, { ...receipt, fallback: true }).inputsMounted, false);
  const mounted = reduceLiveRuntimeMessage(ready, { ...receipt, fallback: false });
  assert.equal(mounted.inputsMounted, true);
  assert.equal(mounted.discImageMounted, true);
  assert.equal(postMountInputsIfReady(target, origin, { ...mounted, liveSupported: false }, inputs(image), { live: true }), null);
  assert.equal(postMountInputsIfReady(target, origin, mounted, inputs(image), { live: true })?.live, true);
  const live = reduceLiveRuntimeMessage(mounted, { ...receipt, fallback: false, live: true });
  const status = { type: "bof3:live-state", ok: true, phase: "Field", backend: "gpu", running: true, ticks: 25 } as const;
  assert.equal(reduceLiveRuntimeMessage(mounted, status).player, undefined);
  const playing = reduceLiveRuntimeMessage(live, status);
  assert.equal(playing.player?.ticks, 25);
  const stopped = reduceLiveRuntimeMessage(playing, { type: "bof3:live-state", ok: false, terminated: true, error: "Stopped" });
  assert.equal(stopped.inputsMounted, false);
  assert.equal(stopped.player, undefined);
});

test("preview examples fit the runtime budget and invalid commands never reach the player", () => {
  for (const example of Object.values(PREVIEW_EXAMPLES)) {
    assert.deepEqual(parsePreviewScript(JSON.stringify(example)).steps, example);
  }
  assert.ok(parsePreviewScript("[").error);
  assert.ok(parsePreviewScript(" ".repeat(131073)).error);
  assert.equal(validatePreviewSteps([{ ticks: 7200, input: 0xffffffff }]).ticks, 7200);
  for (const steps of [
    [], [{ ticks: 0 }], [{ ticks: 1.5 }], [{ ticks: 10, input: -1 }], [{ ticks: 1, input: 2 ** 32 }],
    [{ ticks: 7200 }, { ticks: 1 }], [{ command: "shutdown" }], Array(65).fill({ command: "status" }),
    [{ ticks: 1, command: "status" }], [{ command: "status; warp 1" }], Array(513).fill({ ticks: 1 }),
  ]) assert.ok(validatePreviewSteps(steps).error);
});

test("OPFS cached disc and scene launch never push into embedded WASM iframe before bof3:ready -> bof3:mounted handshake", (t) => {
  const cachedInputs: StudioInputsState = {
    ...EMPTY_INPUTS_STATE,
    disc: attachDiscFiles(
      [
        {
          name: "bof3.bin",
          size: 4096,
          slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
        },
      ],
      new Proxy({
        namespace: "bof3-disc-cache/v1",
        name: "bof3.bin",
        kind: "image",
        entryPath: "bof3.bin",
        totalBytes: 4096,
        savedAt: 1700000000000,
      } as const, {}),
    ),
  };
  const stage: Bof3StageScenePayload = {
    kind: "track",
    project: "enhanced",
    id: "boss-shadows-fix/gaist",
    title: "Gaist",
    area: "fight_035",
    preset: "diorama",
    renderer: "vulkan",
    videoSettings: new Proxy({ soft_shadows: 2 }, {}),
    cli: "bof3-enhanced --preset modern-hd",
    toml: "[video]\nsoft_shadows = 2\n",
  };

  const sent: Array<{ message: unknown; targetOrigin: string }> = [];
  const fakeWindow = {
    postMessage(message: unknown, targetOrigin: string) {
      sent.push({ message: structuredClone(message), targetOrigin });
    },
  };
  const origin = localStudio(t);

  // 1. Before bof3:ready (Emscripten Module.onRuntimeInitialized not fired yet): 0 messages allowed
  assert.equal(canMountRuntimeInputs(INITIAL_LIVE_RUNTIME_STATE), false);
  assert.equal(canDispatchRuntimeScene(INITIAL_LIVE_RUNTIME_STATE), false);
  assert.equal(postMountInputsIfReady(fakeWindow, origin, INITIAL_LIVE_RUNTIME_STATE, cachedInputs), null);
  assert.equal(postLaunchSceneIfReady(fakeWindow, origin, INITIAL_LIVE_RUNTIME_STATE, stage), null);
  assert.equal(sent.length, 0, "must never push cached OPFS disc or launch before bof3:ready");

  // 2. After bof3:ready, before bof3:mounted: mount-inputs allowed, scene launch STILL blocked
  const readyState = reduceLiveRuntimeMessage(INITIAL_LIVE_RUNTIME_STATE, { type: "bof3:ready", version: "1" });
  assert.equal(canMountRuntimeInputs(readyState), true);
  assert.equal(canDispatchRuntimeScene(readyState), false);
  assert.equal(postLaunchSceneIfReady(fakeWindow, origin, readyState, stage), null);
  assert.equal(sent.length, 0, "must never dispatch scene launch before bof3:mounted");

  // Wildcard/null origins always rejected even when ready
  assert.equal(postMountInputsIfReady(fakeWindow, "*", readyState, cachedInputs), null);
  assert.equal(postMountInputsIfReady(fakeWindow, "null", readyState, cachedInputs), null);
  assert.equal(sent.length, 0);

  const mountedMsg = postMountInputsIfReady(fakeWindow, origin, readyState, cachedInputs);
  assert.ok(mountedMsg);
  assert.equal(mountedMsg.type, "bof3:mount-inputs");
  assert.equal(mountedMsg.disc.kind, "local");
  if (mountedMsg.disc.kind === "local") {
    assert.equal(mountedMsg.disc.opfsCache?.namespace, "bof3-disc-cache/v1");
  }
  assert.equal(sent.length, 1);

  // 3. After bof3:mounted: scene launch dispatches cleanly
  const mountedState = reduceLiveRuntimeMessage(readyState, { type: "bof3:mounted" });
  assert.equal(canDispatchRuntimeScene(mountedState), true);
  const launched = postLaunchSceneIfReady(fakeWindow, origin, mountedState, stage);
  assert.ok(launched);
  assert.equal(launched.type, "bof3:play-slice");
  assert.equal(sent.length, 2);

  // 4. After engine switch resets state back to INITIAL_LIVE_RUNTIME_STATE: both gates re-lock
  assert.equal(postMountInputsIfReady(fakeWindow, origin, INITIAL_LIVE_RUNTIME_STATE, cachedInputs), null);
  assert.equal(postLaunchSceneIfReady(fakeWindow, origin, INITIAL_LIVE_RUNTIME_STATE, stage), null);
  assert.equal(sent.length, 2);

  const replay = { steps: [{ ticks: 15 }, { command: "status" }], requestId: "test" };
  const supported = { ...mountedState, previewSupported: true, discImageMounted: true };
  for (const state of [mountedState, { ...supported, liveMounted: true }]) {
    assert.equal(postLaunchSceneIfReady(fakeWindow, origin, state, stage, undefined, replay), null);
  }
  assert.equal(postLaunchSceneIfReady(fakeWindow, "*", supported, stage, undefined, replay), null);
  assert.equal(postLaunchSceneIfReady(fakeWindow, origin, supported, stage), null);
  assert.equal(postLaunchSceneIfReady(fakeWindow, "http://localhost:8765", supported, stage, undefined, replay), null);
  for (const ticks of [0, 1.5, 7201]) {
    assert.equal(postLaunchSceneIfReady(fakeWindow, origin, supported, stage, undefined, { ...replay, steps: [{ ticks }] }), null);
  }
  assert.equal(sent.length, 2);
  const preview = postLaunchSceneIfReady(fakeWindow, origin, supported, { ...stage, aspect: "off" }, undefined, replay);
  assert.ok(preview?.type === "bof3:preview");
  assert.deepEqual(preview.payload, { ...replay, paused: true, preset: stage.preset, aspect: "4:3" });
  const result = {
    type: "bof3:preview", ok: true, requestId: "test", paused: true, ticks: 15, digest: "a".repeat(64),
    phase: "Field", fallback: false, preset: stage.preset, aspect: "4:3", settingsApplied: true,
    viewportWidth: 640, viewportHeight: 480, results: [{ command: "status", message: "area=24" }],
  } as const;
  assert.equal(describePreviewReply(preview, { ...result, requestId: "old" }), null);
  assert.match(describePreviewReply(preview, result)!, /area=24.*tick 15.*640×480/);
  const rendered = {
    ...result, presetApplied: true, aspectApplied: true, renderMode: "modern", backend: "webgl2",
    contentWidth: 480, contentHeight: 360, local_lighting: "mesh_diffuse", local_lighting_revision: "v2",
    local_shadow_maps: false, local_light_limit: 8, local_lights_active: 3, local_lights_submitted: 5,
  } as const;
  assert.match(describePreviewReply(preview, rendered)!, /480×360 content.*webgl2.*3\/8 active lights.*No local shadow maps/);
  assert.match(describePreviewReply(preview, { ...rendered, aspectApplied: false, aspect: "16:9" })!, /4:3 unsupported.*16:9/);
  assert.match(describePreviewReply(preview, { ...result, ticks: 16 })!, /failed/);
  assert.match(describePreviewReply(preview, { ...result, digest: "invalid" })!, /failed/);
  assert.match(describePreviewReply(preview, {
    type: "bof3:preview", requestId: "test", ok: false, failedStep: 1, error: "invalid command",
  })!, /step 2/);

  // 5. LiveEngineViewport.svelte enforces the readiness gate and resets handshake on iframeSrc change
  const viewportSrc = readFileSync(join(REPO_ROOT, "src/lib/components/studio/LiveEngineViewport.svelte"), "utf8");
  assert.match(viewportSrc, /canMountRuntimeInputs\(runtimeState\)/);
  assert.match(viewportSrc, /canDispatchRuntimeScene\(runtimeState\)/);
  assert.match(viewportSrc, /void iframeSrc;[\s\S]*runtimeState\s*=\s*\{\s*\.\.\.INITIAL_LIVE_RUNTIME_STATE\s*\}/);
});
