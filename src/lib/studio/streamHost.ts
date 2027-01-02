import { resolveLiveRuntimeUrl } from "./protocol.ts";
import {
  modArchiveStem,
  type Bof3ReadRangeRequest,
  type Bof3ReadRangeResponse,
  type Bof3TelemetryMessage,
  type ByteSliceSource,
  type DiscInput,
  EMPTY_TELEMETRY,
  type EngineRuntimeInput,
  type LocalInputFile,
  type OpfsDiscCacheMeta,
  type StreamTelemetry,
  type StudioInputsState,
} from "./types.ts";

export interface LocalFolderScanResult {
  folderName?: string;
  discFiles: ByteSliceSource[];
  modFiles: ByteSliceSource[];
  saveFiles: ByteSliceSource[];
  engineFiles: ByteSliceSource[];
  engineEntryFile?: ByteSliceSource;
  engineEntryUrl?: string;
  counts: {
    disc: number;
    mods: number;
    saves: number;
    engine: number;
  };
  summaryLabel: string;
}

const DISC_IMAGE_RE = /\.(bin|iso|img|bfs)$/i;
const CUE_FILE_RE = /\.cue$/i;
const SAVE_FILE_RE = /\.(mcr|mcd|srm|bof3save|sav)$/i;
const ENGINE_SHELL_HTML_RE = /\.html?$/i;
const ENGINE_ASSET_RE = /\.(wasm|js|mjs)$/i;
const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".cache"]);

function buildFolderSummary(counts: LocalFolderScanResult["counts"]): string {
  const parts: string[] = [];
  if (counts.disc > 0) parts.push(`${counts.disc} disc file${counts.disc === 1 ? "" : "s"}`);
  if (counts.mods > 0) parts.push(`${counts.mods} mod${counts.mods === 1 ? "" : "s"}`);
  if (counts.saves > 0) parts.push(`${counts.saves} save${counts.saves === 1 ? "" : "s"}`);
  if (counts.engine > 0) parts.push("WASM engine");
  return parts.length > 0 ? parts.join(" · ") : "No supported game files detected";
}

/**
 * Classifies files from a user-selected local game folder into disc images, mod packs,
 * save files, and optional local WASM engine shells. Pure and zero-DOM for unit testing.
 */
export function scanLocalFolderFiles(
  files: readonly ByteSliceSource[],
  opts: {
    folderName?: string;
    createObjectUrl?: (source: ByteSliceSource) => string | undefined;
  } = {},
): LocalFolderScanResult {
  const buckets = {
    rawDiscImages: [] as ByteSliceSource[],
    cueFiles: [] as ByteSliceSource[],
    modFiles: [] as ByteSliceSource[],
    saveFiles: [] as ByteSliceSource[],
    htmlFiles: [] as ByteSliceSource[],
    wasmAssets: [] as ByteSliceSource[],
  };

  for (const file of files) {
    if (CUE_FILE_RE.test(file.name)) buckets.cueFiles.push(file);
    else if (DISC_IMAGE_RE.test(file.name)) buckets.rawDiscImages.push(file);
    else if (modArchiveStem(file.name)) buckets.modFiles.push(file);
    else if (SAVE_FILE_RE.test(file.name)) buckets.saveFiles.push(file);
    else if (ENGINE_SHELL_HTML_RE.test(file.name)) buckets.htmlFiles.push(file);
    else if (ENGINE_ASSET_RE.test(file.name)) buckets.wasmAssets.push(file);
  }

  const largeDiscs = buckets.rawDiscImages.filter((f) => f.size >= 10 * 1024 * 1024);
  const discFiles = [...buckets.cueFiles, ...(largeDiscs.length > 0 ? largeDiscs : buckets.rawDiscImages)];
  const hasWasm = buckets.wasmAssets.some((f) => /\.wasm$/i.test(f.name));
  const engineFiles = hasWasm ? [...buckets.htmlFiles, ...buckets.wasmAssets] : [];
  const engineEntryFile = hasWasm
    ? (buckets.htmlFiles.find((f) => /^index\.html?$/i.test(f.name)) ?? buckets.htmlFiles[0])
    : undefined;
  const counts = {
    disc: discFiles.length,
    mods: buckets.modFiles.length,
    saves: buckets.saveFiles.length,
    engine: engineFiles.length,
  };

  return {
    folderName: opts.folderName,
    discFiles,
    modFiles: buckets.modFiles,
    saveFiles: buckets.saveFiles,
    engineFiles,
    engineEntryFile,
    engineEntryUrl: engineEntryFile ? opts.createObjectUrl?.(engineEntryFile) : undefined,
    counts,
    summaryLabel: buildFolderSummary(counts),
  };
}

function dedupeLocalFiles(existing: LocalInputFile[], incoming: LocalInputFile[]): LocalInputFile[] {
  const seen = new Set(existing.map((f) => `${f.name}:${f.size}`));
  const merged = [...existing];
  for (const item of incoming) {
    const key = `${item.name}:${item.size}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export function makeLocalInputFile(file: ByteSliceSource, mimeType = ""): LocalInputFile {
  return {
    id: `${file.name}:${file.size}:${Math.random().toString(36).slice(2, 8)}`,
    name: file.name,
    size: file.size,
    mimeType,
    source: file,
  };
}

export function attachDiscFiles(
  files: ByteSliceSource[],
  opfsCache?: OpfsDiscCacheMeta,
): DiscInput {
  if (files.length === 0) return { kind: "none" };
  const mapped = files.map((f) => makeLocalInputFile(f));
  const totalBytes = mapped.reduce((acc, f) => acc + f.size, 0);
  const primary =
    mapped.find((f) => DISC_IMAGE_RE.test(f.name)) ??
    mapped.find((f) => CUE_FILE_RE.test(f.name)) ??
    mapped[0]!;
  return {
    kind: "local",
    files: mapped,
    primaryName: primary.name,
    totalBytes,
    ...(opfsCache ? { opfsCache } : {}),
  };
}

export function mergeModInputs(existing: LocalInputFile[], incoming: ByteSliceSource[]): LocalInputFile[] {
  const files = new Map(existing.map(file => [file.name, file]));
  for (const file of incoming) {
    if (modArchiveStem(file.name)) files.set(file.name, makeLocalInputFile(file, "application/zip"));
  }
  return [...files.values()];
}

export function applyLocalFolderScan(
  prev: StudioInputsState,
  scan: LocalFolderScanResult,
  opfsCache?: OpfsDiscCacheMeta,
): StudioInputsState {
  const disc = scan.discFiles.length > 0 ? attachDiscFiles(scan.discFiles, opfsCache) : prev.disc;
  const mods =
    scan.modFiles.length > 0
      ? mergeModInputs(prev.mods, scan.modFiles)
      : prev.mods;
  const saves =
    scan.saveFiles.length > 0
      ? dedupeLocalFiles(prev.saves, scan.saveFiles.map((f) => makeLocalInputFile(f)))
      : prev.saves;
  const engine: EngineRuntimeInput =
    scan.engineFiles.length > 0
      ? {
          kind: "local",
          files: scan.engineFiles.map((f) => makeLocalInputFile(f)),
          entryUrl: scan.engineEntryUrl,
          label:
            scan.engineEntryFile?.name ??
            `${scan.engineFiles.length} runtime file${scan.engineFiles.length === 1 ? "" : "s"}`,
        }
      : prev.engine;

  return { ...prev, disc, mods, saves, engine };
}

interface DirectoryPickerHandle {
  readonly name: string;
  values(): AsyncIterable<
    | { readonly kind: "file"; readonly name: string; getFile(): Promise<File> }
    | (DirectoryPickerHandle & { readonly kind: "directory" })
  >;
}

async function collectDirectoryFiles(
  handle: DirectoryPickerHandle,
  depth = 0,
  maxDepth = 4,
): Promise<File[]> {
  const out: File[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind === "file") {
      out.push(await entry.getFile());
    } else if (entry.kind === "directory" && depth < maxDepth && !SKIP_DIRS.has(entry.name)) {
      out.push(...(await collectDirectoryFiles(entry, depth + 1, maxDepth)));
    }
  }
  return out;
}

export async function tryShowDirectoryPicker(): Promise<
  | { supported: false }
  | { supported: true; cancelled: true }
  | { supported: true; cancelled: false; folderName: string; files: File[] }
> {
  if (typeof window === "undefined") return { supported: false };
  const picker = (
    window as unknown as { showDirectoryPicker?: () => Promise<DirectoryPickerHandle> }
  ).showDirectoryPicker;
  if (typeof picker !== "function") return { supported: false };

  try {
    const dirHandle = await picker();
    return {
      supported: true,
      cancelled: false,
      folderName: dirHandle.name,
      files: await collectDirectoryFiles(dirHandle),
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { supported: true, cancelled: true };
    }
    return { supported: false };
  }
}

export function countActiveInputs(state: StudioInputsState): number {
  let count = state.mods.length + state.saves.length;
  if (state.studioServer.kind === "connected") count += 1;
  if (state.engine.kind !== "none") count += 1;
  if (state.disc.kind !== "none") count += 1;
  return count;
}

export function hasLiveEngineReady(state: StudioInputsState): boolean {
  const hasEngine = Boolean(resolveLiveRuntimeUrl(state));
  const hasDisc =
    state.disc.kind !== "none" ||
    (state.studioServer.kind === "connected" &&
      Boolean(state.studioServer.hasDisc || state.studioServer.discUrl));
  return hasEngine && hasDisc;
}

function isSameDiscInput(a: DiscInput, b: DiscInput): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind) return false;
  if (a.kind === "none" && b.kind === "none") return true;
  if (a.kind === "url" && b.kind === "url") {
    return a.url === b.url && a.manifestType === b.manifestType;
  }
  if (a.kind === "local" && b.kind === "local") {
    if (a.primaryName !== b.primaryName || a.totalBytes !== b.totalBytes) return false;
    if (a.files.length !== b.files.length) return false;
    return a.files.every((f, i) => f.name === b.files[i]?.name && f.size === b.files[i]?.size);
  }
  return false;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0.0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 100 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}

export function formatStreamTelemetry(telemetry: StreamTelemetry): string {
  const streamed = formatBytesCompact(telemetry.streamedBytes);
  const total =
    telemetry.totalDiscBytes > 0 ? formatBytesCompact(telemetry.totalDiscBytes) : "Auto";
  return `Streamed: ${streamed} / ${total} | Cache Hit ${telemetry.cacheHitPct}%`;
}

function resolveTotalDiscBytes(st: StudioInputsState): number {
  if (st.disc.kind === "local" || st.disc.kind === "url") return st.disc.totalBytes;
  return st.studioServer.kind === "connected" ? (st.studioServer.discBytes ?? 0) : 0;
}

/**
 * Zero-copy partial byte-range server with bounded LRU cache.
 * Serves local File.slice() ranges and HTTP Range requests on demand without copying
 * a full disc image into browser RAM.
 */
export class ByteRangeStreamHost {
  private readonly cache = new Map<string, Uint8Array>();
  private cacheBytes = 0;
  private readonly maxCacheBytes: number;
  private readonly fetchImpl: typeof fetch;
  private remoteDiscEtag: string | null = null;
  private state: StudioInputsState;
  private telemetry: StreamTelemetry;

  constructor(
    initialState: StudioInputsState,
    opts: { maxCacheBytes?: number; fetchImpl?: typeof fetch } = {},
  ) {
    this.state = initialState;
    this.maxCacheBytes = opts.maxCacheBytes ?? 32 * 1024 * 1024;
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.telemetry = {
      ...EMPTY_TELEMETRY,
      totalDiscBytes: resolveTotalDiscBytes(initialState),
    };
  }

  updateState(next: StudioInputsState): void {
    const discChanged = !isSameDiscInput(next.disc, this.state.disc);
    this.state = next;
    const totalDiscBytes = resolveTotalDiscBytes(next);
    if (discChanged) {
      this.cache.clear();
      this.cacheBytes = 0;
      this.remoteDiscEtag = null;
      this.telemetry = { ...EMPTY_TELEMETRY, totalDiscBytes };
    } else {
      this.telemetry = { ...this.telemetry, totalDiscBytes };
    }
  }

  getTelemetry(): StreamTelemetry {
    return { ...this.telemetry };
  }

  mergeRuntimeTelemetry(msg: Bof3TelemetryMessage): StreamTelemetry {
    const streamedBytes =
      typeof msg.bytesStreamed === "number" && Number.isFinite(msg.bytesStreamed)
        ? Math.max(this.telemetry.streamedBytes, msg.bytesStreamed)
        : this.telemetry.streamedBytes;
    const totalDiscBytes =
      typeof msg.totalBytes === "number" && Number.isFinite(msg.totalBytes) && msg.totalBytes > 0
        ? msg.totalBytes
        : this.telemetry.totalDiscBytes;
    const rangeRequests =
      typeof msg.requests === "number" && Number.isFinite(msg.requests)
        ? Math.max(this.telemetry.rangeRequests, msg.requests)
        : this.telemetry.rangeRequests;
    const cacheHits =
      typeof msg.hits === "number" && Number.isFinite(msg.hits)
        ? Math.max(this.telemetry.cacheHits, msg.hits)
        : this.telemetry.cacheHits;
    const cacheHitPct =
      typeof msg.cacheHitRate === "number" && Number.isFinite(msg.cacheHitRate)
        ? Math.round(Math.max(0, Math.min(1, msg.cacheHitRate)) * 100)
        : this.telemetry.cacheHitPct;

    this.telemetry = {
      ...this.telemetry,
      streamedBytes,
      totalDiscBytes,
      rangeRequests,
      cacheHits,
      cacheHitPct,
      fps: msg.fps ?? this.telemetry.fps,
      frameMs: msg.frameMs ?? this.telemetry.frameMs,
      gpuName: msg.gpuName ?? this.telemetry.gpuName,
    };
    return this.getTelemetry();
  }

  private resolveLocalSource(
    resource: "disc" | "mod" | "save",
    name?: string,
  ): ByteSliceSource | null {
    if (resource === "disc") {
      if (this.state.disc.kind !== "local") return null;
      const byName = name ? this.state.disc.files.find((f) => f.name === name) : undefined;
      const primary =
        byName ??
        this.state.disc.files.find((f) => /\.(bin|iso|bfs)$/i.test(f.name)) ??
        this.state.disc.files[0];
      return primary?.source ?? null;
    }
    const pool = resource === "mod" ? this.state.mods : this.state.saves;
    return (name ? pool.find((f) => f.name === name) : pool[0])?.source ?? null;
  }

  private putCache(key: string, bytes: Uint8Array): void {
    if (bytes.byteLength > this.maxCacheBytes) return;
    while (this.cacheBytes + bytes.byteLength > this.maxCacheBytes && this.cache.size > 0) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const evicted = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (evicted) this.cacheBytes -= evicted.byteLength;
    }
    this.cache.set(key, bytes);
    this.cacheBytes += bytes.byteLength;
  }

  private refreshHitRate(): void {
    this.telemetry.cacheHitPct = Math.round(
      (this.telemetry.cacheHits / this.telemetry.rangeRequests) * 100,
    );
  }

  private readCached(
    req: Bof3ReadRangeRequest,
    cacheKey: string,
    offset: number,
  ): Bof3ReadRangeResponse | null {
    const cached = this.cache.get(cacheKey);
    if (!cached) return null;
    this.cache.delete(cacheKey);
    this.cache.set(cacheKey, cached);
    this.telemetry.cacheHits += 1;
    this.refreshHitRate();
    const copy = cached.slice().buffer;
    return {
      type: "bof3:read-range-result",
      requestId: req.requestId,
      ok: true,
      offset,
      length: copy.byteLength,
      totalSize: this.telemetry.totalDiscBytes,
      cacheHit: true,
      buffer: copy,
    };
  }

  private async readLocal(
    req: Bof3ReadRangeRequest,
    localSrc: ByteSliceSource,
    cacheKey: string,
    offset: number,
    requestedLen: number,
  ): Promise<Bof3ReadRangeResponse> {
    const clampedStart = Math.min(offset, localSrc.size);
    const clampedEnd = Math.min(clampedStart + requestedLen, localSrc.size);
    const buffer = await localSrc.slice(clampedStart, clampedEnd).arrayBuffer();
    const view = new Uint8Array(buffer);
    this.telemetry.streamedBytes += view.byteLength;
    if (req.resource === "disc" && localSrc.size > this.telemetry.totalDiscBytes) {
      this.telemetry.totalDiscBytes = localSrc.size;
    }
    this.refreshHitRate();
    this.putCache(cacheKey, view.slice());
    return {
      type: "bof3:read-range-result",
      requestId: req.requestId,
      ok: true,
      offset: clampedStart,
      length: buffer.byteLength,
      totalSize: localSrc.size,
      cacheHit: false,
      buffer,
    };
  }

  private async readRemoteDisc(
    req: Bof3ReadRangeRequest,
    discUrl: string,
    cacheKey: string,
    offset: number,
    requestedLen: number,
  ): Promise<Bof3ReadRangeResponse> {
    const endByte = Math.max(offset, offset + Math.max(1, requestedLen) - 1);
    const headers: Record<string, string> = {
      Range: `bytes=${offset}-${endByte}`,
    };
    if (this.remoteDiscEtag && !this.remoteDiscEtag.startsWith("W/")) {
      headers["If-Range"] = this.remoteDiscEtag;
    }
    const response = await this.fetchImpl(discUrl, { headers });
    if (response.status !== 206) {
      await response.body?.cancel?.().catch(() => {});
      return {
        type: "bof3:read-range-result",
        requestId: req.requestId,
        ok: false,
        offset,
        length: 0,
        totalSize: this.telemetry.totalDiscBytes,
        cacheHit: false,
        error: `Expected HTTP 206 Partial Content, got HTTP ${response.status}`,
      };
    }
    const responseEtag = response.headers?.get?.("etag")?.trim() || null;
    if (this.remoteDiscEtag && responseEtag && responseEtag !== this.remoteDiscEtag) {
      await response.body?.cancel?.().catch(() => {});
      return {
        type: "bof3:read-range-result",
        requestId: req.requestId,
        ok: false,
        offset,
        length: 0,
        totalSize: this.telemetry.totalDiscBytes,
        cacheHit: false,
        error: "Remote disc ETag changed during streaming",
      };
    }
    if (!this.remoteDiscEtag && responseEtag && !responseEtag.startsWith("W/")) {
      this.remoteDiscEtag = responseEtag;
    }
    const contentRange = response.headers?.get?.("content-range") ?? "";
    const rangeMatch = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange.trim());
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1]!, 10);
      if (start !== offset) {
        await response.body?.cancel?.().catch(() => {});
        return {
          type: "bof3:read-range-result",
          requestId: req.requestId,
          ok: false,
          offset,
          length: 0,
          totalSize: this.telemetry.totalDiscBytes,
          cacheHit: false,
          error: `Unexpected Content-Range start ${start} (expected ${offset})`,
        };
      }
      if (rangeMatch[3] && rangeMatch[3] !== "*") {
        const parsed = Number.parseInt(rangeMatch[3], 10);
        if (parsed > 0) this.telemetry.totalDiscBytes = parsed;
      }
    }
    const buffer = await response.arrayBuffer();
    const view = new Uint8Array(buffer);
    this.telemetry.streamedBytes += view.byteLength;
    this.refreshHitRate();
    this.putCache(cacheKey, view.slice());
    return {
      type: "bof3:read-range-result",
      requestId: req.requestId,
      ok: true,
      offset,
      length: buffer.byteLength,
      totalSize: this.telemetry.totalDiscBytes,
      cacheHit: false,
      buffer,
    };
  }

  async handleReadRange(req: Bof3ReadRangeRequest): Promise<Bof3ReadRangeResponse> {
    const offset = Math.max(0, Math.floor(req.offset));
    const requestedLen = Math.max(0, Math.floor(req.length));
    const identity = req.resource === "mod"
      ? this.state.mods.find(pack => pack.name === req.name)?.id
      : req.name;
    const cacheKey = `${req.resource}:${identity ?? ""}:${offset}:${requestedLen}`;
    this.telemetry.rangeRequests += 1;

    const hit = this.readCached(req, cacheKey, offset);
    if (hit) return hit;

    const localSrc = this.resolveLocalSource(req.resource, req.name);
    if (localSrc) {
      return this.readLocal(req, localSrc, cacheKey, offset, requestedLen);
    }

    if (req.resource === "disc" && this.state.disc.kind === "url") {
      return this.readRemoteDisc(req, this.state.disc.url, cacheKey, offset, requestedLen);
    }

    this.refreshHitRate();
    return {
      type: "bof3:read-range-result",
      requestId: req.requestId,
      ok: false,
      offset,
      length: 0,
      totalSize: 0,
      cacheHit: false,
      error: `Requested ${req.resource} input is not attached`,
    };
  }
}
