// Lazy-loaded typed client for Engine Editor ABI v1 live-edit routes, Luau live reload,
// workspace undo/redo, and schema-1 Mod Store endpoints.

import * as z from "zod/mini";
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

// Bit positions follow ENGINE_INPUT_* in the C11 game ABI.
export const EDITOR_BUTTONS = {
  Up: 1 << 0,
  Down: 1 << 1,
  Left: 1 << 2,
  Right: 1 << 3,
  Confirm: 1 << 4,
  Cancel: 1 << 5,
  Menu: 1 << 6,
} as const;

export type EditorButton = keyof typeof EDITOR_BUTTONS;
export type EditorRenderer = "software" | "gpu";
type CommandResult = { ok?: boolean; reply?: string } | null;
const opposite: Partial<Record<EditorButton, EditorButton>> = {
  Up: "Down", Down: "Up", Left: "Right", Right: "Left",
};

export function toggleEditorButton(held: number, button: EditorButton): number {
  const other = opposite[button];
  return (held ^ EDITOR_BUTTONS[button]) & ~(other ? EDITOR_BUTTONS[other] : 0);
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
  private lastCommand: Promise<CommandResult> = Promise.resolve(null);

  constructor(opts: EditorWorkspaceClientOptions = {}) {
    this.base = normalizeBase(opts.baseUrl ?? "");
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.timeoutMs = opts.timeoutMs ?? 4000;
  }

  private async request<T>(path: string, init?: RequestInit, onError?: (message: string) => T, decode?: (response: Response) => Promise<T | null>): Promise<T | null> {
    if (typeof this.fetchImpl !== "function") return null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    try {
      const resp = await this.fetchImpl(joinUrl(this.base, path), {
        ...init,
        signal: ctrl?.signal,
      });
      if (!resp.ok) {
        if (!onError) return null;
        const body = await resp.json().catch(() => null);
        return onError(typeof body?.error === "string" ? body.error : `HTTP ${resp.status}`);
      }
      return decode ? await decode(resp) : await resp.json() as T;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private get<T>(path: string): Promise<T | null> {
    return this.request<T>(path);
  }

  private post<T>(path: string, body: unknown, options?: { keepalive?: boolean; onError?: (message: string) => T; decode?: (response: Response) => Promise<T | null> }): Promise<T | null> {
    return this.request<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: options?.keepalive,
    }, options?.onError, options?.decode);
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

  async readField(): Promise<Field | null> {
    const result = await this.post<unknown>("/api/v1/studio/engine/field", {});
    return fieldPage.safeParse(result).data ?? null;
  }

  exportFieldMod(title: string, patch: ReturnType<typeof fieldDocument>, controlScript?: string) {
    return this.post("/api/v1/studio/engine/field/mod", { title, patch, control_script: controlScript }, {
      decode: async response => {
        if (response.headers.get("content-type") !== "application/zip") return null;
        const disposition = response.headers.get("content-disposition");
        const filename = disposition?.match(/filename="([a-z0-9._-]+\.zip)"/i)?.[1] ?? `area-${patch.area}.zip`;
        return { filename, blob: await response.blob() };
      },
    });
  }

  getLuauTemplate(kind: LuauTemplateKind, modId = "studio.live"): Promise<LuauTemplateResponse | null> {
    const qs = new URLSearchParams({ kind, mod_id: modId });
    return this.get<LuauTemplateResponse>(`/api/v1/studio/luau/template?${qs.toString()}`);
  }

  validateLuau(source: string): Promise<LuauValidationResponse | null> {
    return this.post<LuauValidationResponse>("/api/v1/studio/luau/validate", { source });
  }

  execScript(source: string): Promise<{ error?: string; ok?: boolean; result?: unknown; logs?: EngineLogEntry[] } | null> {
    return this.post<{ error?: string; ok?: boolean; result?: unknown; logs?: EngineLogEntry[] }>(
      "/api/v1/studio/engine/script", { source }, { onError: (error) => ({ ok: false, error }) },
    );
  }

  execCommand(command: string): Promise<CommandResult> {
    // A rapid release must reach the host after its corresponding press.
    this.lastCommand = this.lastCommand.then(async () => {
      const result = await this.post<CommandResult>("/api/v1/studio/engine/command", { command }, {
        keepalive: command === "editor.input 0",
        onError: (message) => ({ ok: false, reply: message }),
      });
      // The console can reject a command after the transport accepted it.
      return result?.ok && result.reply?.startsWith("err:") ? { ...result, ok: false } : result;
    });
    return this.lastCommand;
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

const coordinate = { x: z.number(), z: z.number() };
function commandData(result: CommandResult): unknown {
  if (!result?.ok || !result.reply) return null;
  try {
    return JSON.parse(result.reply);
  } catch {
    return null;
  }
}

async function sceneQuery(editor: EditorWorkspaceClient, command: string) {
  return commandData(await editor.execCommand(command));
}

export async function pickField(editor: EditorWorkspaceClient, x: number, y: number) {
  const hit = await sceneQuery(editor, `field_pick ${x.toFixed(6)} ${y.toFixed(6)}`);
  return fieldPick.safeParse(hit).data ?? null;
}

export async function projectField(editor: EditorWorkspaceClient, item: { x:number; y:number; z:number; id?:number }): Promise<FieldProjection | null> {
  const id = "id" in item ? ` ${item.id}` : "";
  const data = await sceneQuery(editor, `field_project ${item.x} ${item.y} ${item.z}${id}`);
  const value = projection.safeParse(data).data;
  return value ? { ...value, model: "id" in item } : null;
}

const point = z.tuple([z.number(), z.number()]);
const bounds = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const projection = z.object({
  origin: point, x: point, y: point, z: point, bounds: z.optional(bounds),
  actors: z.optional(z.array(z.object({ id: z.int(), bounds, party: z.optional(z.boolean()) }))),
});
export type FieldProjection = z.infer<typeof projection> & { model: boolean };
export type Axis = "x" | "y" | "z";
const fieldPick = z.union([z.object({ id: z.int(), vertex: z.optional(z.int()) }), z.object({ x: z.int(), z: z.int() })]);
const fieldPage = z.object({
  area: z.int(),
  width: z.int().check(z.positive(), z.maximum(1024)),
  height: z.int().check(z.positive(), z.maximum(1024)),
  next: z.int().check(z.nonnegative()),
  player: z.object(coordinate),
  cells: z.array(z.object({
    x: z.int(), z: z.int(), y: z.number(), code: z.int(), grid: z.int(),
    corners: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  })),
  models: z.array(z.object({
    ...coordinate, id: z.int(), name: z.string(), y: z.number(), yaw: z.number(), scale: z.number(),
    modelIndex: z.optional(z.int()), scriptBytes: z.optional(z.int()), conditions: z.optional(z.int()),
  })),
});
export type Field = z.infer<typeof fieldPage>;
export type FieldItem = Field["cells"][number] | Field["models"][number];

const vector = z.tuple([z.number(), z.number(), z.number()]);
const index = z.int().check(z.nonnegative());
const vertexSchema = z.object({
  ...coordinate, id: index, y: z.number(), local: vector, original: vector, screen: z.nullable(point),
});
const geometryPage = z.object({
  id: index, next: index, vertices: z.array(vertexSchema), triangles: z.array(z.tuple([index, index, index])),
});
export type Geometry = z.infer<typeof geometryPage>;
export type MeshVertex = z.infer<typeof vertexSchema>;

export async function readGeometry(editor: EditorWorkspaceClient, model: number, signal?: AbortSignal) {
  const mesh: Geometry = { id: model, vertices: [], triangles: [], next: 0 };
  do {
    if (signal?.aborted) return null;
    const result = await sceneQuery(editor, `field_geometry ${model} ${mesh.next}`);
    const page = geometryPage.safeParse(result).data;
    if (!page || page.id !== model || (page.next && page.next <= mesh.next)) return null;
    for (const vertex of page.vertices) {
      if (vertex.id !== mesh.vertices.length) return null;
      mesh.vertices.push(vertex);
    }
    mesh.triangles.push(...page.triangles);
    mesh.next = page.next;
  } while (mesh.next);
  return mesh.vertices.length && mesh.triangles.every(t => t.every(i => i < mesh.vertices.length)) ? mesh : null;
}

export function movedVertex(result: CommandResult, id: number) {
  const point = vertexSchema.safeParse(commandData(result)).data;
  return point?.id === id ? point : null;
}

export function vertexEdit(id: number, point: MeshVertex) {
  return { id, vertex: point.id, local: point.local };
}

export type FieldEdit = FieldItem | ReturnType<typeof vertexEdit>;

export interface StudioDraft {
  script: string;
  savedScript: string;
  modTitle?: string;
  area?: number;
  changes: { before: FieldEdit; after: FieldEdit }[];
  cursor: number;
  saved: number;
  server?: string;
}

export function fieldCommand(item: FieldEdit, world?: MeshVertex): string {
  if ("vertex" in item && world) return `field_vertex ${item.id} ${item.vertex} ${world.x} ${world.y} ${world.z}`;
  if ("vertex" in item) return `field_vertex ${item.id} ${item.vertex} local ${item.local.join(" ")}`;
  return "id" in item
    ? `field_model ${item.id} ${item.x} ${item.y} ${item.z} ${item.yaw} ${item.scale}`
    : `field_height ${item.x} ${item.z} ${item.y}`;
}

function compactEdits(items: FieldEdit[]) {
  const edits = new Map<string, object>();
  for (const item of items) {
    if ("vertex" in item) {
      const { id, vertex, local } = item;
      edits.set(`v${id},${vertex}`, { id, vertex, local });
      continue;
    }
    const { x, y, z } = item;
    if ("id" in item) {
      const { id, yaw, scale } = item;
      edits.set(`m${id}`, { id, x, y, z, yaw, scale });
    } else edits.set(`${x},${z}`, { x, y, z });
  }
  return [...edits.values()];
}

export function fieldDocument(area: number, items: FieldEdit[]) {
  return { schema: 1, area, edits: compactEdits(items) };
}

export async function readFieldPatch(field: Field, text: string, editor: EditorWorkspaceClient) {
  const { width, height, area } = field;
  const bound = (min: number, max: number) => z.number().check(z.minimum(min), z.maximum(max));
  const tile = z.strictObject({
    x: z.int().check(z.minimum(0), z.lt(width)), z: z.int().check(z.minimum(0), z.lt(height)),
    y: bound(-16, 15.875).check(z.multipleOf(0.125)),
  });
  const transform = z.strictObject({
    id: z.int(), x: bound(-0.5, width - 0.5), z: bound(-0.5, height - 0.5), y: bound(-128, 127),
    yaw: bound(-360, 360), scale: bound(0.125, 8),
  });
  const local = bound(-128, 128);
  const point = z.strictObject({ id: index, vertex: index, local: z.tuple([local, local, local]) });
  const schema = z.strictObject({
    schema: z.literal(1), area: z.literal(area), edits: z.array(z.union([tile, transform, point])).check(z.minLength(1)),
  });
  const patch = schema.parse(JSON.parse(text));
  const meshes = new Map<number, Geometry>();
  const edits: StudioDraft["changes"] = [];
  for (const edit of patch.edits) {
    const before = "id" in edit
      ? field.models.find(m => m.id === edit.id)
      : field.cells[edit.z * width + edit.x];
    if (!before) throw new Error("Missing field item");
    if ("vertex" in edit) {
      const mesh = meshes.get(edit.id) ?? await readGeometry(editor, edit.id);
      const vertex = mesh?.vertices[edit.vertex];
      if (!mesh || !vertex) throw new Error("Missing vertex");
      meshes.set(edit.id, mesh);
      edits.push({ before: vertexEdit(edit.id, vertex), after: edit });
    } else {
      edits.push({ before, after: { ...before, ...edit } as FieldItem });
    }
  }
  if (compactEdits(edits.map(e => e.after)).length !== edits.length) {
    throw new Error("Duplicate field edits");
  }
  return edits;
}

export function fieldLocations(tracks: import("../../model.ts").PreviewTrack[]) {
  const names = new Map<number, { name: string; rank: number }>();
  for (const track of tracks) {
    for (const entry of track.entries) {
      const area = Number(/^area[_/](\d+)$/i.exec(entry.scene ?? "")?.[1]);
      if (!Number.isInteger(area)) continue;
      const title = entry.title;
      const location = title.match(/^(.+?)\s+(?:\(?#|\/\s+)(\d+)\b/);
      const rank = Number(location && Number(location[2]) === area ? 2 : title.includes(" / ") ? 1 : 0);
      if (rank <= (names.get(area)?.rank ?? -1)) continue;
      const name = location?.[1] ?? title.split(/\s+(?:\/|\()|:/, 1)[0]?.trim();
      if (name) names.set(area, { name, rank });
    }
  }
  return [...names].map(([id, { name }]) => ({ id, label: `${name} · ${id}` })).sort((a, b) => a.label.localeCompare(b.label));
}
