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

export interface StudioServerEngineInfo {
  id: string;
  label: string;
  url: string;
}

export interface StudioServerModInfo {
  id: string;
  name: string;
  size?: number;
}

export type StudioServerInput =
  | { kind: "none" }
  | {
      kind: "connected";
      url: string;
      engineUrl?: string;
      discUrl?: string;
      discSerial?: string;
      discBytes?: number;
      engines?: StudioServerEngineInfo[];
      serverMods?: StudioServerModInfo[];
      version?: string;
      autoDetected: boolean;
      label: string;
    };

export const STUDIO_SERVER_PRESETS: readonly { label: string; url: string; hint: string }[] = [
  { label: "Local Studio", url: "http://127.0.0.1:8765", hint: "127.0.0.1:8765" },
  { label: "Local Alt", url: "http://127.0.0.1:8787", hint: "127.0.0.1:8787" },
];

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

export interface Bof3MountedMessage {
  type: "bof3:mounted";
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

export interface Bof3LoadStatePayload {
  sliceId?: string;
  stateUrl?: string;
  state?: ArrayBuffer | Uint8Array;
  preset?: string;
  aspect?: string;
  settings?: Record<string, string | number | boolean>;
  videoSettings?: Record<string, string | number | boolean>;
  area?: string | number;
  encounter?: string | number;
  spell?:
    | {
        id?: string;
        abilityId?: number | null;
        bmagicId?: number;
        auraIndex?: number;
      }
    | number;
}

export interface Bof3LoadStateMessage {
  type: "bof3:load-state";
  payload: Bof3LoadStatePayload;
}

export interface Bof3StateLoadedMessage {
  type: "bof3:state-loaded";
  sliceId?: string;
}

export interface Bof3StateUnloadedMessage {
  type: "bof3:state-unloaded";
  reason?: "stop" | "switch" | string;
}

export interface Bof3ErrorMessage {
  type: "bof3:error";
  message?: string;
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

export const BOF3_EMBED_PROTOCOL_MESSAGES = [
  "bof3:ready",
  "bof3:mount-inputs",
  "bof3:stage-scene",
  "bof3:apply-settings",
  "bof3:read-range",
  "bof3:play-slice",
  "bof3:load-state",
  "bof3:unload-state",
  "bof3:telemetry",
] as const;

export type Bof3EmbedProtocolMessageType = (typeof BOF3_EMBED_PROTOCOL_MESSAGES)[number];

export type Bof3OutboundRuntimeMessage =
  | Bof3MountInputsMessage
  | Bof3StageSceneMessage
  | Bof3ApplySettingsMessage
  | Bof3PlaySliceMessage
  | Bof3LoadStateMessage
  | Bof3UnloadStateMessage
  | Bof3ReadRangeResponse;

export type Bof3InboundRuntimeMessage =
  | Bof3ReadyMessage
  | Bof3MountedMessage
  | Bof3StateLoadedMessage
  | Bof3StateUnloadedMessage
  | Bof3ErrorMessage
  | Bof3ReadRangeRequest
  | Bof3TelemetryMessage;

export type Bof3RuntimeMessage = Bof3OutboundRuntimeMessage | Bof3InboundRuntimeMessage;

export type LiveRuntimePhase =
  | "waiting"
  | "ready"
  | "mounted"
  | "loading"
  | "loaded"
  | "unloaded"
  | "error";

export interface LiveRuntimeProtocolState {
  phase: LiveRuntimePhase;
  runtimeReady: boolean;
  inputsMounted: boolean;
  loadedSliceId: string | null;
  statusLabel: string;
  errorMessage: string | null;
}

export const INITIAL_LIVE_RUNTIME_STATE: LiveRuntimeProtocolState = {
  phase: "waiting",
  runtimeReady: false,
  inputsMounted: false,
  loadedSliceId: null,
  statusLabel: "Waiting for engine handshake...",
  errorMessage: null,
};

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
  disc?: boolean;
  engineUrl?: string;
  engine_url?: string;
  discBytes?: number;
  disc_bytes?: number;
  discAttached?: boolean;
  disc_attached?: boolean;
}

interface StudioDiscInfoResponse {
  serial?: string;
  total_bytes?: number;
  totalBytes?: number;
  sector_size?: number;
}

type RawServerEngineEntry =
  | string
  | {
      id?: string;
      name?: string;
      label?: string;
      url?: string;
      path?: string;
      shell?: string;
      entry?: string;
    };

interface StudioEnginesResponse {
  engines?: RawServerEngineEntry[];
}

type RawServerModEntry =
  | string
  | {
      id?: string;
      name?: string;
      filename?: string;
      size?: number;
      bytes?: number;
    };

interface StudioModsListResponse {
  packs?: RawServerModEntry[];
  mods?: RawServerModEntry[];
}

function normalizeServerBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function resolveServerPath(cleanBase: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const rel = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return cleanBase ? `${cleanBase}${rel}` : rel;
}

function normalizeEnginePath(pathOrUrl: string): string {
  const hashIdx = pathOrUrl.indexOf("#");
  const withoutHash = hashIdx >= 0 ? pathOrUrl.slice(0, hashIdx) : pathOrUrl;
  const hash = hashIdx >= 0 ? pathOrUrl.slice(hashIdx + 1) : undefined;
  const queryIdx = withoutHash.indexOf("?");
  const pathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : undefined;
  const isDirectoryPath =
    !pathname.endsWith("/") && !/\.(?:html?|mjs|js|wasm)$/i.test(pathname);
  const normalizedPath = isDirectoryPath ? `${pathname}/` : pathname;
  return `${normalizedPath}${query !== undefined ? `?${query}` : ""}${hash !== undefined ? `#${hash}` : ""}`;
}

function normalizeEngineEntry(
  cleanBase: string,
  raw: RawServerEngineEntry,
  index: number,
): StudioServerEngineInfo | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const rawTarget =
      trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `/engines/${trimmed}`;
    const url = resolveServerPath(cleanBase, normalizeEnginePath(rawTarget));
    return { id: trimmed, label: trimmed, url };
  }
  const target =
    raw.url ??
    raw.path ??
    (raw.shell ? `/engines/${raw.shell.replace(/^\/+/, "")}` : undefined) ??
    (raw.entry ? `/engines/${raw.entry.replace(/^\/+/, "")}` : undefined) ??
    (raw.id ? `/engines/${raw.id.replace(/^\/+/, "")}` : undefined);
  if (!target) return null;
  const id = raw.id ?? raw.name ?? raw.shell ?? `engine-${index}`;
  const label = raw.label ?? raw.name ?? raw.id ?? labelFromUrl(target);
  return { id, label, url: resolveServerPath(cleanBase, normalizeEnginePath(target)) };
}

function normalizeModEntry(raw: RawServerModEntry, index: number): StudioServerModInfo | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? { id: trimmed, name: trimmed } : null;
  }
  const name = raw.name ?? raw.filename ?? raw.id;
  if (!name) return null;
  return {
    id: raw.id ?? `${name}-${index}`,
    name,
    size: raw.size ?? raw.bytes,
  };
}

async function fetchJsonOptional<T>(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<T | null> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout !== "undefined"
      ? setTimeout(() => controller.abort(), timeoutMs)
      : undefined;
  try {
    const res = await fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    const ct = res.headers?.get?.("content-type") ?? "";
    if (ct && !ct.includes("json")) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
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

  const data = await fetchJsonOptional<StudioServerHealthResponse>(
    healthUrl,
    fetchFn,
    opts.timeoutMs ?? 1600,
  );
  if (!data || data.ok === false) return { kind: "none" };

  const rawEngine = data.engineUrl ?? data.engine_url;
  const engineUrl = rawEngine
    ? resolveServerPath(cleanBase, rawEngine)
    : resolveServerPath(cleanBase, "/runtime/");
  const discBytes = data.discBytes ?? data.disc_bytes ?? 0;
  const hasDisc = Boolean(
    data.disc === true || data.discAttached === true || data.disc_attached === true || discBytes > 0,
  );

  return {
    kind: "connected",
    url: cleanBase,
    engineUrl,
    discUrl: hasDisc ? resolveServerPath(cleanBase, "/api/v1/disc/bin") : undefined,
    discBytes: Number.isFinite(discBytes) && discBytes > 0 ? discBytes : undefined,
    version: data.version,
    autoDetected: Boolean(opts.autoDetected),
    label: cleanBase ? labelFromUrl(cleanBase) : "Same-origin Studio Server",
  };
}

/**
 * Full zero-config Studio Server discovery: probes `/api/v1/health` first and, when healthy,
 * queries `/api/v1/disc/info`, `/api/v1/engines`, and `/api/v1/mods/list` in parallel.
 * Returns `{ kind: "none" }` cleanly on 404 static hosts without firing extra requests.
 */
export async function discoverStudioServer(
  baseUrl = "",
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; autoDetected?: boolean } = {},
): Promise<StudioServerInput> {
  const base = await probeStudioServer(baseUrl, opts);
  if (base.kind !== "connected") return base;

  const cleanBase = normalizeServerBase(baseUrl);
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 1800;

  const [discInfo, enginesRes, modsRes] = await Promise.all([
    fetchJsonOptional<StudioDiscInfoResponse>(
      `${cleanBase}/api/v1/disc/info`,
      fetchFn,
      timeoutMs,
    ),
    fetchJsonOptional<StudioEnginesResponse>(
      `${cleanBase}/api/v1/engines`,
      fetchFn,
      timeoutMs,
    ),
    fetchJsonOptional<StudioModsListResponse>(
      `${cleanBase}/api/v1/mods/list`,
      fetchFn,
      timeoutMs,
    ),
  ]);

  const engines: StudioServerEngineInfo[] = (enginesRes?.engines ?? [])
    .map((entry, idx) => normalizeEngineEntry(cleanBase, entry, idx))
    .filter((entry): entry is StudioServerEngineInfo => entry !== null);

  const serverMods: StudioServerModInfo[] = (modsRes?.packs ?? modsRes?.mods ?? [])
    .map((entry, idx) => normalizeModEntry(entry, idx))
    .filter((entry): entry is StudioServerModInfo => entry !== null);

  const discBytes = discInfo?.total_bytes ?? discInfo?.totalBytes ?? base.discBytes;
  const discSerial = discInfo?.serial?.trim() || base.discSerial;
  const hasDisc = Boolean(discInfo || base.discUrl || (discBytes && discBytes > 0));
  const discUrl = hasDisc ? resolveServerPath(cleanBase, "/api/v1/disc/bin") : undefined;
  const defaultEngineUrl = engines[0]?.url ?? base.engineUrl;

  return {
    ...base,
    engineUrl: defaultEngineUrl,
    discUrl,
    discSerial,
    discBytes: discBytes && Number.isFinite(discBytes) && discBytes > 0 ? discBytes : undefined,
    engines,
    serverMods,
  };
}

/**
 * Auto-wires discovered Studio Server disc and engine endpoints onto `StudioInputsState`
 * without overriding explicitly attached local/custom user sources.
 */
export function autoWireStudioServer(
  prev: StudioInputsState,
  server: StudioServerInput,
): StudioInputsState {
  if (server.kind !== "connected") {
    return { ...prev, studioServer: server };
  }

  let nextDisc = prev.disc;
  if (nextDisc.kind === "none" && server.discUrl) {
    nextDisc = {
      kind: "url",
      url: server.discUrl,
      manifestType: "range",
      totalBytes: server.discBytes ?? 0,
      label: server.discSerial
        ? `${server.discSerial} (Studio Server)`
        : `${server.label} Disc`,
    };
  }

  let nextEngine = prev.engine;
  const discoveredEngine = server.engines?.[0];
  if (nextEngine.kind === "none" && (discoveredEngine || server.engineUrl)) {
    const engineUrl = discoveredEngine?.url ?? server.engineUrl!;
    nextEngine = {
      kind: "url",
      url: engineUrl,
      label: discoveredEngine?.label ?? labelFromUrl(engineUrl),
    };
  }

  return {
    ...prev,
    studioServer: server,
    disc: nextDisc,
    engine: nextEngine,
  };
}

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
const MOD_PACK_RE = /\.(pk4|zip)$/i;
const SAVE_FILE_RE = /\.(mcr|mcd|srm|bof3save|sav)$/i;
const ENGINE_SHELL_HTML_RE = /\.html?$/i;
const ENGINE_ASSET_RE = /\.(wasm|js|mjs)$/i;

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
  const rawDiscImages: ByteSliceSource[] = [];
  const cueFiles: ByteSliceSource[] = [];
  const modFiles: ByteSliceSource[] = [];
  const saveFiles: ByteSliceSource[] = [];
  const htmlFiles: ByteSliceSource[] = [];
  const wasmAssets: ByteSliceSource[] = [];

  for (const file of files) {
    const name = file.name;
    if (CUE_FILE_RE.test(name)) {
      cueFiles.push(file);
    } else if (DISC_IMAGE_RE.test(name)) {
      rawDiscImages.push(file);
    } else if (MOD_PACK_RE.test(name)) {
      modFiles.push(file);
    } else if (SAVE_FILE_RE.test(name)) {
      saveFiles.push(file);
    } else if (ENGINE_SHELL_HTML_RE.test(name)) {
      htmlFiles.push(file);
    } else if (ENGINE_ASSET_RE.test(name)) {
      wasmAssets.push(file);
    }
  }

  // Filter out tiny unrelated .bin files when a real disc image (>= 10 MB) is present
  const largeDiscImages = rawDiscImages.filter((f) => f.size >= 10 * 1024 * 1024);
  const discImages = largeDiscImages.length > 0 ? largeDiscImages : rawDiscImages;
  const discFiles: ByteSliceSource[] = [...cueFiles, ...discImages];

  // Only treat HTML/JS files as a local WASM engine shell if a .wasm binary is also present
  const hasWasm = wasmAssets.some((f) => /\.wasm$/i.test(f.name));
  const engineFiles: ByteSliceSource[] = hasWasm ? [...htmlFiles, ...wasmAssets] : [];
  const engineEntryFile = hasWasm
    ? (htmlFiles.find((f) => /^index\.html?$/i.test(f.name)) ?? htmlFiles[0])
    : undefined;
  const engineEntryUrl = engineEntryFile ? opts.createObjectUrl?.(engineEntryFile) : undefined;

  const counts = {
    disc: discFiles.length,
    mods: modFiles.length,
    saves: saveFiles.length,
    engine: engineFiles.length,
  };

  const parts: string[] = [];
  if (counts.disc > 0) parts.push(`${counts.disc} disc file${counts.disc === 1 ? "" : "s"}`);
  if (counts.mods > 0) parts.push(`${counts.mods} mod${counts.mods === 1 ? "" : "s"}`);
  if (counts.saves > 0) parts.push(`${counts.saves} save${counts.saves === 1 ? "" : "s"}`);
  if (counts.engine > 0) parts.push(`WASM engine`);

  return {
    folderName: opts.folderName,
    discFiles,
    modFiles,
    saveFiles,
    engineFiles,
    engineEntryFile,
    engineEntryUrl,
    counts,
    summaryLabel: parts.length > 0 ? parts.join(" · ") : "No supported game files detected",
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

export function applyLocalFolderScan(
  prev: StudioInputsState,
  scan: LocalFolderScanResult,
): StudioInputsState {
  const disc = scan.discFiles.length > 0 ? attachDiscFiles(scan.discFiles) : prev.disc;
  const mods =
    scan.modFiles.length > 0
      ? dedupeLocalFiles(
          prev.mods,
          scan.modFiles.map((f) => makeLocalInputFile(f)),
        )
      : prev.mods;
  const saves =
    scan.saveFiles.length > 0
      ? dedupeLocalFiles(
          prev.saves,
          scan.saveFiles.map((f) => makeLocalInputFile(f)),
        )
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

const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".cache"]);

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
      const nested = await collectDirectoryFiles(entry, depth + 1, maxDepth);
      out.push(...nested);
    }
  }
  return out;
}

/**
 * Opens the native File System Access API folder picker when available.
 * Returns `null` if unavailable (caller falls back to `<input webkitdirectory>`),
 * or `{ cancelled: true }` if the user dismissed the dialog.
 */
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
    const files = await collectDirectoryFiles(dirHandle);
    return { supported: true, cancelled: false, folderName: dirHandle.name, files };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { supported: true, cancelled: true };
    }
    return { supported: false };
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
  const trimmed = url.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("./")) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed, "https://raulcorreia7.github.io/bof3-previews/");
    const tail = u.pathname.split("/").filter(Boolean).slice(-2).join("/");
    return tail ? `${u.host}/${tail}` : u.host;
  } catch {
    return trimmed;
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
  // Prefer primary .bin / .iso / .img / .bfs / .cue label
  const primary =
    mapped.find((f) => /\.(bin|iso|img|bfs)$/i.test(f.name)) ??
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

/**
 * Ensures embedded WASM runtimes receive `?embed=studio` so the shell activates
 * the `bof3:*` Studio bridge instead of the standalone drop-zone UI.
 */
export function resolveStudioEmbedUrl(runtimeUrl: string | undefined): string | undefined {
  if (!runtimeUrl) return undefined;
  if (/^(?:blob|data):/i.test(runtimeUrl)) return runtimeUrl;
  const hashIdx = runtimeUrl.indexOf("#");
  const withoutHash = hashIdx >= 0 ? runtimeUrl.slice(0, hashIdx) : runtimeUrl;
  const hash = hashIdx >= 0 ? runtimeUrl.slice(hashIdx + 1) : undefined;
  const queryIdx = withoutHash.indexOf("?");
  const pathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : "";
  const params = new URLSearchParams(query);
  if (!params.has("embed")) {
    params.set("embed", "studio");
  }
  const nextQuery = params.toString();
  return `${pathname}${nextQuery ? `?${nextQuery}` : ""}${hash !== undefined ? `#${hash}` : ""}`;
}

export function resolveRuntimeOrigin(
  runtimeUrl: string | undefined,
  baseHref?: string,
): string | null {
  if (!runtimeUrl) return null;
  try {
    const parsed = baseHref ? new URL(runtimeUrl, baseHref) : new URL(runtimeUrl);
    if (parsed.protocol === "blob:") {
      return parsed.origin && parsed.origin !== "null" ? parsed.origin : null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin && parsed.origin !== "null" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export function isAllowedRuntimeOrigin(
  eventOrigin: string,
  expectedOrigin: string | null,
): boolean {
  return Boolean(expectedOrigin && expectedOrigin !== "null" && eventOrigin === expectedOrigin);
}

export function buildLoadStatePayload(input: Bof3LoadStatePayload): Bof3LoadStatePayload {
  const sliceId = input.sliceId?.trim() || undefined;
  const stateUrl = input.stateUrl?.trim() || undefined;
  const state = input.state;
  if (!state && !stateUrl && !sliceId) {
    throw new Error("bof3:load-state requires state, stateUrl, or sliceId");
  }
  const payload: Bof3LoadStatePayload = {};
  if (sliceId) payload.sliceId = sliceId;
  if (stateUrl) payload.stateUrl = stateUrl;
  if (state) payload.state = state;
  if (input.preset !== undefined) payload.preset = input.preset;
  if (input.aspect !== undefined) payload.aspect = input.aspect;
  if (input.settings !== undefined) payload.settings = input.settings;
  if (input.videoSettings !== undefined) payload.videoSettings = input.videoSettings;
  if (input.area !== undefined) payload.area = input.area;
  if (input.encounter !== undefined) payload.encounter = input.encounter;
  if (input.spell !== undefined) payload.spell = input.spell;
  return payload;
}

export function buildLoadStateMessage(input: Bof3LoadStatePayload): Bof3LoadStateMessage {
  return {
    type: "bof3:load-state",
    payload: buildLoadStatePayload(input),
  };
}

export interface PostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

export function postLoadStateMessage(
  target: PostMessageTarget | null | undefined,
  targetOrigin: string | null,
  input: Bof3LoadStatePayload,
): Bof3LoadStateMessage | null {
  if (!target || !targetOrigin || targetOrigin === "*" || targetOrigin === "null") {
    return null;
  }
  if (resolveRuntimeOrigin(targetOrigin) !== targetOrigin) {
    return null;
  }
  const message = buildLoadStateMessage(input);
  target.postMessage(message, targetOrigin);
  return message;
}

export function reduceLiveRuntimeMessage(
  prev: LiveRuntimeProtocolState,
  msg: Bof3InboundRuntimeMessage,
): LiveRuntimeProtocolState {
  switch (msg.type) {
    case "bof3:ready":
      return {
        ...prev,
        phase: "ready",
        runtimeReady: true,
        statusLabel: "Live runtime connected",
        errorMessage: null,
      };
    case "bof3:mounted":
      return {
        ...prev,
        phase: "mounted",
        runtimeReady: true,
        inputsMounted: true,
        statusLabel: "Inputs mounted",
        errorMessage: null,
      };
    case "bof3:state-loaded": {
      const sliceId =
        typeof msg.sliceId === "string" && msg.sliceId.trim()
          ? msg.sliceId.trim()
          : prev.loadedSliceId;
      return {
        ...prev,
        phase: "loaded",
        runtimeReady: true,
        loadedSliceId: sliceId,
        statusLabel: sliceId ? `State loaded (${sliceId})` : "State loaded",
        errorMessage: null,
      };
    }
    case "bof3:state-unloaded": {
      const reason = typeof msg.reason === "string" ? msg.reason.trim() : "";
      return {
        ...prev,
        phase: "unloaded",
        loadedSliceId: null,
        statusLabel: reason === "switch" ? "Switching slice..." : "State unloaded",
        errorMessage: null,
      };
    }
    case "bof3:error": {
      const detail =
        typeof msg.message === "string" && msg.message.trim()
          ? msg.message.trim()
          : "Runtime reported an error";
      return {
        ...prev,
        phase: "error",
        statusLabel: `Runtime error: ${detail}`,
        errorMessage: detail,
      };
    }
    default:
      return prev;
  }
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
