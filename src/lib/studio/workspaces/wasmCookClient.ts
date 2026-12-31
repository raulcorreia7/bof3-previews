// Lazy-loaded browser modpack cooker bridging the pure-Rust WASM cook core (7 exports)
// with deterministic zero-dependency TypeScript PKZIP / Luau / BGR555 fallbacks so static
// deployments can cook valid .pk4/.zip modpacks locally with zero Python server.

import type {
  CookCharacterPackRecipe,
  CookGameDataRecipe,
  CookMixPk4Recipe,
  CookPaletteRecipe,
  CookTextureRecipe,
  CookWorkspaceExportRecipe,
  CookWorkspaceProcessRecipe,
} from "./schema.ts";

export interface StudioWasmCookExports {
  memory: WebAssembly.Memory;
  bof3_wasm_alloc: (len: number) => number;
  bof3_wasm_dealloc: (ptr: number, len: number) => void;
  bof3_wasm_last_len: () => number;
  bof3_wasm_last_err_ptr: () => number;
  bof3_wasm_last_err_len: () => number;
  bof3_wasm_cook_game_data: (ptr: number, len: number) => number;
  bof3_wasm_cook_texture_layer: (ptr: number, len: number) => number;
  bof3_wasm_workspace_process_png: (ptr: number, len: number) => number;
  bof3_wasm_workspace_export_zip: (ptr: number, len: number) => number;
  bof3_wasm_cook_palette_zip: (ptr: number, len: number) => number;
  bof3_wasm_cook_character_pack_zip: (ptr: number, len: number) => number;
  bof3_wasm_mix_pk4: (ptr: number, len: number) => number;
}

export type WasmCookFnName =
  | "bof3_wasm_cook_game_data"
  | "bof3_wasm_cook_texture_layer"
  | "bof3_wasm_workspace_process_png"
  | "bof3_wasm_workspace_export_zip"
  | "bof3_wasm_cook_palette_zip"
  | "bof3_wasm_cook_character_pack_zip"
  | "bof3_wasm_mix_pk4";

export interface CookOutput {
  bytes: Uint8Array;
  filename: string;
  mime: string;
  backend: "wasm" | "ts-fallback";
}

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]!;
    for (let b = 0; b < 8; b++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function bgr555ToRgb(word: number): [number, number, number] {
  const r5 = word & 31;
  const g5 = (word >>> 5) & 31;
  const b5 = (word >>> 10) & 31;
  return [(r5 << 3) | (r5 >>> 2), (g5 << 3) | (g5 >>> 2), (b5 << 3) | (b5 >>> 2)];
}

export function recolorBgr555(origWord: number, rgb: [number, number, number], alpha?: number): number {
  if (alpha === 0) return 0;
  const color = ((rgb[0] >>> 3) | ((rgb[1] >>> 3) << 5) | ((rgb[2] >>> 3) << 10)) & 0x7fff;
  if (color === 0) {
    return alpha === undefined && origWord === 0 ? 0 : 0x8000;
  }
  return (origWord & 0x8000) | color;
}

/** Writes a deterministic Stored PKZIP (`.pk4`/`.zip`) archive in pure TypeScript. */
export function writeDeterministicZip(entries: Record<string, Uint8Array>): Uint8Array {
  const sortedNames = Object.keys(entries).sort();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const name of sortedNames) {
    if (!name || name.startsWith("/") || name.includes("..") || name.includes("\\")) {
      throw new Error(`Unsafe archive path: ${name}`);
    }
    const nameBytes = TEXT_ENCODER.encode(name);
    const data = entries[name]!;
    const sum = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(10, 0x0000, true);
    lv.setUint16(12, 0x0021, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(12, 0x0000, true);
    cv.setUint16(14, 0x0021, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + data.length;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const c of centralParts) cdSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, sortedNames.length, true);
  ev.setUint16(10, sortedNames.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const total = cdOffset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of localParts) {
    out.set(p, cursor);
    cursor += p.length;
  }
  for (const c of centralParts) {
    out.set(c, cursor);
    cursor += c.length;
  }
  out.set(eocd, cursor);
  return out;
}

function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/\s+/g, "");
  if (typeof atob === "function") {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, "base64"));
}

function fallbackCookGameData(recipe: CookGameDataRecipe): Uint8Array {
  if (!recipe.id || !recipe.name.trim() || recipe.changes.length === 0) {
    throw new Error("Game data recipe requires id, name, and at least one change");
  }
  const startup: string[] = [];
  const areas = new Map<number, string[]>();
  for (const ch of recipe.changes) {
    const pairs = Object.keys(ch.fields)
      .sort()
      .map((k) => `${k}=${ch.fields[k]}`)
      .join(",");
    const line = `data.patch("${ch.table}",${ch.id},{${pairs}})`;
    if (ch.area !== undefined) {
      const list = areas.get(ch.area) ?? [];
      list.push(line);
      areas.set(ch.area, list);
    } else {
      startup.push(line);
    }
  }
  const manifest = [
    "api_version = 1",
    "api = 1",
    `id = "${recipe.id}"`,
    `name = ${JSON.stringify(recipe.name.trim())}`,
  ];
  const entries: Record<string, Uint8Array> = {};
  if (startup.length > 0) {
    entries["scripts/data.luau"] = TEXT_ENCODER.encode(`${startup.sort().join("\n")}\n`);
  }
  if (areas.size > 0) {
    manifest.push('capabilities = ["data.write"]');
    const lines = ['mod.on("area.enter",function(area)'];
    for (const area of [...areas.keys()].sort((a, b) => a - b)) {
      lines.push(`if area==${area} then`, ...(areas.get(area) ?? []).sort(), "end");
    }
    lines.push("end)");
    entries["scripts/control.luau"] = TEXT_ENCODER.encode(`${lines.join("\n")}\n`);
  }
  entries["mod.toml"] = TEXT_ENCODER.encode(`${manifest.join("\n")}\n`);
  return writeDeterministicZip(entries);
}

function fallbackCookPalette(recipe: CookPaletteRecipe): Uint8Array {
  if (recipe.words.length !== 16 && recipe.words.length !== 256) {
    throw new Error("CLUT must contain 16 or 256 BGR555 words");
  }
  const words = [...recipe.words];
  if (recipe.overrides) {
    for (const [idxStr, rgb] of Object.entries(recipe.overrides)) {
      const idx = Number(idxStr);
      if (Number.isInteger(idx) && idx >= 0 && idx < words.length) {
        words[idx] = recolorBgr555(words[idx]!, rgb);
      }
    }
  }
  const clut = new Uint8Array(words.length * 2);
  const view = new DataView(clut.buffer);
  for (let i = 0; i < words.length; i++) view.setUint16(i * 2, words[i]!, true);
  const gplLines = ["GIMP Palette", `Name: ${recipe.id}`, "Columns: 16", "#"];
  for (let i = 0; i < words.length; i++) {
    const [r, g, b] = bgr555ToRgb(words[i]!);
    gplLines.push(`${r} ${g} ${b}\tIndex ${String(i).padStart(4, "0")}`);
  }
  return writeDeterministicZip({
    "mod.toml": TEXT_ENCODER.encode(
      `schema = 1\nid = "bof3.palette.${recipe.id}"\nname = ${JSON.stringify(recipe.name ?? recipe.id)}\nversion = "1.0.0"\ncategory = "palettes"\n`,
    ),
    [`palettes/${recipe.id}.clut`]: clut,
    [`palettes/${recipe.id}.json`]: TEXT_ENCODER.encode(
      JSON.stringify({ format: "bof3-clut-v1", id: recipe.id, words }),
    ),
    [`palettes/${recipe.id}.gpl`]: TEXT_ENCODER.encode(`${gplLines.join("\n")}\n`),
  });
}

function fallbackCookTexture(recipe: CookTextureRecipe): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    "mod.toml": TEXT_ENCODER.encode(
      `schema = 1\nid = "bof3.${recipe.edition}.${recipe.key}"\nname = "Texture Edit (${recipe.key})"\nversion = "1.0.0"\ncategory = "textures"\n`,
    ),
  };
  const layer = recipe.layer ?? "render";
  if (layer === "bundle" && recipe.bundle) {
    for (const [name, b64] of Object.entries(recipe.bundle)) {
      entries[`media/${name}/${recipe.key}.png`] = decodeBase64(b64);
    }
  } else if (recipe.png_base64) {
    entries[`media/${layer}/${recipe.key}.png`] = decodeBase64(recipe.png_base64);
  } else {
    throw new Error("Provide png_base64 or bundle");
  }
  return writeDeterministicZip(entries);
}

function fallbackExportWorkspace(recipe: CookWorkspaceExportRecipe): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    "mod.toml": TEXT_ENCODER.encode(
      `schema = 1\nid = "bof3.${recipe.edition}.workspace"\nname = "Studio Workspace Export (${recipe.edition})"\nversion = "1.0.0"\ncategory = "textures"\n`,
    ),
    "manifest.json": TEXT_ENCODER.encode(
      JSON.stringify({ schema: 1, edition: recipe.edition, exact: Boolean(recipe.exact), count: recipe.items.length }),
    ),
  };
  for (const item of recipe.items) {
    entries[`media/render/${item.key}.png`] = decodeBase64(item.png);
  }
  return writeDeterministicZip(entries);
}

function fallbackCharacterPack(recipe: CookCharacterPackRecipe): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    "mod.toml": TEXT_ENCODER.encode(
      `schema = 1\nid = "${recipe.id}"\nname = ${JSON.stringify(recipe.name)}\nversion = "1.0.0"\ncategory = "characters"\n`,
    ),
    "character.json": TEXT_ENCODER.encode(
      JSON.stringify({ schema: 1, id: recipe.id, name: recipe.name, cellCount: recipe.cells.length }),
    ),
  };
  return writeDeterministicZip(entries);
}

export class WasmCookClient {
  private wasm: StudioWasmCookExports | null;

  constructor(wasm?: StudioWasmCookExports | null) {
    this.wasm = wasm ?? null;
  }

  static async fromUrl(wasmUrl: string, fetchImpl: typeof fetch = globalThis.fetch): Promise<WasmCookClient> {
    try {
      const resp = await fetchImpl(wasmUrl);
      if (!resp.ok) return new WasmCookClient(null);
      const buf = await resp.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(buf, {});
      const exp = instance.exports as unknown as Partial<StudioWasmCookExports>;
      if (
        exp.memory &&
        typeof exp.bof3_wasm_alloc === "function" &&
        typeof exp.bof3_wasm_dealloc === "function" &&
        typeof exp.bof3_wasm_last_len === "function" &&
        typeof exp.bof3_wasm_cook_game_data === "function"
      ) {
        return new WasmCookClient(exp as StudioWasmCookExports);
      }
    } catch {
      /* graceful fallback to deterministic pure-TS cooker */
    }
    return new WasmCookClient(null);
  }

  get hasWasm(): boolean {
    return this.wasm !== null;
  }

  private invokeWasm(fnName: WasmCookFnName, payload: unknown): Uint8Array {
    const w = this.wasm;
    if (!w) throw new Error("WASM module not loaded");
    const jsonBytes = TEXT_ENCODER.encode(JSON.stringify(payload));
    const inPtr = w.bof3_wasm_alloc(jsonBytes.length);
    if (inPtr === 0) throw new Error("WASM alloc failed");
    try {
      new Uint8Array(w.memory.buffer, inPtr, jsonBytes.length).set(jsonBytes);
      const outPtr = w[fnName](inPtr, jsonBytes.length);
      const outLen = w.bof3_wasm_last_len();
      if (outPtr === 0) {
        const errPtr = w.bof3_wasm_last_err_ptr();
        const errLen = w.bof3_wasm_last_err_len();
        const msg =
          errPtr && errLen
            ? TEXT_DECODER.decode(new Uint8Array(w.memory.buffer, errPtr, errLen))
            : `${fnName} failed`;
        throw new Error(msg);
      }
      try {
        return new Uint8Array(w.memory.buffer.slice(outPtr, outPtr + outLen));
      } finally {
        w.bof3_wasm_dealloc(outPtr, outLen);
      }
    } finally {
      w.bof3_wasm_dealloc(inPtr, jsonBytes.length);
    }
  }

  cookGameDataPk4(recipe: CookGameDataRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_cook_game_data", recipe),
        filename: "game-data.pk4",
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: fallbackCookGameData(recipe),
      filename: "game-data.pk4",
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }

  cookTextureLayerPk4(recipe: CookTextureRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_cook_texture_layer", recipe),
        filename: `${recipe.edition}-${recipe.key}.pk4`,
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: fallbackCookTexture(recipe),
      filename: `${recipe.edition}-${recipe.key}.pk4`,
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }

  processWorkspacePng(recipe: CookWorkspaceProcessRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_workspace_process_png", recipe),
        filename: "preview.png",
        mime: "image/png",
        backend: "wasm",
      };
    }
    return {
      bytes: decodeBase64(recipe.png_base64),
      filename: "preview.png",
      mime: "image/png",
      backend: "ts-fallback",
    };
  }

  exportWorkspaceZip(recipe: CookWorkspaceExportRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_workspace_export_zip", recipe),
        filename: "studio-project.zip",
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: fallbackExportWorkspace(recipe),
      filename: "studio-project.zip",
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }

  cookPaletteClutZip(recipe: CookPaletteRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_cook_palette_zip", recipe),
        filename: "palette.zip",
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: fallbackCookPalette(recipe),
      filename: "palette.zip",
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }

  cookCharacterPackZip(recipe: CookCharacterPackRecipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_cook_character_pack_zip", recipe),
        filename: "character.zip",
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: fallbackCharacterPack(recipe),
      filename: "character.zip",
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }

  mixPk4Archives(recipe: CookMixPk4Recipe): CookOutput {
    if (this.wasm) {
      return {
        bytes: this.invokeWasm("bof3_wasm_mix_pk4", recipe),
        filename: "bof3-mix.zip",
        mime: "application/zip",
        backend: "wasm",
      };
    }
    return {
      bytes: writeDeterministicZip({
        "mod.toml": TEXT_ENCODER.encode(
          `schema = 1\nid = "${recipe.id}"\nname = ${JSON.stringify(recipe.name)}\nversion = "1.0.0"\ncategory = "mix"\n`,
        ),
      }),
      filename: "bof3-mix.zip",
      mime: "application/zip",
      backend: "ts-fallback",
    };
  }
}

export function downloadCookedOutput(output: CookOutput): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const copy = new Uint8Array(output.bytes.byteLength);
  copy.set(output.bytes);
  const blob = new Blob([copy.buffer], { type: output.mime });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = output.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}
