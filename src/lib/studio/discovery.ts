import { compareVersions, validateStrict } from "compare-versions";
import {
  STUDIO_SERVER_PRESETS,
  type DiscInput,
  type EngineRuntimeInput,
  type InputOrigin,
  type StudioInputsState,
  type StudioServerEngineInfo,
  type StudioServerInput,
  type StudioServerModInfo,
} from "./types.ts";

const INPUTS_STORAGE_KEY = "bof3-previews-inputs-v1";

export function defaultStudioServerBase(secure: boolean, origin: string): string {
  return secure && origin !== "null" ? "" : STUDIO_SERVER_PRESETS[0]!.url;
}

interface PersistedInputsMeta {
  studioServerUrl?: string;
  engineUrl?: string;
  discUrl?: string;
  discManifestType?: "range" | "sources.toml";
  discTotalBytes?: number;
}

export interface StudioServerHealthResponse {
  ok?: boolean;
  service?: string;
  version?: string;
  disc?: boolean;
  slices?: boolean;
  slicesAvailable?: boolean;
  slices_available?: boolean;
  mods?: boolean;
  studio?: boolean;
  native_editor?: boolean;
  default_engine?: string | null;
  defaultEngine?: string | null;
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
      version?: string;
      timestamp?: string | number;
      latest?: boolean;
    };

interface StudioEnginesResponse {
  engines?: RawServerEngineEntry[];
  entries?: RawServerEngineEntry[];
  default?: string | null;
  latest?: string | null;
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

export interface StudioCapabilities {
  available: boolean;
  schema: number;
  studio: boolean;
  workspaces: string[];
  engineBackend?: string;
  binaryWs?: boolean;
  discAttached: boolean;
  staticUi: boolean;
}

export interface StudioWorkspaceStats {
  logical_assets?: number;
  unique_blobs?: number;
  saved_bytes?: number;
  [key: string]: unknown;
}

export interface StudioAssetSummary {
  id: string;
  kind?: string;
  path?: string;
  size?: number;
  [key: string]: unknown;
}

export interface StudioLayerSummary {
  id: string;
  name?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

export interface StudioApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function isLocalIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((v) => v > 255)) return false;
  const [a, b] = octets as [number, number, number, number];
  return (
    a === 127 ||
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".lan") ||
    host.endsWith(".ts.net")
  ) {
    return true;
  }
  return isLocalIpv4(host);
}

export function isValidRuntimeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("./") || trimmed.startsWith("/") || trimmed.startsWith("blob:")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" || (parsed.protocol === "http:" && isLocalHost(parsed.hostname))
    );
  } catch {
    return false;
  }
}

export function isValidDiscUrl(raw: string): boolean {
  return isValidRuntimeUrl(raw);
}

function applySourcesTomlEntry(
  out: { engineUrl?: string; discUrl?: string; totalBytes?: number },
  key: string,
  val: string,
): void {
  if ((key === "engine_url" || key === "runtime_url") && isValidRuntimeUrl(val)) {
    out.engineUrl = val;
  } else if ((key === "disc_url" || key === "image_url" || key === "url") && isValidDiscUrl(val)) {
    out.discUrl = val;
  } else if (key === "total_bytes" || key === "size_bytes") {
    const n = Number.parseInt(val, 10);
    if (Number.isFinite(n) && n > 0) out.totalBytes = n;
  }
}

export function parseSourcesToml(text: string): {
  engineUrl?: string;
  discUrl?: string;
  totalBytes?: number;
} {
  const out: { engineUrl?: string; discUrl?: string; totalBytes?: number } = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    applySourcesTomlEntry(out, key, val);
  }
  return out;
}

function normalizeServerBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function resolveServerPath(cleanBase: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const rel = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return cleanBase ? `${cleanBase}${rel}` : rel;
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

function normalizeEnginePath(pathOrUrl: string): string {
  const hashIdx = pathOrUrl.indexOf("#");
  const withoutHash = hashIdx >= 0 ? pathOrUrl.slice(0, hashIdx) : pathOrUrl;
  const hash = hashIdx >= 0 ? pathOrUrl.slice(hashIdx + 1) : undefined;
  const queryIdx = withoutHash.indexOf("?");
  const pathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : undefined;
  const isDirectoryPath = !pathname.endsWith("/") && !/\.(?:html?|mjs|js|wasm)$/i.test(pathname);
  const normalizedPath = isDirectoryPath ? `${pathname}/` : pathname;
  return `${normalizedPath}${query !== undefined ? `?${query}` : ""}${hash !== undefined ? `#${hash}` : ""}`;
}

function normalizeEngineEntry(
  cleanBase: string,
  raw: RawServerEngineEntry,
): StudioServerEngineInfo | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const target =
      trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `/engines/${trimmed}`;
    return {
      id: trimmed,
      label: trimmed,
      url: normalizeEnginePath(resolveServerPath(cleanBase, target)),
    };
  }
  const target =
    raw.url ??
    raw.path ??
    (raw.shell ? `/engines/${raw.shell.replace(/^\/+/, "")}` : undefined) ??
    (raw.entry ? `/engines/${raw.entry.replace(/^\/+/, "")}` : undefined) ??
    (raw.id ? `/engines/${raw.id.replace(/^\/+/, "")}` : undefined);
  if (!target) return null;
  const id = raw.id ?? raw.name ?? raw.shell ?? target;
  const label = raw.label ?? raw.name ?? raw.id ?? labelFromUrl(target);
  return {
    id, label, url: normalizeEnginePath(resolveServerPath(cleanBase, target)),
    version: raw.version, timestamp: raw.timestamp, latest: raw.latest,
  };
}

function engineVersion(engine: StudioServerEngineInfo): string | undefined {
  const version = engine.version?.replace(/^v/, "") ??
    engine.id.match(/(?:^|[-_/])v?(\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)(?=\/|$)/)?.[1];
  return version && validateStrict(version) ? version : undefined;
}

function engineTime(engine: StudioServerEngineInfo): number {
  const time = engine.timestamp ?? engine.id.match(/\d{4}-\d{2}-\d{2}(?:T[\d:]+Z)?/)?.[0];
  if (typeof time === "number") return time < 1e12 ? time * 1000 : time;
  return time ? Date.parse(time) || 0 : 0;
}

function preferredEngine(engines: StudioServerEngineInfo[] = []): StudioServerEngineInfo | undefined {
  return engines.toSorted((a, b) => {
    if (Boolean(a.latest) !== Boolean(b.latest)) return a.latest ? -1 : 1;
    const av = engineVersion(a);
    const bv = engineVersion(b);
    const version = av && bv ? compareVersions(bv, av) : Number(!!bv) - Number(!!av);
    if (version) return version;
    const time = engineTime(b) - engineTime(a);
    if (time) return time;
    const keyA = [a.id, a.url, a.label].join("\0");
    const keyB = [b.id, b.url, b.label].join("\0");
    return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
  })[0];
}

function normalizeModEntry(raw: RawServerModEntry, index: number): StudioServerModInfo | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? { id: trimmed, name: trimmed } : null;
  }
  const name = raw.name ?? raw.filename ?? raw.id;
  if (!name) return null;
  return { id: raw.id ?? `${name}-${index}`, name, size: raw.size ?? raw.bytes };
}

async function fetchJsonOptional<T>(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  init?: RequestInit,
): Promise<T | null> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout !== "undefined"
      ? setTimeout(() => controller.abort(), timeoutMs)
      : undefined;
  try {
    const res = await fetchFn(url, {
      method: init?.method ?? "GET",
      headers: { Accept: "application/json", ...init?.headers },
      body: init?.body,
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

function resolveHealth(data: StudioServerHealthResponse) {
  const rawEngine = (data.engineUrl ?? data.engine_url)?.trim() || undefined;
  const discBytes = data.discBytes ?? data.disc_bytes ?? 0;
  const hasDisc = Boolean(
    data.disc || data.discAttached || data.disc_attached || discBytes > 0,
  );
  const hasSlices = Boolean(
    data.slices || data.slicesAvailable || data.slices_available,
  );
  const hasMods = Boolean(data.mods ?? data.studio);
  return { rawEngine, discBytes, hasDisc, hasSlices, hasMods };
}

function discoverDisc(
  cleanBase: string,
  discInfo: StudioDiscInfoResponse | null,
  health: ReturnType<typeof resolveHealth>,
) {
  const discBytes = discInfo?.total_bytes ?? discInfo?.totalBytes ?? health.discBytes;
  const discSerial = discInfo?.serial?.trim() || undefined;
  const hasDisc = Boolean(health.hasDisc || discInfo || (discBytes && discBytes > 0));

  return {
    discUrl: hasDisc ? resolveServerPath(cleanBase, "/api/v1/disc/range") : undefined,
    discSerial,
    discBytes: discBytes && Number.isFinite(discBytes) && discBytes > 0 ? discBytes : undefined,
    hasDisc,
  };
}

function discoverEngines(
  cleanBase: string,
  enginesRes: StudioEnginesResponse | null,
  health: ReturnType<typeof resolveHealth>,
) {
  const rawEntries =
    Array.isArray(enginesRes?.entries) && enginesRes.entries.length > 0
      ? enginesRes.entries
      : (enginesRes?.engines ?? []);
  const engines = rawEntries
    .map((entry) => normalizeEngineEntry(cleanBase, entry))
    .filter((entry): entry is StudioServerEngineInfo => entry !== null);

  const latestRaw = enginesRes?.latest?.trim();
  const preferredFromLatest = latestRaw
    ? normalizeEnginePath(resolveServerPath(cleanBase, latestRaw))
    : undefined;
  const defaultId = enginesRes?.default?.trim();
  const preferredFromDefault = defaultId
    ? engines.find((e) => e.id === defaultId || e.label === defaultId)?.url
    : undefined;

  const healthUrl = health.rawEngine
    ? normalizeEnginePath(resolveServerPath(cleanBase, health.rawEngine))
    : undefined;
  const engineUrl = preferredFromLatest ?? preferredFromDefault ?? healthUrl ?? preferredEngine(engines)?.url;
  return { engines, engineUrl };
}

function engineLabel(url: string, engines: StudioServerEngineInfo[] = []): string {
  const match = engines.find((engine) => engine.url === url);
  if (match) return match.label;
  const latest = url.endsWith("/engines/latest/") && engines.find((engine) => engine.latest);
  return latest ? `${latest.label} (latest)` : labelFromUrl(url);
}

export function autoWireStudioServer(
  prev: StudioInputsState,
  server: StudioServerInput,
): StudioInputsState {
  if (server.kind !== "connected") {
    return { ...prev, studioServer: server };
  }

  let nextDisc = prev.disc;
  const canAutoWireDisc =
    nextDisc.kind === "none" || (nextDisc.kind === "url" && nextDisc.origin === "auto");
  if (canAutoWireDisc && server.discUrl) {
    nextDisc = {
      kind: "url",
      url: server.discUrl,
      manifestType: "range",
      totalBytes: server.discBytes ?? 0,
      origin: "auto",
      label: server.discSerial
        ? `${server.discSerial} (Studio Server)`
        : `${server.label} Disc`,
    };
  }

  let nextEngine = prev.engine;
  const canAutoWireEngine =
    nextEngine.kind === "none" || (nextEngine.kind === "url" && nextEngine.origin === "auto");
  const preferredUrl = server.engineUrl ?? preferredEngine(server.engines)?.url;
  if (canAutoWireEngine && preferredUrl) {
    nextEngine = {
      kind: "url",
      url: preferredUrl,
      origin: "auto",
      label: engineLabel(preferredUrl, server.engines),
    };
  }

  return { ...prev, studioServer: server, disc: nextDisc, engine: nextEngine };
}

function readStoredInputsMeta(): PersistedInputsMeta {
  try {
    const raw =
      typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage.getItem(INPUTS_STORAGE_KEY)
        : null;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedInputsMeta;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function loadPersistedInputs(search?: string): StudioInputsState {
  let studioServer: StudioServerInput = { kind: "none" };
  let engine: EngineRuntimeInput = { kind: "none" };
  let disc: DiscInput = { kind: "none" };

  const meta = readStoredInputsMeta();
  if (meta.studioServerUrl && isValidRuntimeUrl(meta.studioServerUrl)) {
    studioServer = {
      kind: "connected",
      url: normalizeServerBase(meta.studioServerUrl),
      autoDetected: false,
      origin: "user",
      label: labelFromUrl(meta.studioServerUrl),
    };
  }
  if (meta.engineUrl && isValidRuntimeUrl(meta.engineUrl)) {
    engine = {
      kind: "url",
      url: meta.engineUrl,
      origin: "user",
      label: labelFromUrl(meta.engineUrl),
    };
  }
  if (meta.discUrl && isValidDiscUrl(meta.discUrl)) {
    disc = {
      kind: "url",
      url: meta.discUrl,
      manifestType: meta.discManifestType === "sources.toml" ? "sources.toml" : "range",
      totalBytes: meta.discTotalBytes ?? 0,
      origin: "user",
      label: labelFromUrl(meta.discUrl),
    };
  }

  const rawSearch = search ?? (typeof window !== "undefined" ? window.location.search : "");
  if (rawSearch) {
    const params = new URLSearchParams(rawSearch);
    const serverOverride = (params.get("studio") ?? params.get("server") ?? "").trim();
    if (serverOverride && isValidRuntimeUrl(serverOverride)) {
      const clean = normalizeServerBase(serverOverride);
      studioServer = {
        kind: "connected",
        url: clean,
        autoDetected: false,
        origin: "query",
        label: `${labelFromUrl(clean)} (query)`,
      };
    }
    const engineOverride = (params.get("engine") ?? params.get("runtime") ?? "").trim();
    if (engineOverride && isValidRuntimeUrl(engineOverride)) {
      engine = {
        kind: "url",
        url: engineOverride,
        origin: "query",
        label: `${labelFromUrl(engineOverride)} (query)`,
      };
    }
  }

  return { studioServer, engine, disc, mods: [], saves: [] };
}

/**
 * Persists ONLY explicit `"user"` overrides to localStorage.
 * Auto-discovered endpoints (`origin: "auto"`) and ephemeral URL query overrides (`origin: "query"`)
 * never poison localStorage, and query overrides never wipe previously saved user settings.
 */
export function savePersistedInputs(state: StudioInputsState): void {
  try {
    if (typeof globalThis.localStorage === "undefined") return;
    const prev = readStoredInputsMeta();
    const meta: PersistedInputsMeta = {};

    if (state.studioServer.kind === "connected") {
      if (state.studioServer.origin === "user" && state.studioServer.url) {
        meta.studioServerUrl = state.studioServer.url;
      } else if (state.studioServer.origin === "query" && prev.studioServerUrl) {
        meta.studioServerUrl = prev.studioServerUrl;
      }
    }

    if (state.engine.kind === "url") {
      if (state.engine.origin === "user") {
        meta.engineUrl = state.engine.url;
      } else if (state.engine.origin === "query" && prev.engineUrl) {
        meta.engineUrl = prev.engineUrl;
      }
    }

    if (state.disc.kind === "url") {
      if (state.disc.origin === "user") {
        meta.discUrl = state.disc.url;
        meta.discManifestType = state.disc.manifestType;
        meta.discTotalBytes = state.disc.totalBytes;
      } else if (state.disc.origin === "query" && prev.discUrl) {
        meta.discUrl = prev.discUrl;
        meta.discManifestType = prev.discManifestType;
        meta.discTotalBytes = prev.discTotalBytes;
      }
    }

    if (!meta.studioServerUrl && !meta.engineUrl && !meta.discUrl) {
      globalThis.localStorage.removeItem(INPUTS_STORAGE_KEY);
    } else {
      globalThis.localStorage.setItem(INPUTS_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    /* ignore storage limits or private mode */
  }
}

const UNAVAILABLE_CAPABILITIES: StudioCapabilities = {
  available: false,
  schema: 1,
  studio: false,
  workspaces: [],
  discAttached: false,
  staticUi: false,
};

/**
 * Shallow, typed client for the unified `/api/v1/capabilities` and `/api/v1/studio/*`
 * contract. Degrades cleanly on static hosts (404 returns `{ available: false }` or `null`).
 */
export class StudioApiClient {
  private readonly cleanBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs?: number;
  private readonly validBase: boolean;

  constructor(opts: StudioApiClientOptions = {}) {
    this.cleanBase = normalizeServerBase(opts.baseUrl ?? "");
    this.validBase = this.cleanBase === "" || isValidRuntimeUrl(this.cleanBase);
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = opts.timeoutMs;
  }

  private get<T>(path: string, timeoutMs = this.timeoutMs ?? 2400): Promise<T | null> {
    if (!this.validBase || typeof this.fetchImpl !== "function") return Promise.resolve(null);
    return fetchJsonOptional<T>(
      resolveServerPath(this.cleanBase, path),
      this.fetchImpl,
      timeoutMs,
    );
  }

  private post<T>(path: string, payload: unknown): Promise<T | null> {
    if (!this.validBase || typeof this.fetchImpl !== "function") return Promise.resolve(null);
    return fetchJsonOptional<T>(
      resolveServerPath(this.cleanBase, path),
      this.fetchImpl,
      this.timeoutMs ?? 2400,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
  }

  async discover(opts: { autoDetected?: boolean; origin?: InputOrigin } = {}): Promise<StudioServerInput> {
    const cleanBase = this.cleanBase;
    const data = await this.get<StudioServerHealthResponse>("/api/v1/health", this.timeoutMs ?? 1600);
    if (!data || data.ok === false) return { kind: "none" };

    const health = resolveHealth(data);
    const origin: InputOrigin = opts.origin ?? (opts.autoDetected ? "auto" : "user");

    const timeoutMs = this.timeoutMs ?? 1800;

    const [discInfo, enginesRes, modsRes] = await Promise.all([
      health.hasDisc
        ? this.get<StudioDiscInfoResponse>("/api/v1/disc/info", timeoutMs)
        : Promise.resolve(null),
      this.get<StudioEnginesResponse>("/api/v1/engines", timeoutMs),
      health.hasMods
        ? this.get<StudioModsListResponse>("/api/v1/mods/list", timeoutMs)
        : Promise.resolve(null),
    ]);

    const serverMods = (modsRes?.packs ?? modsRes?.mods ?? [])
      .map((entry, idx) => normalizeModEntry(entry, idx))
      .filter((entry): entry is StudioServerModInfo => entry !== null);

    return {
      kind: "connected",
      url: cleanBase,
      ...discoverEngines(cleanBase, enginesRes, health),
      ...discoverDisc(cleanBase, discInfo, health),
      hasSlices: health.hasSlices,
      hasMods: health.hasMods,
      nativeEditor: data.native_editor === true,
      version: data.version,
      autoDetected: Boolean(opts.autoDetected),
      origin,
      label: cleanBase ? labelFromUrl(cleanBase) : "Same-origin Studio Server",
      serverMods,
    };
  }

  async probeCapabilities(): Promise<StudioCapabilities> {
    const raw = await this.get<{
      schema?: number;
      studio?: boolean;
      workspaces?: string[];
      engine_backend?: string;
      binary_ws?: boolean;
      disc_attached?: boolean;
      static_ui?: boolean;
    }>("/api/v1/capabilities");
    if (!raw || raw.studio !== true) return { ...UNAVAILABLE_CAPABILITIES };
    return {
      available: true,
      schema: raw.schema ?? 1,
      studio: true,
      workspaces: Array.isArray(raw.workspaces) ? raw.workspaces : [],
      engineBackend: raw.engine_backend,
      binaryWs: raw.binary_ws,
      discAttached: Boolean(raw.disc_attached),
      staticUi: Boolean(raw.static_ui),
    };
  }

  getStats(): Promise<StudioWorkspaceStats | null> {
    return this.get<StudioWorkspaceStats>("/api/v1/studio/stats");
  }

  getWorkspaceMode(): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>("/api/v1/studio/workspace/mode");
  }

  async listAssets(query?: string, kind?: string): Promise<{ assets: StudioAssetSummary[] } | null> {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (kind) params.set("kind", kind);
    const qs = params.toString();
    const res = await this.get<StudioAssetSummary[] | { assets?: StudioAssetSummary[] }>(
      `/api/v1/studio/assets${qs ? `?${qs}` : ""}`,
    );
    if (!res) return null;
    return Array.isArray(res) ? { assets: res } : { assets: res.assets ?? [] };
  }

  getAssetHex(path: string, len = 256): Promise<Record<string, unknown> | null> {
    const params = new URLSearchParams({ path, len: String(len) });
    return this.get<Record<string, unknown>>(`/api/v1/studio/asset/hex?${params.toString()}`);
  }

  getLayers(): Promise<{ stack?: { layers?: StudioLayerSummary[] }; layers?: StudioLayerSummary[]; diff?: unknown } | null> {
    return this.get<{ stack?: { layers?: StudioLayerSummary[] }; layers?: StudioLayerSummary[]; diff?: unknown }>(
      "/api/v1/studio/layers",
    );
  }

  mutateLayers(payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/layers", payload);
  }

  getHistory(): Promise<{ dirty?: boolean; undo?: string[]; redo?: string[] } | null> {
    return this.get<{ dirty?: boolean; undo?: string[]; redo?: string[] }>("/api/v1/studio/history");
  }

  undo(): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/history/undo", {});
  }

  redo(): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/history/redo", {});
  }

  getRenderOverrides(): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>("/api/v1/studio/render-overrides");
  }

  saveRenderOverrides(doc: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/render-overrides", doc);
  }

  getSubstitutions(): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>("/api/v1/studio/substitutions");
  }

  registerSubstitution(payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/substitutions/register", payload);
  }

  removeSubstitution(id: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/substitutions/remove", { id });
  }

  simulateScaling(payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/scaling/simulate", payload);
  }

  getEngineStatus(): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>("/api/v1/studio/engine/status");
  }

  setEngineMode(action: "play" | "pause" | "stop" | "step" | "hot_reload"): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/mode", { action });
  }

  buildEngineFrameUrl(w = 320, h = 180): string {
    return resolveServerPath(this.cleanBase, `/api/v1/studio/engine/frame?w=${w}&h=${h}`);
  }

  buildEngineWsUrl(w = 320, h = 180, hz = 30, pageHref?: string): string | null {
    if (!this.validBase) return null;
    try {
      const httpUrl = resolveServerPath(
        this.cleanBase,
        `/api/v1/studio/engine/ws?w=${w}&h=${h}&hz=${hz}`,
      );
      const base = pageHref ?? (typeof window === "undefined"
        ? STUDIO_SERVER_PRESETS[0]!.url
        : defaultStudioServerBase(window.isSecureContext, window.location.origin) || window.location.href);
      const parsed = new URL(httpUrl, base);
      parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
      return parsed.toString();
    } catch {
      return null;
    }
  }
}
