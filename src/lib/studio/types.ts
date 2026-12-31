import type { ProjectId } from "../model.ts";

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
      hasDisc?: boolean;
      hasSlices?: boolean;
      hasMods?: boolean;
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
}

export interface Bof3MountedMessage {
  type: "bof3:mounted";
}

export interface Bof3MountInputsMessage {
  type: "bof3:mount-inputs";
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

export interface PostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}
