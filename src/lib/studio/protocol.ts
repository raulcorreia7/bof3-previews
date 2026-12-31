import {
  DEFAULT_PROJECT,
  type MatrixDataset,
  type MatrixScene,
  type PreviewEntry,
  type PreviewTrack,
  type ProjectId,
  type SpellItem,
} from "../model.ts";
import { buildMatrixRepro, buildSpellRepro, buildTrackRepro, type ReproSnippet } from "../repro.ts";
import { cleanDisplayTitle, type TrackAssetItem } from "../workbench.ts";
import type {
  Bof3InboundRuntimeMessage,
  Bof3LoadStateMessage,
  Bof3LoadStatePayload,
  Bof3MountInputsMessage,
  Bof3PlaySliceMessage,
  Bof3PlaySlicePayload,
  Bof3StageScenePayload,
  LiveRuntimeProtocolState,
  PostMessageTarget,
  StudioInputsState,
  StudioServerInput,
} from "./types.ts";

function normalizeBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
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
    const allowedProtocol =
      parsed.protocol === "blob:" || parsed.protocol === "http:" || parsed.protocol === "https:";
    if (!allowedProtocol) return null;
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
  // Copy reactive metadata into plain records. Keep binary state intact.
  if (input.settings !== undefined) payload.settings = { ...input.settings };
  if (input.videoSettings !== undefined) payload.videoSettings = { ...input.videoSettings };
  if (input.area !== undefined) payload.area = input.area;
  if (input.encounter !== undefined) payload.encounter = input.encounter;
  if (input.spell !== undefined) {
    payload.spell = typeof input.spell === "number" ? input.spell : { ...input.spell };
  }
  return payload;
}

export function buildLoadStateMessage(input: Bof3LoadStatePayload): Bof3LoadStateMessage {
  return {
    type: "bof3:load-state",
    payload: buildLoadStatePayload(input),
  };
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

export function canMountRuntimeInputs(state: LiveRuntimeProtocolState): boolean {
  return state.runtimeReady === true;
}

export function canDispatchRuntimeScene(state: LiveRuntimeProtocolState): boolean {
  return state.runtimeReady === true && state.inputsMounted === true;
}

export function postMountInputsIfReady(
  target:
    | (PostMessageTarget & {
        postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
      })
    | null
    | undefined,
  targetOrigin: string | null,
  runtimeState: LiveRuntimeProtocolState,
  inputs: StudioInputsState,
  opts: { modIds?: string[]; transfer?: Transferable[] } = {},
): Bof3MountInputsMessage | null {
  if (!canMountRuntimeInputs(runtimeState)) return null;
  if (!target || !targetOrigin || targetOrigin === "*" || targetOrigin === "null") return null;
  if (resolveRuntimeOrigin(targetOrigin) !== targetOrigin) return null;

  const msg = buildMountInputsMessage(inputs, { modIds: opts.modIds });
  if (opts.transfer && opts.transfer.length > 0) {
    target.postMessage(msg, targetOrigin, opts.transfer);
  } else {
    target.postMessage(msg, targetOrigin);
  }
  return msg;
}

export function postLaunchSceneIfReady(
  target: PostMessageTarget | null | undefined,
  targetOrigin: string | null,
  runtimeState: LiveRuntimeProtocolState,
  stage: Bof3StageScenePayload,
  studioServer?: StudioServerInput,
): Bof3LoadStateMessage | Bof3PlaySliceMessage | null {
  if (!canDispatchRuntimeScene(runtimeState)) return null;
  if (!target || !targetOrigin || targetOrigin === "*" || targetOrigin === "null") return null;
  if (resolveRuntimeOrigin(targetOrigin) !== targetOrigin) return null;

  const launchMsg = buildLaunchSceneMessage(stage, studioServer);
  if (launchMsg.type === "bof3:load-state") {
    return postLoadStateMessage(target, targetOrigin, launchMsg.payload);
  }
  target.postMessage(launchMsg, targetOrigin);
  return launchMsg;
}

function reduceStateLoaded(
  prev: LiveRuntimeProtocolState,
  rawSliceId?: string,
): LiveRuntimeProtocolState {
  const sliceId =
    typeof rawSliceId === "string" && rawSliceId.trim() ? rawSliceId.trim() : prev.loadedSliceId;
  return {
    ...prev,
    phase: "loaded",
    runtimeReady: true,
    loadedSliceId: sliceId,
    statusLabel: sliceId ? `State loaded (${sliceId})` : "State loaded",
    errorMessage: null,
  };
}

function reduceStateUnloaded(
  prev: LiveRuntimeProtocolState,
  rawReason?: string,
): LiveRuntimeProtocolState {
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  return {
    ...prev,
    phase: "unloaded",
    loadedSliceId: null,
    statusLabel: reason === "switch" ? "Switching slice..." : "State unloaded",
    errorMessage: null,
  };
}

function reduceRuntimeError(
  prev: LiveRuntimeProtocolState,
  rawMessage?: string,
): LiveRuntimeProtocolState {
  const detail =
    typeof rawMessage === "string" && rawMessage.trim()
      ? rawMessage.trim()
      : "Runtime reported an error";
  return {
    ...prev,
    phase: "error",
    statusLabel: `Runtime error: ${detail}`,
    errorMessage: detail,
  };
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
    case "bof3:state-loaded":
      return reduceStateLoaded(prev, msg.sliceId);
    case "bof3:state-unloaded":
      return reduceStateUnloaded(prev, msg.reason);
    case "bof3:error":
      return reduceRuntimeError(prev, msg.message);
    default:
      return prev;
  }
}

export function buildPlaySlicePayload(
  stage: Bof3StageScenePayload,
  studioServer?: StudioServerInput,
): Bof3PlaySlicePayload {
  const supportsSlices =
    studioServer?.kind === "connected" && studioServer.hasSlices === true;
  const sliceId = supportsSlices
    ? `${stage.kind}:${stage.id.replace(/[^a-zA-Z0-9._:/-]/g, "-")}`
    : undefined;
  const stateUrl =
    supportsSlices && sliceId
      ? `${normalizeBase(studioServer.url)}/api/v1/slices/${encodeURIComponent(sliceId)}/state`
      : undefined;
  return {
    ...(sliceId ? { sliceId } : {}),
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
    settings: { ...stage.videoSettings },
    ...(stateUrl ? { stateUrl } : {}),
    cli: stage.cli,
    toml: stage.toml,
  };
}

/**
 * Collapses scene launch into a single idempotent message so the embedded runtime
 * never experiences a multi-message boot race. Uses `bof3:load-state` when the
 * connected server advertises slice support (`health.slices === true`) and
 * `bof3:play-slice` (without fabricated sliceId/stateUrl) otherwise.
 */
export function buildLaunchSceneMessage(
  stage: Bof3StageScenePayload,
  studioServer?: StudioServerInput,
): Bof3LoadStateMessage | Bof3PlaySliceMessage {
  const slice = buildPlaySlicePayload(stage, studioServer);
  if (slice.sliceId && slice.stateUrl) {
    return buildLoadStateMessage({
      sliceId: slice.sliceId,
      stateUrl: slice.stateUrl,
      preset: slice.preset,
      aspect: slice.aspect,
      settings: slice.settings,
      videoSettings: stage.videoSettings,
      area: slice.area,
      encounter: slice.encounter,
      spell: slice.spell,
    });
  }
  return {
    type: "bof3:play-slice",
    payload: slice,
  };
}

export function buildMountInputsMessage(
  state: StudioInputsState,
  opts: { modIds?: string[] } = {},
): Bof3MountInputsMessage {
  const disc: Bof3MountInputsMessage["disc"] =
    state.disc.kind === "local"
      ? {
          kind: "local",
          name: state.disc.primaryName,
          totalBytes: state.disc.totalBytes,
          files: state.disc.files.map((f) => ({ name: f.name, size: f.size })),
          ...(state.disc.opfsCache ? { opfsCache: { ...state.disc.opfsCache } } : {}),
        }
      : state.disc.kind === "url"
        ? {
            kind: "url",
            url: state.disc.url,
            manifestType: state.disc.manifestType,
            totalBytes: state.disc.totalBytes,
          }
        : { kind: "none" };

  const includeServerUrl =
    state.studioServer.kind === "connected" &&
    state.studioServer.url.length > 0 &&
    (state.disc.kind !== "local" || state.studioServer.hasSlices === true);

  return {
    type: "bof3:mount-inputs",
    disc,
    mods: state.mods.map((m) => ({ id: m.id, name: m.name, size: m.size })),
    ...(opts.modIds && opts.modIds.length > 0 ? { modIds: [...opts.modIds] } : {}),
    saves: state.saves.map((s) => ({ id: s.id, name: s.name, size: s.size })),
    ...(includeServerUrl && state.studioServer.kind === "connected"
      ? { serverUrl: state.studioServer.url }
      : {}),
  };
}

function parseTomlScalar(rawVal: string): string | number | boolean {
  if (rawVal === "true") return true;
  if (rawVal === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(rawVal)) return Number(rawVal);
  return rawVal.replace(/^"|"$/g, "");
}

interface ParsedTomlVideo {
  videoSettings: Record<string, string | number | boolean>;
  abilityId?: number;
  bmagicId?: number;
  auraIndex?: number;
}

function parseTomlVideoSettings(toml: string): ParsedTomlVideo {
  const out: ParsedTomlVideo = { videoSettings: {} };
  let inVideo = false;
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
    const parsed = parseTomlScalar(line.slice(eq + 1).trim());
    if (key === "preview_ability" && typeof parsed === "number") out.abilityId = parsed;
    else if (key === "preview_bmagic" && typeof parsed === "number") out.bmagicId = parsed;
    else if (key === "preview_aura" && typeof parsed === "number") out.auraIndex = parsed;
    else if (inVideo) out.videoSettings[key] = parsed;
  }
  return out;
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
  if (/^(?:fight|battle)[_/]/i.test(scene)) {
    return { encounter: scene };
  }
  return { area: scene };
}

function parseVblank(entry?: PreviewEntry): number | undefined {
  if (!entry) return undefined;
  const items = [...entry.settings, ...entry.metrics];
  const hit = items.find((item) => item.key === "vblank");
  if (!hit) return undefined;
  const parsed = Number.parseInt(hit.value.replace(/,/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

interface StageSceneSeed {
  kind: "track" | "matrix" | "spell";
  project: ProjectId;
  id: string;
  title: string;
  pr?: string;
  scene?: string;
  vblank?: number;
  repro: ReproSnippet;
  includeAspect?: boolean;
  includeInternalRes?: boolean;
  spellFallbackAbilityId?: number | null;
}

function assembleStageScene(seed: StageSceneSeed): Bof3StageScenePayload {
  const flags = parseCliFlags(seed.repro.cli);
  const parsed = parseTomlVideoSettings(seed.repro.toml);
  const ids = seed.kind === "spell" ? {} : parseSceneIdentifiers(seed.scene);
  const preset =
    typeof parsed.videoSettings.scene_preset === "string"
      ? parsed.videoSettings.scene_preset
      : flags.preset;
  const payload: Bof3StageScenePayload = {
    kind: seed.kind,
    project: seed.project,
    id: seed.id,
    title: seed.title,
    pr: seed.pr,
    area: ids.area,
    encounter: ids.encounter,
    scene: seed.scene,
    vblank: seed.vblank,
    preset,
    renderer: flags.renderer,
    videoSettings: parsed.videoSettings,
    cli: seed.repro.cli,
    toml: seed.repro.toml,
  };
  if (seed.includeAspect) payload.aspect = flags.aspect;
  if (seed.includeInternalRes) {
    payload.internalRes =
      typeof parsed.videoSettings.internal_res === "number"
        ? parsed.videoSettings.internal_res
        : flags.internalRes;
  }
  if (seed.kind === "spell") {
    payload.abilityId = parsed.abilityId ?? seed.spellFallbackAbilityId;
    payload.bmagicId = parsed.bmagicId;
    payload.auraIndex = parsed.auraIndex;
  }
  return payload;
}

export function buildStageSceneFromTrack(
  track: PreviewTrack,
  asset?: TrackAssetItem | null,
): Bof3StageScenePayload {
  const entry = asset?.entry ?? track.entries[0];
  return assembleStageScene({
    kind: "track",
    project: track.project,
    id: entry ? `${track.id}/${entry.id}` : track.id,
    title: asset ? asset.title : cleanDisplayTitle(track.title),
    pr: track.pr,
    scene: entry?.scene,
    vblank: parseVblank(entry),
    repro: buildTrackRepro(track, entry),
    includeAspect: true,
    includeInternalRes: true,
  });
}

export function buildStageSceneFromMatrix(
  dataset: MatrixDataset,
  scene: MatrixScene,
  permId: string | null,
  scale: string,
): Bof3StageScenePayload {
  return assembleStageScene({
    kind: "matrix",
    project: dataset.project,
    id: `${dataset.id}/${scene.id}`,
    title: `${scene.label}${permId ? ` (${permId})` : ""}`,
    scene: scene.id,
    repro: buildMatrixRepro(dataset, scene, permId, scale),
    includeAspect: true,
    includeInternalRes: true,
  });
}

export function buildStageSceneFromSpell(spell: SpellItem): Bof3StageScenePayload {
  return assembleStageScene({
    kind: "spell",
    project: spell.project ?? DEFAULT_PROJECT,
    id: spell.id,
    title:
      spell.abilityId !== null
        ? `${String(spell.abilityId).padStart(3, "0")} ${spell.name}`
        : spell.name,
    pr: "#282",
    scene: spell.family,
    vblank: spell.vblank,
    repro: buildSpellRepro(spell),
    spellFallbackAbilityId: spell.abilityId,
  });
}
