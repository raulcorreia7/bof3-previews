import * as z from "zod/mini";
import type { ProjectId } from "../model.ts";

// Only readers accept the historical extension. Writers always emit ZIP.
export const MOD_ARCHIVE_ACCEPT = ".zip,.pk4";
const archiveSuffixes = MOD_ARCHIVE_ACCEPT.split(",");

export function modArchiveStem(name: string): string | undefined {
  const suffix = archiveSuffixes.find(ext => name.toLowerCase().endsWith(ext));
  return suffix ? name.slice(0, -suffix.length) : undefined;
}

export function modArchiveName(id: string): string {
  return `${id}.zip`;
}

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

export type InputOrigin = "auto" | "user" | "query";

export type EngineRuntimeInput =
  | { kind: "none" }
  | { kind: "url"; url: string; label: string; origin?: InputOrigin }
  | { kind: "local"; files: LocalInputFile[]; entryUrl?: string; label: string };

export interface OpfsDiscFileEntry {
  path: string;
  size: number;
}

export interface OpfsDiscManifest {
  version: 1;
  name: string;
  kind: "image" | "folder";
  entryPath: string;
  totalBytes: number;
  savedAt: number;
  files: OpfsDiscFileEntry[];
}

export interface OpfsDiscCacheMeta {
  namespace: "bof3-disc-cache/v1";
  name: string;
  kind: "image" | "folder";
  entryPath: string;
  totalBytes: number;
  savedAt: number;
}

export type DiscInput =
  | { kind: "none" }
  | {
      kind: "local";
      files: LocalInputFile[];
      primaryName: string;
      totalBytes: number;
      opfsCache?: OpfsDiscCacheMeta;
    }
  | {
      kind: "url";
      url: string;
      manifestType: "range" | "sources.toml";
      totalBytes: number;
      label: string;
      origin?: InputOrigin;
    };

export interface StudioServerEngineInfo {
  version?: string;
  timestamp?: string | number;
  latest?: boolean;
  id: string;
  label: string;
  url: string;
}

export interface StudioServerModInfo {
  id: string;
  name: string;
  size?: number;
}

export const EDITOR_PANELS = ["Field", "Scripts", "Inspect"] as const;
export type EditorPanel = typeof EDITOR_PANELS[number];

export type StudioServerInput =
  | { kind: "none" }
  | {
      kind: "connected";
      url: string;
      engineUrl?: string;
      discUrl?: string;
      discSerial?: string;
      discBytes?: number;
      hasDisc?: boolean;
      hasSlices?: boolean;
      hasMods?: boolean;
      nativeEditor?: boolean;
      engines?: StudioServerEngineInfo[];
      serverMods?: StudioServerModInfo[];
      version?: string;
      autoDetected: boolean;
      origin?: InputOrigin;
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

export interface Bof3ReadyMessage {
  type: "bof3:ready";
  version?: string;
  capabilities?: string[];
  preview?: boolean;
  live?: boolean;
  discImage?: boolean;
}

export interface Bof3MountedMessage {
  type: "bof3:mounted";
  mounted?: number;
  fallback?: boolean;
  discImage?: boolean;
  live?: boolean;
}

export interface Bof3MountInputsMessage {
  type: "bof3:mount-inputs";
  discImage?: Blob;
  live?: boolean;
  disc:
    | { kind: "none" }
    | {
        kind: "local";
        name: string;
        totalBytes: number;
        files: { name: string; size: number }[];
        opfsCache?: OpfsDiscCacheMeta;
      }
    | { kind: "url"; url: string; manifestType: "range" | "sources.toml"; totalBytes: number };
  mods: { id: string; name: string; size: number }[];
  modIds?: string[];
  saves: { id: string; name: string; size: number }[];
  serverUrl?: string;
}

export interface Bof3StageScenePayload {
  kind: "track" | "matrix" | "spell";
  project: ProjectId;
  id: string;
  title: string;
  pr?: string;
  area?: string;
  encounter?: string;
  scene?: string;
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

export const DEFAULT_REPLAY_FRAMES = 15;

export interface Bof3LiveMessage {
  type: "bof3:live";
  action: "play" | "pause" | "step" | "stop" | "reset";
  requestId?: string;
}

export const PreviewRenderSchema = z.object({
  preset: z.string(),
  presetApplied: z.boolean(),
  aspect: z.string(),
  aspectApplied: z.boolean(),
  settingsApplied: z.boolean(),
  renderMode: z.string(),
  backend: z.string(),
  contentWidth: z.int().check(z.positive()),
  contentHeight: z.int().check(z.positive()),
  local_lighting: z.enum(["mesh_diffuse", "unavailable"]),
  local_lighting_revision: z.string(),
  local_shadow_maps: z.boolean(),
  local_light_limit: z.uint32(),
  local_lights_active: z.uint32(),
  local_lights_submitted: z.uint32(),
});

export interface Bof3LiveStatus {
  type: "bof3:live-state";
  requestId?: string;
  ok: true;
  running: boolean;
  ticks: number;
  phase: string;
  backend: string;
}

export type Bof3LiveState = Bof3LiveStatus | {
  type: "bof3:live-state";
  requestId?: string;
  ok: false;
  error: string;
  terminated?: boolean;
};

export type Bof3PreviewStep = { ticks: number; input?: number } | { command: string };

export interface Bof3PreviewMessage {
  type: "bof3:preview";
  payload: {
    requestId: string;
    steps: Bof3PreviewStep[];
    paused: true;
    preset: string;
    aspect: string;
  };
}

export type Bof3PreviewReply = { type: "bof3:preview"; requestId: string } & (
  | { ok: false; error: string; failedStep?: number; results?: readonly unknown[] }
  | (Partial<z.infer<typeof PreviewRenderSchema>> & {
      ok: true;
      ticks: number;
      digest: string;
      phase: string;
      paused: boolean;
      fallback: boolean;
      preset: string;
      aspect: string;
      settingsApplied: boolean;
      viewportWidth: number;
      viewportHeight: number;
      results: readonly unknown[];
    })
);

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
  sliceId?: string;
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
  bytesStreamed?: number;
  totalBytes?: number;
  requests?: number;
  hits?: number;
  cacheHitRate?: number;
}

export type Bof3OutboundRuntimeMessage =
  | Bof3LiveMessage
  | Bof3PreviewMessage
  | Bof3MountInputsMessage
  | Bof3StageSceneMessage
  | Bof3ApplySettingsMessage
  | Bof3PlaySliceMessage
  | Bof3LoadStateMessage
  | Bof3UnloadStateMessage
  | Bof3ReadRangeResponse;

export type Bof3InboundRuntimeMessage =
  | Bof3LiveState
  | Bof3PreviewReply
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
  previewSupported?: boolean;
  liveSupported?: boolean;
  liveMounted?: boolean;
  player?: Bof3LiveStatus;
  discImageSupported?: boolean;
  discImageMounted?: boolean;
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

export interface PostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}
