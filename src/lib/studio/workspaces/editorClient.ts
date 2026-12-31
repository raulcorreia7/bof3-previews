// Lazy-loaded typed client for Engine Editor ABI v1 live-edit routes, Luau live reload,
// workspace undo/redo, and schema-1 Mod Store endpoints.

import type {
  EngineEntityRecord,
  EngineLogEntry,
  EngineModeRequest,
  EngineStatusResponse,
  LuauTemplateKind,
  LuauTemplateResponse,
  LuauValidationResponse,
  ModCatalogDoc,
  ModInstallRequest,
  ModStateDoc,
  StudioHistoryResponse,
} from "./schema.ts";

export interface EditorWorkspaceClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function normalizeBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function joinUrl(base: string, path: string): string {
  return base ? `${base}${path}` : path;
}

export class EditorWorkspaceClient {
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: EditorWorkspaceClientOptions = {}) {
    this.base = normalizeBase(opts.baseUrl ?? "");
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = opts.timeoutMs ?? 4000;
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T | null> {
    if (typeof this.fetchImpl !== "function") return null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    try {
      const resp = await this.fetchImpl(joinUrl(this.base, path), {
        ...init,
        signal: ctrl?.signal,
      });
      if (!resp.ok) return null;
      return (await resp.json()) as T;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private get<T>(path: string): Promise<T | null> {
    return this.requestJson<T>(path);
  }

  private post<T>(path: string, body: unknown): Promise<T | null> {
    return this.requestJson<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  // --- PIE Lifecycle ---

  getEngineStatus(): Promise<EngineStatusResponse | null> {
    return this.get<EngineStatusResponse>("/api/v1/studio/engine/status");
  }

  setEngineMode(action: EngineModeRequest["action"], dt?: number): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/mode", {
      action,
      ...(dt !== undefined ? { dt } : {}),
    });
  }

  setTimeScale(timeScale: number): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/time-scale", {
      time_scale: timeScale,
    });
  }

  // --- Entities & Inspector ---

  async listEntities(): Promise<EngineEntityRecord[]> {
    const res = await this.get<EngineEntityRecord[] | { entities?: EngineEntityRecord[]; prototypes?: EngineEntityRecord[] }>(
      "/api/v1/studio/engine/entities",
    );
    if (!res) return [];
    if (Array.isArray(res)) return res;
    if (Array.isArray(res.entities)) return res.entities;
    if (Array.isArray(res.prototypes)) return res.prototypes;
    return [];
  }

  getEntity(id: number): Promise<EngineEntityRecord | null> {
    return this.get<EngineEntityRecord>(`/api/v1/studio/engine/entity?id=${encodeURIComponent(String(id))}`);
  }

  setEntity(id: number, jsonText: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/entity", { id, json: jsonText });
  }

  setComponent(id: number, component: string, jsonText: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/component", {
      id,
      component,
      json: jsonText,
    });
  }

  spawnEntity(prefab: Record<string, unknown>): Promise<{ ok?: boolean; id?: number; entity?: EngineEntityRecord } | null> {
    return this.post<{ ok?: boolean; id?: number; entity?: EngineEntityRecord }>("/api/v1/studio/engine/entity/spawn", {
      prefab,
    });
  }

  duplicateEntity(id: number): Promise<{ ok?: boolean; id?: number } | null> {
    return this.post<{ ok?: boolean; id?: number }>("/api/v1/studio/engine/entity/duplicate", { id });
  }

  destroyEntity(id: number): Promise<{ ok?: boolean } | null> {
    return this.post<{ ok?: boolean }>("/api/v1/studio/engine/entity/destroy", { id });
  }

  // --- Workspace History Undo / Redo ---

  getHistory(): Promise<StudioHistoryResponse | null> {
    return this.get<StudioHistoryResponse>("/api/v1/studio/history");
  }

  undo(): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/history/undo", {});
  }

  redo(): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/history/redo", {});
  }

  // --- Shader, Asset, Luau & DevConsole Live Reload ---

  reloadAsset(path: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/reload-asset", { path });
  }

  getLuauTemplate(kind: LuauTemplateKind, modId = "studio.live"): Promise<LuauTemplateResponse | null> {
    const qs = new URLSearchParams({ kind, mod_id: modId });
    return this.get<LuauTemplateResponse>(`/api/v1/studio/luau/template?${qs.toString()}`);
  }

  validateLuau(source: string): Promise<LuauValidationResponse | null> {
    return this.post<LuauValidationResponse>("/api/v1/studio/luau/validate", { source });
  }

  execScript(source: string): Promise<{ ok?: boolean; result?: unknown; logs?: EngineLogEntry[] } | null> {
    return this.post<{ ok?: boolean; result?: unknown; logs?: EngineLogEntry[] }>("/api/v1/studio/engine/script", {
      source,
    });
  }

  execCommand(command: string): Promise<{ ok?: boolean; reply?: string } | null> {
    return this.post<{ ok?: boolean; reply?: string }>("/api/v1/studio/engine/command", { command });
  }

  async drainLogs(): Promise<EngineLogEntry[]> {
    const res = await this.get<EngineLogEntry[]>("/api/v1/studio/engine/logs");
    return Array.isArray(res) ? res : [];
  }

  listSubsystems(): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>("/api/v1/studio/engine/subsystems");
  }

  selectSubsystem(kind: string, backend: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/subsystem", { kind, backend });
  }

  getStateDomain(domain: string): Promise<Record<string, unknown> | null> {
    return this.get<Record<string, unknown>>(`/api/v1/studio/engine/state?domain=${encodeURIComponent(domain)}`);
  }

  setStateDomain(domain: string, patchJson: string): Promise<Record<string, unknown> | null> {
    return this.post<Record<string, unknown>>("/api/v1/studio/engine/state", {
      domain,
      json: patchJson,
    });
  }

  // --- Schema-1 Mod Store ---

  getModCatalog(): Promise<ModCatalogDoc | null> {
    return this.get<ModCatalogDoc>("/api/v1/mods/catalog");
  }

  getModState(): Promise<ModStateDoc | null> {
    return this.get<ModStateDoc>("/api/v1/mods/state");
  }

  setModState(state: ModStateDoc): Promise<ModStateDoc | null> {
    return this.post<ModStateDoc>("/api/v1/mods/state", state);
  }

  installMod(req: ModInstallRequest): Promise<{ ok?: boolean; pack?: unknown; state?: ModStateDoc } | null> {
    return this.post<{ ok?: boolean; pack?: unknown; state?: ModStateDoc }>("/api/v1/mods/install", req);
  }
}
