import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { EditorWorkspaceClient } from "../src/lib/studio/workspaces/editorClient.ts";
import {
  extractTierAndRelPath,
  hasPipelineCapability,
  PipelineReviewClient,
} from "../src/lib/studio/workspaces/pipelineClient.ts";
import {
  ENGINE_EDITOR_ABI_VERSION,
  ENGINE_EDITOR_SYMBOLS,
} from "../src/lib/studio/workspaces/schema.ts";
import {
  bgr555ToRgb,
  recolorBgr555,
  WasmCookClient,
  type StudioWasmCookExports,
} from "../src/lib/studio/workspaces/wasmCookClient.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Engine Editor ABI v1 exports all 30 canonical engine_editor_* symbols", () => {
  assert.equal(ENGINE_EDITOR_ABI_VERSION, 1);
  assert.equal(ENGINE_EDITOR_SYMBOLS.length, 30);
  assert.equal(new Set(ENGINE_EDITOR_SYMBOLS).size, 30);
  assert.ok(ENGINE_EDITOR_SYMBOLS.includes("engine_editor_create_standalone"));
  assert.ok(ENGINE_EDITOR_SYMBOLS.includes("engine_editor_list_prototypes_json"));
  assert.ok(ENGINE_EDITOR_SYMBOLS.includes("engine_editor_luau_eval"));
  assert.ok(ENGINE_EDITOR_SYMBOLS.includes("engine_editor_cook_recook"));
});

test("EditorWorkspaceClient exercises PIE, entities, undo/redo, Luau, asset reload, and Mod Store", async () => {
  const seen: Array<{ method: string; url: string; body?: string }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : undefined;
    seen.push({ method, url, body });

    if (url.endsWith("/api/v1/studio/engine/status")) {
      return jsonResponse({
        backend: "dynamic_ffi",
        mode: "playing",
        time_scale: 1,
        metrics: {
          frame_index: 42,
          frame_time_ms: 16.6,
          fps: 60,
          draw_calls: 12,
          entity_count: 3,
          heap_bytes: 1024,
          hot_reload_count: 1,
        },
        capabilities: { live_edit: { reload_asset: true }, runtime_control: { exec_script: true } },
      });
    }
    if (url.endsWith("/api/v1/studio/engine/entities")) {
      return jsonResponse([{ id: 2, name: "Hero", kind: "player" }]);
    }
    if (url.includes("/api/v1/studio/engine/entity?id=2")) {
      return jsonResponse({ id: 2, name: "Hero", hp: 100 });
    }
    if (url.endsWith("/api/v1/studio/history")) {
      return jsonResponse({ dirty: true, undo: ["Patch entity"], redo: [] });
    }
    if (url.endsWith("/api/v1/studio/luau/validate")) {
      return jsonResponse({ valid: true, warnings: [] });
    }
    if (url.endsWith("/api/v1/mods/catalog")) {
      return jsonResponse({
        schema: 1,
        version: 1,
        packs: [
          {
            id: "bof3.enhanced_modern",
            name: "Enhanced Modern",
            description: "Modern rules",
            version: "1.0.0",
            category: "gameplay",
            min_engine_version: "1.0.0",
            default_enabled: false,
            restart_required: false,
            tags: ["rules"],
            url: "enhanced_modern",
            sha256: "abc",
            bytes: 1024,
            installed: true,
            enabled: false,
          },
        ],
      });
    }
    return jsonResponse({ ok: true, id: 5, reply: "ok" });
  };

  const client = new EditorWorkspaceClient({ baseUrl: "http://127.0.0.1:8765/", fetchImpl });
  const status = await client.getEngineStatus();
  assert.equal(status?.metrics.frame_index, 42);

  const entities = await client.listEntities();
  assert.equal(entities.length, 1);
  assert.equal(entities[0]?.name, "Hero");

  const ent = await client.getEntity(2);
  assert.equal(ent?.hp, 100);

  await client.setEngineMode("step");
  await client.setTimeScale(2);
  await client.setComponent(2, "Transform", '{"position":[1,2,3]}');
  await client.reloadAsset("media/materials/render.toml");
  const valid = await client.validateLuau("--!strict\nreturn 1\n");
  assert.equal(valid?.valid, true);
  await client.execScript("--!strict\nreturn 1\n");
  await client.execCommand("reload");
  const hist = await client.getHistory();
  assert.equal(hist?.undo.length, 1);
  await client.undo();
  await client.redo();

  const cat = await client.getModCatalog();
  assert.equal(cat?.packs[0]?.id, "bof3.enhanced_modern");
  const inst = await client.installMod({ id: "bof3.enhanced_modern", enabled: true });
  assert.equal(inst?.ok, true);

  assert.ok(seen.some((r) => r.method === "POST" && r.url.endsWith("/api/v1/studio/engine/component")));
  assert.ok(seen.some((r) => r.method === "POST" && r.url.endsWith("/api/v1/studio/engine/reload-asset")));
  assert.ok(seen.some((r) => r.method === "POST" && r.url.endsWith("/api/v1/mods/install")));
});

test("WasmCookClient cooks deterministic .pk4 and BGR555 CLUT .zip in fallback and WASM ABI modes", () => {
  // Verify PS1 BGR555 STP bit-15 semantics
  assert.deepEqual(bgr555ToRgb(0x001f), [255, 0, 0]);
  assert.equal(recolorBgr555(0, [0, 0, 0]), 0);
  assert.equal(recolorBgr555(0x001f, [0, 0, 0]), 0x8000);
  assert.equal(recolorBgr555(0x801f, [255, 0, 0], 0), 0);

  const fallback = new WasmCookClient();
  const gd = fallback.cookGameDataPk4({
    id: "bof3.test",
    name: "Test Balance",
    changes: [
      { table: "items", id: 0, fields: { price: 15 } },
      { table: "enemies", id: 1, area: 3, fields: { hp: 200 } },
    ],
  });
  assert.equal(gd.backend, "ts-fallback");
  assert.equal(gd.filename, "game-data.pk4");
  assert.equal(gd.bytes[0], 0x50);
  assert.equal(gd.bytes[1], 0x4b);
  const gdText = new TextDecoder().decode(gd.bytes);
  assert.ok(gdText.includes('data.patch("items",0,{price=15})'));
  assert.ok(gdText.includes('mod.on("area.enter",function(area)'));

  const pal = fallback.cookPaletteClutZip({
    id: "ryu_slot0",
    name: "Ryu Crimson",
    words: Array.from({ length: 16 }, (_, i) => i),
    overrides: { "2": [0, 255, 0] },
  });
  assert.equal(pal.bytes[0], 0x50);
  assert.equal(pal.bytes[1], 0x4b);
  const palText = new TextDecoder().decode(pal.bytes);
  assert.ok(palText.includes("palettes/ryu_slot0.clut"));
  assert.ok(palText.includes("palettes/ryu_slot0.gpl"));

  // Verify WASM ABI marshaling path with mock WebAssembly linear memory
  const memory = new WebAssembly.Memory({ initial: 1 });
  let bump = 1024;
  let lastLen = 0;
  const mockPayload = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xaa, 0xbb]);
  const writeMock = (): number => {
    const ptr = bump;
    bump += mockPayload.length;
    new Uint8Array(memory.buffer, ptr, mockPayload.length).set(mockPayload);
    lastLen = mockPayload.length;
    return ptr;
  };
  const mockWasm: StudioWasmCookExports = {
    memory,
    bof3_wasm_alloc: (len) => {
      const ptr = bump;
      bump += len;
      return ptr;
    },
    bof3_wasm_dealloc: () => {},
    bof3_wasm_last_len: () => lastLen,
    bof3_wasm_last_err_ptr: () => 0,
    bof3_wasm_last_err_len: () => 0,
    bof3_wasm_cook_game_data: writeMock,
    bof3_wasm_cook_texture_layer: writeMock,
    bof3_wasm_workspace_process_png: writeMock,
    bof3_wasm_workspace_export_zip: writeMock,
    bof3_wasm_cook_palette_zip: writeMock,
    bof3_wasm_cook_character_pack_zip: writeMock,
    bof3_wasm_mix_pk4: writeMock,
  };
  const wasmClient = new WasmCookClient(mockWasm);
  assert.equal(wasmClient.hasWasm, true);
  const out = wasmClient.cookGameDataPk4({
    id: "bof3.wasm",
    name: "WASM Pack",
    changes: [{ table: "items", id: 0, fields: { price: 10 } }],
  });
  assert.equal(out.backend, "wasm");
  assert.deepEqual(out.bytes, mockPayload);
});

test("PipelineReviewClient gates availability, fetches detail/peaks, and handles overrides", async () => {
  const unavailable = new PipelineReviewClient({
    baseUrl: "http://127.0.0.1:8765",
    fetchImpl: async () => new Response("Not Found", { status: 404 }),
  });
  assert.equal(await unavailable.probeIndex(), null);

  const seen: Array<{ method: string; url: string }> = [];
  const client = new PipelineReviewClient({
    baseUrl: "http://127.0.0.1:8765/",
    fetchImpl: async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      seen.push({ method, url });
      if (url.endsWith("/api/v1/remaster/index")) {
        return jsonResponse({
          summary: { tiers: 4, t1: 12, t2: 40, t3: 8, t4: { packs: 3, dashboard: 1 } },
          assets: [
            {
              id: "audio/bgm_01",
              group: "audio",
              category: "music",
              kind: "wav",
              title: "Cedar Woods",
            },
          ],
        });
      }
      if (url.endsWith("/api/v1/remaster/asset/audio/bgm_01")) {
        return jsonResponse({
          item: {
            id: "audio/bgm_01",
            group: "audio",
            category: "music",
            kind: "wav",
            title: "Cedar Woods",
          },
          files: [
            {
              role: "source",
              name: "bgm_01.wav",
              url: "/api/v1/remaster/file/t2/audio/bgm_01.wav",
              rel_path: "audio/bgm_01.wav",
              bytes: 4096,
            },
          ],
          sidecars: { meta: { loop: true } },
          override: null,
        });
      }
      if (url.includes("/api/v1/remaster/peaks/t2/audio/bgm_01.wav?n=240")) {
        return jsonResponse({
          duration_sec: 12.5,
          sample_rate: 44100,
          buckets: 2,
          min: [-0.5, -0.25],
          max: [0.5, 0.25],
        });
      }
      if (url.endsWith("/api/v1/remaster/override/audio/bgm_01")) {
        return jsonResponse({ asset: "audio/bgm_01", override: { gain_db: -1.5 } });
      }
      if (url.endsWith("/api/v1/remaster/revert/audio/bgm_01")) {
        return new Response("Forbidden", { status: 403 });
      }
      return new Response("Not Found", { status: 404 });
    },
  });

  const idx = await client.probeIndex();
  assert.equal(idx?.summary.t2, 40);
  assert.equal(idx?.assets.length, 1);

  const detail = await client.getAsset("audio/bgm_01");
  assert.equal(detail?.files.length, 1);
  assert.equal(
    client.fileUrl(detail?.files[0]?.url ?? ""),
    "http://127.0.0.1:8765/api/v1/remaster/file/t2/audio/bgm_01.wav",
  );
  assert.equal(client.fileUrl("https://evil.example/a.png"), null);

  const loc = extractTierAndRelPath(detail?.files[0]?.url ?? "");
  assert.deepEqual(loc, { tier: "t2", relPath: "audio/bgm_01.wav" });

  const peaks = await client.getAudioPeaks("t2", "audio/bgm_01.wav", 240);
  assert.equal(peaks?.sample_rate, 44100);

  const saved = await client.saveOverride("audio/bgm_01", { gain_db: -1.5 });
  assert.equal(saved.ok, true);

  const reverted = await client.revertOverride("audio/bgm_01");
  assert.equal(reverted.ok, false);
  if (!reverted.ok) assert.equal(reverted.status, 403);

  assert.ok(seen.some((r) => r.method === "POST" && r.url.endsWith("/api/v1/remaster/override/audio/bgm_01")));

  assert.equal(hasPipelineCapability([]), false);
  assert.equal(hasPipelineCapability(["overview", "catalog"]), false);
  assert.equal(hasPipelineCapability(["overview", "pipeline"]), true);

  const wsSrc = readFileSync(
    new URL("../src/lib/components/studio/authoring/StudioAuthoringWorkspace.svelte", import.meta.url),
    "utf8",
  );
  assert.ok(
    wsSrc.includes("if (hasPipelineCapability(caps.workspaces))"),
    "StudioAuthoringWorkspace must gate pipelineClient.probeIndex() behind capabilities.workspaces",
  );
});
