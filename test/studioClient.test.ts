import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeB3frPacket } from "../src/lib/studio/b3fr.ts";
import {
  computeModInstallStatus,
  parseModCatalogToml,
  parseModStateToml,
  serializeModStateToml,
  verifySha256,
} from "../src/lib/studio/modCatalog.ts";
import {
  applyLocalFolderScan,
  attachDiscFiles,
  autoWireStudioServer,
  BOF3_EMBED_PROTOCOL_MESSAGES,
  type Bof3RuntimeMessage,
  type Bof3StageScenePayload,
  buildLaunchSceneMessage,
  buildLoadStateMessage,
  buildMountInputsMessage,
  buildPlaySlicePayload,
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
  savePersistedInputs,
  scanLocalFolderFiles,
  StudioApiClient,
  type StudioInputsState,
} from "../src/lib/studioInputs.ts";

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

test("discoverStudioServer and launch gating respect health.disc, health.mods, health.slices, and /engines/latest/", async () => {
  // 1. Sliceless, discless server: zero /runtime/ fallback, not Ready, skips /disc/info and /mods/list
  const noDiscSeen: string[] = [];
  const noDisc = await discoverStudioServer("http://127.0.0.1:8765", {
    autoDetected: true,
    fetchImpl: makeStudioFetch({ ok: true, disc: false, slices: false, studio: false }, { seen: noDiscSeen }),
  });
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
  await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeStudioFetch({ ok: true, mods: false, studio: true }, { seen: modsFalseSeen }),
  });
  assert.equal(modsFalseSeen.some((u) => u.endsWith("/api/v1/mods/list")), false);

  const legacySeen: string[] = [];
  const legacyServer = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeStudioFetch(
      { ok: true, studio: true },
      { mods: { packs: [{ id: "hd-ui", name: "hd-ui.pk4" }] }, seen: legacySeen },
    ),
  });
  assert.equal(legacySeen.some((u) => u.endsWith("/api/v1/mods/list")), true);
  if (legacyServer.kind === "connected") {
    assert.equal(legacyServer.hasMods, true);
    assert.equal(legacyServer.serverMods?.length, 1);
  }

  // 2. Full 4-endpoint auto-discovery + autoWireStudioServer + bare dir & /engines/latest/ normalization
  const fullSeen: string[] = [];
  const full = await discoverStudioServer("http://192.168.100.30:8765", {
    autoDetected: true,
    fetchImpl: makeStudioFetch(
      { ok: true, disc: true, mods: true, slices: false },
      {
        discInfo: { serial: "SLUS-00422", total_bytes: 442938048, sector_size: 2352 },
        engines: { engines: [{ id: "bof3-enhanced", shell: "enhanced/index.html" }] },
        mods: { packs: [{ id: "wave4", name: "wave4.pk4", size: 4096 }] },
        seen: fullSeen,
      },
    ),
  });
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

  const sliceServer = await probeStudioServer("http://127.0.0.1:8765", {
    autoDetected: false,
    fetchImpl: async () => jsonResponse({ ok: true, disc: true, slices: true, engine_url: "/engines/latest/" }),
  });
  const sliceMsg = buildLaunchSceneMessage(stage, sliceServer);
  assert.equal(sliceMsg.type, "bof3:load-state");
  assert.equal(sliceMsg.payload.sliceId, "track:boss-shadows-fix/gaist");
  assert.equal(sliceMsg.payload.stateUrl, "http://127.0.0.1:8765/api/v1/slices/track%3Aboss-shadows-fix%2Fgaist/state");

  // 3. Static 404 stops at 1 request; bare engine IDs & /engines/latest/ resolve cleanly
  const offlineCalls: string[] = [];
  const staticHost = await discoverStudioServer("", {
    fetchImpl: (async (url) => {
      offlineCalls.push(String(url));
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch,
  });
  assert.equal(staticHost.kind, "none");
  assert.deepEqual(offlineCalls, ["/api/v1/health"]);

  const bareEngine = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeStudioFetch({ ok: true, disc: false }, { engines: { engines: ["bof3-enhanced"] } }),
  });
  if (bareEngine.kind === "connected") {
    assert.equal(bareEngine.engineUrl, "/engines/bof3-enhanced/");
    assert.equal(resolveStudioEmbedUrl(bareEngine.engineUrl), "/engines/bof3-enhanced/?embed=studio");
  }
  assert.equal(resolveStudioEmbedUrl("/engines/bof3-enhanced/?foo=1#top"), "/engines/bof3-enhanced/?foo=1&embed=studio#top");
  assert.equal(resolveStudioEmbedUrl("blob:https://example.test/1234"), "blob:https://example.test/1234");

  const latest = await discoverStudioServer("", {
    autoDetected: true,
    fetchImpl: makeStudioFetch(
      { ok: true, disc: false, default_engine: "bof3-enhanced", engine_url: "/engines/latest/" },
      { engines: { engines: ["alpha", "bof3-enhanced"], default: "bof3-enhanced", latest: "/engines/latest/" } },
    ),
  });
  const keepUser = autoWireStudioServer(
    {
      ...EMPTY_INPUTS_STATE,
      engine: { kind: "url", url: "https://custom.example/wasm/", label: "custom", origin: "user" },
    },
    latest,
  );
  if (keepUser.engine.kind === "url") assert.equal(keepUser.engine.url, "https://custom.example/wasm/");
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

test("URL validation, sources.toml, local folder scan, and Studio embed protocol enforce strict origin and lifecycle contracts", () => {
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

  // 3. Origin resolution, postLoadStateMessage strictness, reducer lifecycle, and 9/9 embed protocol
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
  const fakeWindow = { postMessage(message: unknown, targetOrigin: string) { sent.push({ message, targetOrigin }); } };
  for (const badOrigin of ["*", "null", null, "http://127.0.0.1:8765/runtime/", "javascript:alert(1)"]) {
    assert.equal(postLoadStateMessage(fakeWindow, badOrigin, { sliceId: "track:water" }), null);
  }
  assert.equal(sent.length, 0);
  const dispatched = postLoadStateMessage(fakeWindow, "http://127.0.0.1:8765", {
    sliceId: "track:water",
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

  assert.deepEqual(BOF3_EMBED_PROTOCOL_MESSAGES, [
    "bof3:ready",
    "bof3:mount-inputs",
    "bof3:stage-scene",
    "bof3:apply-settings",
    "bof3:read-range",
    "bof3:play-slice",
    "bof3:load-state",
    "bof3:unload-state",
    "bof3:telemetry",
  ]);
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
  assert.match(viewportSrc, /buildLaunchSceneMessage/);
  assert.match(viewportSrc, /streamHost\.updateState\(inputs\)/);
  assert.doesNotMatch(viewportSrc, /bof3:stage-scene/, "must not send 4-message synchronous launch burst");
});
