/// <reference lib="webworker" />

/**
 * Lazy-spawned client-side Web Worker for zero-upload local disc/EMI/PK4 inspection.
 * Streams only tiny slices via File.slice() and optionally accelerates EMI header
 * parsing through `bof3_studio_wasm.wasm` when provided.
 */

export interface LocalFileInspectionResult {
  name: string;
  size: number;
  container: string;
  summary: string;
  entryCount?: number;
  volumeId?: string;
  sha256Prefix?: string;
  wasmAccelerated: boolean;
}

interface InspectMessage {
  id: string;
  file: File;
  wasmUrl?: string;
}

interface WasmExports {
  memory: WebAssembly.Memory;
  bof3_wasm_alloc: (len: number) => number;
  bof3_wasm_dealloc: (ptr: number, len: number) => void;
  bof3_wasm_classify_magic: (ptr: number, len: number) => number;
  bof3_wasm_inspect_emi_count: (ptr: number, len: number) => number;
}

let cachedWasm: WasmExports | null = null;

async function tryLoadWasm(wasmUrl?: string): Promise<WasmExports | null> {
  if (cachedWasm) return cachedWasm;
  if (!wasmUrl) return null;
  try {
    const res = await fetch(wasmUrl);
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exp = instance.exports as unknown as Partial<WasmExports>;
    if (
      exp.memory &&
      typeof exp.bof3_wasm_alloc === "function" &&
      typeof exp.bof3_wasm_dealloc === "function" &&
      typeof exp.bof3_wasm_classify_magic === "function" &&
      typeof exp.bof3_wasm_inspect_emi_count === "function"
    ) {
      cachedWasm = exp as WasmExports;
      return cachedWasm;
    }
  } catch {
    /* graceful pure-TS fallback */
  }
  return null;
}

function classifyHeader(head: Uint8Array): string {
  if (
    head.byteLength >= 16 &&
    head[8] === 0x4d &&
    head[9] === 0x41 &&
    head[10] === 0x54 &&
    head[11] === 0x48 &&
    head[12] === 0x5f &&
    head[13] === 0x54 &&
    head[14] === 0x42 &&
    head[15] === 0x4c
  ) {
    return "BOF3 EMI Archive";
  }
  if (head.byteLength >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
    return "PK4 / ZIP Mod Pack";
  }
  if (head.byteLength >= 4 && head[0] === 0x56 && head[1] === 0x41 && head[2] === 0x42 && head[3] === 0x70) {
    return "PS1 VAB Soundbank";
  }
  if (head.byteLength >= 4 && head[0] === 0x70 && head[1] === 0x51 && head[2] === 0x45 && head[3] === 0x53) {
    return "PS1 SEQ Sequence";
  }
  if (head.byteLength >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return "PNG Image";
  }
  return "Raw / Disc Image";
}

async function detectIsoVolumeId(file: File): Promise<string | undefined> {
  // Check both 2048-byte ISO and 2352-byte Mode2/XA raw BIN sector 16 PVD offsets.
  for (const offset of [16 * 2048, 16 * 2352 + 24, 16 * 2352 + 16]) {
    if (file.size < offset + 128) continue;
    const buf = await file.slice(offset, offset + 128).arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (
      bytes[0] === 0x01 &&
      bytes[1] === 0x43 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x30 &&
      bytes[4] === 0x30 &&
      bytes[5] === 0x31
    ) {
      const dec = new TextDecoder("ascii").decode(bytes.subarray(40, 72)).trim();
      if (dec) return dec;
    }
  }
  return undefined;
}

async function sha256PrefixHex(slice: ArrayBuffer): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  try {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", slice);
    return Array.from(new Uint8Array(digest).subarray(0, 8))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return undefined;
  }
}

self.onmessage = async (event: MessageEvent<InspectMessage>) => {
  const { id, file, wasmUrl } = event.data;
  try {
    const headLen = Math.min(file.size, 65_536);
    const headBuf = await file.slice(0, headLen).arrayBuffer();
    const head = new Uint8Array(headBuf);
    let container = classifyHeader(head);
    let entryCount: number | undefined;
    let wasmAccelerated = false;

    const wasm = await tryLoadWasm(wasmUrl);
    if (wasm && head.byteLength > 0) {
      const ptr = wasm.bof3_wasm_alloc(head.byteLength);
      if (ptr !== 0) {
        try {
          new Uint8Array(wasm.memory.buffer, ptr, head.byteLength).set(head);
          const count = wasm.bof3_wasm_inspect_emi_count(ptr, head.byteLength);
          if (count >= 0) {
            entryCount = count;
            container = "BOF3 EMI Archive";
            wasmAccelerated = true;
          }
        } finally {
          wasm.bof3_wasm_dealloc(ptr, head.byteLength);
        }
      }
    }

    if (entryCount === undefined && container === "BOF3 EMI Archive" && head.byteLength >= 16) {
      const view = new DataView(headBuf);
      entryCount = view.getUint32(0, true);
    }

    const volumeId = file.size >= 16 * 2048 + 128 ? await detectIsoVolumeId(file) : undefined;
    if (volumeId) container = "PS1 ISO-9660 Disc Image";
    const sha256Prefix = await sha256PrefixHex(headBuf);

    const summary = volumeId
      ? `Volume ${volumeId} (zero-copy sliced)`
      : entryCount !== undefined
        ? `${entryCount} EMI entries parsed${wasmAccelerated ? " (WASM)" : ""}`
        : `${head.byteLength} B header inspected locally`;

    const result: LocalFileInspectionResult = {
      name: file.name,
      size: file.size,
      container,
      summary,
      entryCount,
      volumeId,
      sha256Prefix,
      wasmAccelerated,
    };
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
