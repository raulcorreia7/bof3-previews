import type {
  MatrixDataset,
  MatrixScene,
  PreviewEntry,
  PreviewTrack,
  ProjectId,
  SpellItem,
} from "./model.ts";
import { buildMatrixRepro, buildSpellRepro, buildTrackRepro, type ReproSnippet } from "./repro.ts";
import { cleanDisplayTitle, type TrackAssetItem } from "./workbench.ts";

export interface ByteSliceSource {
  readonly name: string;
  readonly size: number;
  slice(start?: number, end?: number): Blob | { arrayBuffer(): Promise<ArrayBuffer> };
}

export interface LocalInputFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  source: ByteSliceSource;
}

export type EngineRuntimeInput =
  | { kind: "none" }
  | { kind: "url"; url: string; label: string }
  | { kind: "local"; files: LocalInputFile[]; entryUrl?: string; label: string };

export type DiscInput =
  | { kind: "none" }
  | {
      kind: "local";
      files: LocalInputFile[];
      primaryName: string;
      totalBytes: number;
    }
  | {
      kind: "url";
      url: string;
      manifestType: "range" | "sources.toml";
      totalBytes: number;
      label: string;
    };

export type StudioServerInput =
  | { kind: "none" }
  | {
      kind: "connected";
      url: string;
      engineUrl?: string;
      discBytes?: number;
      version?: string;
      autoDetected: boolean;
      label: string;
    };

export interface StudioInputsState {
  studioServer: StudioServerInput;
  engine: EngineRuntimeInput;
  disc: DiscInput;
  mods: LocalInputFile[];
  saves: LocalInputFile[];
}

export interface StreamTelemetry {
  streamedBytes: number;
  totalDiscBytes: number;
  rangeRequests: number;
  cacheHits: number;
  cacheHitPct: number;
  fps?: number;
  frameMs?: number;
  gpuName?: string;
}

export const EMPTY_INPUTS_STATE: StudioInputsState = {
  studioServer: { kind: "none" },
  engine: { kind: "none" },
  disc: { kind: "none" },
  mods: [],
  saves: [],
};

export const EMPTY_TELEMETRY: StreamTelemetry = {
  streamedBytes: 0,
  totalDiscBytes: 0,
  rangeRequests: 0,
  cacheHits: 0,
  cacheHitPct: 0,
};

// Standard bof3 postMessage runtime bridge protocol types
export interface Bof3ReadyMessage {
  type: "bof3:ready";
  version?: string;
  capabilities?: string[];
}

export interface Bof3MountInputsMessage {
  type: "bof3:mount-inputs";
  disc:
    | { kind: "none" }
    | { kind: "local"; name: string; totalBytes: number; files: { name: string; size: number }[] }
    | { kind: "url"; url: string; manifestType: "range" | "sources.toml"; totalBytes: number };
  mods: { id: string; name: string; size: number }[];
  saves: { id: string; name: string; size: number }[];
}

export interface Bof3StageScenePayload {
  kind: "track" | "matrix" | "spell";
  project: ProjectId;
  id: string;
  title: string;
  pr?: string;
  area?: string;
  scene?: string;
  encounter?: string;
  vblank?: number;
  abilityId?: number | null;
  bmagicId?: number;
  auraIndex?: number;
  preset: string;
  aspect?: string;
  internalRes?: number;
  renderer: string;
  videoSettings: Record<string, string | number | boolean>;
  cli: string;
  toml: string;
}

export interface Bof3StageSceneMessage {
  type: "bof3:stage-scene";
  payload: Bof3StageScenePayload;
}

export interface Bof3ApplySettingsMessage {
  type: "bof3:apply-settings";
  video: Record<string, string | number | boolean>;
  preset: string;
  aspect?: string;
}

export interface Bof3UnloadStateMessage {
  type: "bof3:unload-state";
  reason: "stop" | "switch";
}

export interface Bof3PlaySlicePayload {
  sliceId: string;
  title: string;
  pr?: string;
  scene?: string;
  area?: string;
  encounter?: string;
  spell?: {
    id: string;
    abilityId?: number | null;
    bmagicId?: number;
    auraIndex?: number;
  };
  preset: string;
  aspect?: string;
  settings: Record<string, string | number | boolean>;
  stateUrl?: string;
  cli: string;
  toml: string;
}

export interface Bof3PlaySliceMessage {
  type: "bof3:play-slice";
  payload: Bof3PlaySlicePayload;
}

export interface Bof3ReadRangeRequest {
  type: "bof3:read-range";
  requestId: string;
  resource: "disc" | "mod" | "save";
  name?: string;
  offset: number;
  length: number;
}

export interface Bof3ReadRangeResponse {
  type: "bof3:read-range-result";
  requestId: string;
  ok: boolean;
  offset: number;
  length: number;
  totalSize: number;
  cacheHit: boolean;
  buffer?: ArrayBuffer;
  error?: string;
}

export interface Bof3TelemetryMessage {
  type: "bof3:telemetry";
  fps?: number;
  frameMs?: number;
  gpuName?: string;
}

const INPUTS_STORAGE_KEY = "bof3-studio-inputs-v1";

interface PersistedInputsMeta {
  studioServerUrl?: string;
  engineUrl?: string;
  discUrl?: string;
  discManifestType?: "range" | "sources.toml";
  discTotalBytes?: number;
}

function isPrivateOrLocalHttpHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".lan") ||
    host.endsWith(".ts.net")
  ) {
    return true;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 127 || a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isValidRuntimeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("./") || trimmed.startsWith("/") || trimmed.startsWith("blob:")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return true;
    if (parsed.protocol === "http:" && isPrivateOrLocalHttpHost(parsed.hostname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isValidDiscUrl(raw: string): boolean {
  return isValidRuntimeUrl(raw);
}

export function parseSourcesToml(text: string): {
  engineUrl?: string;
  discUrl?: string;
  totalBytes?: number;
} {
  const out: { engineUrl?: string; discUrl?: string; totalBytes?: number } = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if ((key === "engine_url" || key === "runtime_url") && isValidRuntimeUrl(val)) {
      out.engineUrl = val;
    } else if ((key === "disc_url" || key === "image_url" || key === "url") && isValidDiscUrl(val)) {
      out.discUrl = val;
    } else if (key === "total_bytes" || key === "size_bytes") {
      const n = Number.parseInt(val, 10);
      if (Number.isFinite(n) && n > 0) out.totalBytes = n;
    }
  }
  return out;
}

export interface StudioServerHealthResponse {
  ok?: boolean;
  service?: string;
  version?: string;
  engineUrl?: string;
  engine_url?: string;
  discBytes?: number;
  disc_bytes?: number;
  discAttached?: boolean;
  disc_attached?: boolean;
}

function normalizeServerBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

/**
 * Probes a `bof3-studio-server` instance at `<base>/api/v1/health` (same-origin when baseUrl is "").
 * Fails silently when running on static GitHub Pages so local File.slice() fallback is seamless.
 */
export async function probeStudioServer(
  baseUrl = "",
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; autoDetected?: boolean } = {},
): Promise<StudioServerInput> {
  const cleanBase = normalizeServerBase(baseUrl);
  if (cleanBase && !isValidRuntimeUrl(cleanBase)) return { kind: "none" };
  const healthUrl = `${cleanBase}/api/v1/health`;
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== "function") return { kind: "none" };

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout !== "undefined"
      ? setTimeout(() => controller.abort(), opts.timeoutMs ?? 1600)
      : undefined;

  try {
    const res = await fetchFn(healthUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller?.signal,
    });
    if (!res.ok) return { kind: "none" };
    const ct = res.headers?.get?.("content-type") ?? "";
    if (ct && !ct.includes("json")) return { kind: "none" };
    const data = (await res.json()) as StudioServerHealthResponse;
    if (!data || data.ok === false) return { kind: "none" };
    const rawEngine = data.engineUrl ?? data.engine_url;
    const engineUrl = rawEngine
      ? rawEngine.startsWith("/") && cleanBase
        ? `${cleanBase}${rawEngine}`
        : rawEngine
      : cleanBase
        ? `${cleanBase}/runtime/`
        : "/runtime/";
    const discBytes = data.discBytes ?? data.disc_bytes ?? 0;
    return {
      kind: "connected",
      url: cleanBase,
      engineUrl,
      discBytes: Number.isFinite(discBytes) && discBytes > 0 ? discBytes : undefined,
      version: data.version,
      autoDetected: Boolean(opts.autoDetected),
      label: cleanBase ? labelFromUrl(cleanBase) : "Same-origin Studio Server",
    };
  } catch {
    return { kind: "none" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function loadPersistedInputs(): StudioInputsState {
  try {
    const raw = window.localStorage.getItem(INPUTS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_INPUTS_STATE };
    const meta = JSON.parse(raw) as PersistedInputsMeta;
    const studioServer: StudioServerInput =
      meta.studioServerUrl && isValidRuntimeUrl(meta.studioServerUrl)
        ? {
            kind: "connected",
            url: normalizeServerBase(meta.studioServerUrl),
            engineUrl: `${normalizeServerBase(meta.studioServerUrl)}/runtime/`,
            autoDetected: false,
            label: labelFromUrl(meta.studioServerUrl),
          }
        : { kind: "none" };
    const engine: EngineRuntimeInput =
      meta.engineUrl && isValidRuntimeUrl(meta.engineUrl)
        ? { kind: "url", url: meta.engineUrl, label: labelFromUrl(meta.engineUrl) }
        : { kind: "none" };
    const disc: DiscInput =
      meta.discUrl && isValidDiscUrl(meta.discUrl)
        ? {
            kind: "url",
            url: meta.discUrl,
            manifestType: meta.discManifestType === "sources.toml" ? "sources.toml" : "range",
            totalBytes: meta.discTotalBytes ?? 0,
            label: labelFromUrl(meta.discUrl),
          }
        : { kind: "none" };
    return { studioServer, engine, disc, mods: [], saves: [] };
  } catch {
    return { ...EMPTY_INPUTS_STATE };
  }
}

export function savePersistedInputs(state: StudioInputsState): void {
  try {
    const meta: PersistedInputsMeta = {};
    if (state.studioServer.kind === "connected" && state.studioServer.url) {
      meta.studioServerUrl = state.studioServer.url;
    }
    if (state.engine.kind === "url") meta.engineUrl = state.engine.url;
    if (state.disc.kind === "url") {
      meta.discUrl = state.disc.url;
      meta.discManifestType = state.disc.manifestType;
      meta.discTotalBytes = state.disc.totalBytes;
    }
    if (!meta.studioServerUrl && !meta.engineUrl && !meta.discUrl) {
      window.localStorage.removeItem(INPUTS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(INPUTS_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    /* ignore storage limits or private mode */
  }
}

export function labelFromUrl(url: string): string {
  try {
    const u = new URL(url, "https://raulcorreia7.github.io/bof3-previews/");
    const tail = u.pathname.split("/").filter(Boolean).slice(-2).join("/");
    return tail ? `${u.host}/${tail}` : u.host;
  } catch {
    return url;
  }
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

export function attachDiscFiles(files: ByteSliceSource[]): DiscInput {
  if (files.length === 0) return { kind: "none" };
  const mapped = files.map((f) => makeLocalInputFile(f));
  const totalBytes = mapped.reduce((acc, f) => acc + f.size, 0);
  // Prefer primary .bin / .iso / .bfs / .cue label
  const primary =
    mapped.find((f) => /\.(bin|iso|bfs)$/i.test(f.name)) ??
    mapped.find((f) => /\.cue$/i.test(f.name)) ??
    mapped[0]!;
  return {
    kind: "local",
    files: mapped,
    primaryName: primary.name,
    totalBytes,
  };
}

export function countActiveInputs(state: StudioInputsState): number {
  let count = 0;
  if (state.studioServer.kind === "connected") count += 1;
  if (state.engine.kind !== "none") count += 1;
  if (state.disc.kind !== "none") count += 1;
  count += state.mods.length;
  count += state.saves.length;
  return count;
}

export function hasLiveEngineReady(state: StudioInputsState): boolean {
  if (state.studioServer.kind === "connected") return true;
  return state.engine.kind !== "none" && state.disc.kind !== "none";
}

export function resolveLiveRuntimeUrl(state: StudioInputsState): string | undefined {
  if (state.engine.kind === "url") return state.engine.url;
  if (state.engine.kind === "local") return state.engine.entryUrl;
  if (state.studioServer.kind === "connected") return state.studioServer.engineUrl;
  return undefined;
}

export function buildPlaySlicePayload(
  stage: Bof3StageScenePayload,
  studioServer?: StudioServerInput,
): Bof3PlaySlicePayload {
  const sliceId = `${stage.kind}:${stage.id.replace(/[^a-zA-Z0-9._:/-]/g, "-")}`;
  const stateUrl =
    studioServer?.kind === "connected"
      ? `${normalizeServerBase(studioServer.url)}/api/v1/slices/${encodeURIComponent(sliceId)}/state`
      : undefined;
  return {
    sliceId,
    title: stage.title,
    pr: stage.pr,
    scene: stage.scene,
    area: stage.area,
    encounter: stage.encounter,
    spell:
      stage.kind === "spell"
        ? {
            id: stage.id,
            abilityId: stage.abilityId,
            bmagicId: stage.bmagicId,
            auraIndex: stage.auraIndex,
          }
        : undefined,
    preset: stage.preset,
    aspect: stage.aspect,
    settings: stage.videoSettings,
    stateUrl,
    cli: stage.cli,
    toml: stage.toml,
  };
}

export function buildMountInputsMessage(state: StudioInputsState): Bof3MountInputsMessage {
  const disc: Bof3MountInputsMessage["disc"] =
    state.disc.kind === "local"
      ? {
          kind: "local",
          name: state.disc.primaryName,
          totalBytes: state.disc.totalBytes,
          files: state.disc.files.map((f) => ({ name: f.name, size: f.size })),
        }
      : state.disc.kind === "url"
        ? {
            kind: "url",
            url: state.disc.url,
            manifestType: state.disc.manifestType,
            totalBytes: state.disc.totalBytes,
          }
        : { kind: "none" };

  return {
    type: "bof3:mount-inputs",
    disc,
    mods: state.mods.map((m) => ({ id: m.id, name: m.name, size: m.size })),
    saves: state.saves.map((s) => ({ id: s.id, name: s.name, size: s.size })),
  };
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0.0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

export function formatStreamTelemetry(telemetry: StreamTelemetry): string {
  const streamed = formatBytesCompact(telemetry.streamedBytes);
  const total =
    telemetry.totalDiscBytes > 0 ? formatBytesCompact(telemetry.totalDiscBytes) : "Auto";
  return `Streamed: ${streamed} / ${total} | Cache Hit ${telemetry.cacheHitPct}%`;
}

/**
 * Zero-copy partial byte-range server with bounded LRU cache.
 * Serves local File.slice() ranges AND HTTP Range requests on demand without ever
 * copying a 650 MB disc image into browser RAM.
 */
export class ByteRangeStreamHost {
  private readonly cache = new Map<string, Uint8Array>();
  private cacheBytes = 0;
  private readonly maxCacheBytes: number;
  private readonly fetchImpl: typeof fetch;
  private state: StudioInputsState;
  private telemetry: StreamTelemetry;

  constructor(
    initialState: StudioInputsState,
    opts: { maxCacheBytes?: number; fetchImpl?: typeof fetch } = {},
  ) {
    this.state = initialState;
    this.maxCacheBytes = opts.maxCacheBytes ?? 32 * 1024 * 1024;
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
    this.telemetry = {
      ...EMPTY_TELEMETRY,
      totalDiscBytes: this.computeTotalDiscBytes(initialState),
    };
  }

  private computeTotalDiscBytes(st: StudioInputsState): number {
    if (st.disc.kind === "local" || st.disc.kind === "url") return st.disc.totalBytes;
    if (st.studioServer.kind === "connected" && st.studioServer.discBytes) {
      return st.studioServer.discBytes;
    }
    return 0;
  }

  updateState(next: StudioInputsState): void {
    const discChanged = next.disc !== this.state.disc;
    this.state = next;
    if (discChanged) {
      this.cache.clear();
      this.cacheBytes = 0;
      this.telemetry = {
        ...EMPTY_TELEMETRY,
        totalDiscBytes: this.computeTotalDiscBytes(next),
      };
    } else {
      this.telemetry = {
        ...this.telemetry,
        totalDiscBytes: this.computeTotalDiscBytes(next),
      };
    }
  }

  getTelemetry(): StreamTelemetry {
    return { ...this.telemetry };
  }

  mergeRuntimeTelemetry(msg: Bof3TelemetryMessage): StreamTelemetry {
    this.telemetry = {
      ...this.telemetry,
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
      if (name) {
        const match = this.state.disc.files.find((f) => f.name === name);
        if (match) return match.source;
      }
      const primary =
        this.state.disc.files.find((f) => /\.(bin|iso|bfs)$/i.test(f.name)) ??
        this.state.disc.files[0];
      return primary?.source ?? null;
    }
    const pool = resource === "mod" ? this.state.mods : this.state.saves;
    if (name) {
      return pool.find((f) => f.name === name)?.source ?? null;
    }
    return pool[0]?.source ?? null;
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

  async handleReadRange(req: Bof3ReadRangeRequest): Promise<Bof3ReadRangeResponse> {
    const offset = Math.max(0, Math.floor(req.offset));
    const requestedLen = Math.max(0, Math.floor(req.length));
    const cacheKey = `${req.resource}:${req.name ?? ""}:${offset}:${requestedLen}`;

    this.telemetry.rangeRequests += 1;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      // Refresh LRU position
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      this.telemetry.cacheHits += 1;
      this.telemetry.cacheHitPct = Math.round(
        (this.telemetry.cacheHits / this.telemetry.rangeRequests) * 100,
      );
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

    // 1. Local zero-copy File.slice() path
    const localSrc = this.resolveLocalSource(req.resource, req.name);
    if (localSrc) {
      const clampedStart = Math.min(offset, localSrc.size);
      const clampedEnd = Math.min(clampedStart + requestedLen, localSrc.size);
      const sliced = localSrc.slice(clampedStart, clampedEnd);
      const buffer = await sliced.arrayBuffer();
      const view = new Uint8Array(buffer);
      this.telemetry.streamedBytes += view.byteLength;
      if (req.resource === "disc" && localSrc.size > this.telemetry.totalDiscBytes) {
        this.telemetry.totalDiscBytes = localSrc.size;
      }
      this.telemetry.cacheHitPct = Math.round(
        (this.telemetry.cacheHits / this.telemetry.rangeRequests) * 100,
      );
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

    // 2. Remote HTTP Range-capable disc URL path
    if (req.resource === "disc" && this.state.disc.kind === "url") {
      const endByte = Math.max(offset, offset + Math.max(1, requestedLen) - 1);
      const response = await this.fetchImpl(this.state.disc.url, {
        headers: { Range: `bytes=${offset}-${endByte}` },
      });
      if (!response.ok && response.status !== 206) {
        return {
          type: "bof3:read-range-result",
          requestId: req.requestId,
          ok: false,
          offset,
          length: 0,
          totalSize: this.telemetry.totalDiscBytes,
          cacheHit: false,
          error: `HTTP ${response.status} while streaming byte range`,
        };
      }
      const contentRange = response.headers?.get?.("content-range") ?? "";
      const totalMatch = /\/(\d+)$/.exec(contentRange);
      const totalSize = totalMatch
        ? Number.parseInt(totalMatch[1]!, 10)
        : this.telemetry.totalDiscBytes;
      if (totalSize > 0) this.telemetry.totalDiscBytes = totalSize;

      const buffer = await response.arrayBuffer();
      const view = new Uint8Array(buffer);
      this.telemetry.streamedBytes += view.byteLength;
      this.telemetry.cacheHitPct = Math.round(
        (this.telemetry.cacheHits / this.telemetry.rangeRequests) * 100,
      );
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

    this.telemetry.cacheHitPct = Math.round(
      (this.telemetry.cacheHits / this.telemetry.rangeRequests) * 100,
    );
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

function parseTomlVideoSettings(toml: string): {
  videoSettings: Record<string, string | number | boolean>;
  abilityId?: number;
  bmagicId?: number;
  auraIndex?: number;
} {
  const videoSettings: Record<string, string | number | boolean> = {};
  let inVideo = false;
  let abilityId: number | undefined;
  let bmagicId: number | undefined;
  let auraIndex: number | undefined;

  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      inVideo = line.toLowerCase() === "[video]";
      continue;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const rawVal = line.slice(eq + 1).trim();

    let parsed: string | number | boolean;
    if (rawVal === "true") parsed = true;
    else if (rawVal === "false") parsed = false;
    else if (/^-?\d+(\.\d+)?$/.test(rawVal)) parsed = Number(rawVal);
    else parsed = rawVal.replace(/^"|"$/g, "");

    if (key === "preview_ability" && typeof parsed === "number") abilityId = parsed;
    else if (key === "preview_bmagic" && typeof parsed === "number") bmagicId = parsed;
    else if (key === "preview_aura" && typeof parsed === "number") auraIndex = parsed;
    else if (inVideo) videoSettings[key] = parsed;
  }

  return { videoSettings, abilityId, bmagicId, auraIndex };
}

function parseCliFlags(cli: string): {
  preset: string;
  aspect?: string;
  internalRes?: number;
  renderer: string;
} {
  const presetMatch = /--preset\s+([^\s]+)/.exec(cli);
  const aspectMatch = /--widescreen\s+([^\s]+)/.exec(cli);
  const resMatch = /--internal-res\s+(\d+)/.exec(cli);
  const rendererMatch = /--renderer\s+([^\s]+)/.exec(cli);
  return {
    preset: presetMatch?.[1] ?? "modern-hd",
    aspect: aspectMatch?.[1],
    internalRes: resMatch ? Number.parseInt(resMatch[1]!, 10) : undefined,
    renderer: rendererMatch?.[1] ?? "vulkan",
  };
}

function parseSceneIdentifiers(scene?: string): { area?: string; encounter?: string } {
  if (!scene) return {};
  if (/^fight[_/]/i.test(scene) || /^battle[_/]/i.test(scene)) {
    return { encounter: scene };
  }
  return { area: scene };
}

function parseVblank(entry?: PreviewEntry): number | undefined {
  if (!entry) return undefined;
  for (const list of [entry.settings, entry.metrics]) {
    for (const item of list) {
      if (item.key === "vblank") {
        const n = Number.parseInt(item.value.replace(/,/g, ""), 10);
        if (Number.isFinite(n)) return n;
      }
    }
  }
  return undefined;
}

export function buildStageSceneFromTrack(
  track: PreviewTrack,
  asset?: TrackAssetItem | null,
): Bof3StageScenePayload {
  const entry = asset?.entry ?? track.entries[0];
  const repro: ReproSnippet = buildTrackRepro(track, entry);
  const flags = parseCliFlags(repro.cli);
  const parsed = parseTomlVideoSettings(repro.toml);
  const ids = parseSceneIdentifiers(entry?.scene);

  return {
    kind: "track",
    project: track.project,
    id: entry ? `${track.id}/${entry.id}` : track.id,
    title: asset ? asset.title : cleanDisplayTitle(track.title),
    pr: track.pr,
    area: ids.area,
    encounter: ids.encounter,
    scene: entry?.scene,
    vblank: parseVblank(entry),
    preset:
      typeof parsed.videoSettings.scene_preset === "string"
        ? parsed.videoSettings.scene_preset
        : flags.preset,
    aspect: flags.aspect,
    internalRes:
      typeof parsed.videoSettings.internal_res === "number"
        ? parsed.videoSettings.internal_res
        : flags.internalRes,
    renderer: flags.renderer,
    videoSettings: parsed.videoSettings,
    cli: repro.cli,
    toml: repro.toml,
  };
}

export function buildStageSceneFromMatrix(
  dataset: MatrixDataset,
  scene: MatrixScene,
  permId: string | null,
  scale: string,
): Bof3StageScenePayload {
  const repro = buildMatrixRepro(dataset, scene, permId, scale);
  const flags = parseCliFlags(repro.cli);
  const parsed = parseTomlVideoSettings(repro.toml);
  const ids = parseSceneIdentifiers(scene.id);

  return {
    kind: "matrix",
    project: dataset.project,
    id: `${dataset.id}/${scene.id}`,
    title: `${scene.label}${permId ? ` (${permId})` : ""}`,
    area: ids.area,
    encounter: ids.encounter,
    scene: scene.id,
    preset:
      typeof parsed.videoSettings.scene_preset === "string"
        ? parsed.videoSettings.scene_preset
        : flags.preset,
    aspect: flags.aspect,
    internalRes:
      typeof parsed.videoSettings.internal_res === "number"
        ? parsed.videoSettings.internal_res
        : flags.internalRes,
    renderer: flags.renderer,
    videoSettings: parsed.videoSettings,
    cli: repro.cli,
    toml: repro.toml,
  };
}

export function buildStageSceneFromSpell(spell: SpellItem): Bof3StageScenePayload {
  const repro = buildSpellRepro(spell);
  const flags = parseCliFlags(repro.cli);
  const parsed = parseTomlVideoSettings(repro.toml);

  return {
    kind: "spell",
    project: "enhanced",
    id: spell.id,
    title:
      spell.abilityId !== null
        ? `${String(spell.abilityId).padStart(3, "0")} ${spell.name}`
        : spell.name,
    pr: "#282",
    scene: spell.family,
    vblank: spell.vblank,
    abilityId: parsed.abilityId ?? spell.abilityId,
    bmagicId: parsed.bmagicId,
    auraIndex: parsed.auraIndex,
    preset:
      typeof parsed.videoSettings.scene_preset === "string"
        ? parsed.videoSettings.scene_preset
        : flags.preset,
    renderer: flags.renderer,
    videoSettings: parsed.videoSettings,
    cli: repro.cli,
    toml: repro.toml,
  };
}
