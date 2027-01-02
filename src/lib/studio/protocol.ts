import * as z from "zod/mini";
import { PreviewRenderSchema } from "./types.ts";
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
  Bof3PreviewMessage,
  Bof3PreviewReply,
  Bof3PreviewStep,
  Bof3InboundRuntimeMessage,
  Bof3LiveState,
  Bof3LoadStateMessage,
  Bof3LoadStatePayload,
  Bof3MountedMessage,
  Bof3MountInputsMessage,
  Bof3PlaySliceMessage,
  Bof3PlaySlicePayload,
  Bof3StageScenePayload,
  LiveRuntimeProtocolState,
  LocalInputFile,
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

export function isTrustedStudioOrigin(origin: string | null): origin is string {
  const local = globalThis.location;
  if (!local || !origin || origin !== local.origin) return false;
  if (local.protocol === "https:") return globalThis.isSecureContext === true;
  return local.protocol === "http:" && /^(localhost|127(?:\.\d+){3}|\[::1\])$/.test(local.hostname);
}

// A link must not grant an arbitrary iframe access to cached discs or saves.
export function trustedRuntimeOrigin(inputs: StudioInputsState): string | null {
  const url = resolveLiveRuntimeUrl(inputs);
  const local = globalThis.location;
  const origin = resolveRuntimeOrigin(url, local?.href);
  if (!url || !isTrustedStudioOrigin(origin)) return null;
  if (local.protocol === "http:" || inputs.engine.kind === "local") return origin;
  if (inputs.engine.kind === "url" && inputs.engine.origin === "user") return origin;

  const server = inputs.studioServer;
  if (server.kind !== "connected" || resolveRuntimeOrigin(server.url || "/", local.href) !== origin) return null;
  const deployed = [server.engineUrl, ...(server.engines ?? []).map(engine => engine.url)];
  const selected = new URL(url, local.href).href;
  return deployed.some(entry => entry && URL.canParse(entry, local.href) &&
    new URL(entry, local.href).href === selected) ? origin : null;
}

export function postLoadStateMessage(
  target: PostMessageTarget | null | undefined,
  targetOrigin: string | null,
  input: Bof3LoadStatePayload,
): Bof3LoadStateMessage | null {
  if (!target || !isTrustedStudioOrigin(targetOrigin)) return null;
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

function singleDiscImage(files: readonly LocalInputFile[]): Blob | null {
  let image: Blob | null = null;
  for (const { name, source } of files) {
    if (!/\.(bin|iso)$/i.test(name)) continue;
    if (image || !(source instanceof Blob) || !source.size) return null;
    image = source;
  }
  return image;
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
  opts: { modIds?: string[]; transfer?: Transferable[]; live?: boolean } = {},
): Bof3MountInputsMessage | null {
  if (!canMountRuntimeInputs(runtimeState)) return null;
  if (!target || !isTrustedStudioOrigin(targetOrigin)) return null;

  const msg = buildMountInputsMessage(inputs, { modIds: opts.modIds });
  if (runtimeState.discImageSupported && inputs.disc.kind === "local") {
    const image = singleDiscImage(inputs.disc.files);
    if (!image) return null;
    // Structured clone keeps the Blob sliceable without reading the whole disc into JS memory.
    msg.discImage = image;
  }
  if (opts.live) {
    if (!msg.discImage || !runtimeState.liveSupported || !runtimeState.discImageMounted || runtimeState.liveMounted) return null;
    msg.live = true;
  }
  if (opts.transfer?.length) {
    target.postMessage(msg, targetOrigin, opts.transfer);
  } else {
    target.postMessage(msg, targetOrigin);
  }
  return msg;
}

// Input masks match the host ABI. Each input lasts only for its own step.
const FIELD_BOOT: Bof3PreviewStep[] = [
  { ticks: 1300 }, { ticks: 10, input: 64 }, { ticks: 300 }, { ticks: 10, input: 64 },
  { ticks: 500 }, { ticks: 10, input: 16 }, { ticks: 300 }, { ticks: 10, input: 64 },
  { ticks: 400 }, { ticks: 10, input: 16 }, { ticks: 640 },
];

export const PREVIEW_EXAMPLES = {
  Field: [...FIELD_BOOT, { command: "status" }],
  Enemy: [...FIELD_BOOT, { command: "boss 0" }, { ticks: 684 }, { command: "status" }],
  Spell: [...FIELD_BOOT, { command: "spell_sandbox garr 86 36" }, { ticks: 684 }, { command: "status" }],
} satisfies Record<string, Bof3PreviewStep[]>;

// Keep the editor limited to scene inspection and sandbox transitions.
const previewCommand = /^(?:status|(?:scene|boss|enter_battle) [0-9]+|warp [0-9]+(?: -?[0-9]+ -?[0-9]+)?|spell_sandbox (?:[a-zA-Z0-9_-]+ )?[0-9]+(?: [0-9]+)?)$/;
const previewStep = z.union([
  z.strictObject({ ticks: z.int().check(z.minimum(1)), input: z.optional(z.uint32()) }),
  z.strictObject({
    command: z.string().check(z.maxLength(1024), z.regex(previewCommand)),
  }),
]);

type PreviewScript =
  | { error: string; steps?: never; ticks?: never; commands?: never }
  | { error?: never; steps: Bof3PreviewStep[]; ticks: number; commands: number };

export function validatePreviewSteps(raw: unknown): PreviewScript {
  if (!Array.isArray(raw) || !raw.length || raw.length > 512) {
    return { error: "Use a JSON array with 1 to 512 steps." };
  }
  const steps: Bof3PreviewStep[] = [];
  let ticks = 0;
  let commands = 0;
  for (const [index, item] of raw.entries()) {
    const parsed = previewStep.safeParse(item);
    if (!parsed.success) {
      return { error: `Step ${index + 1} needs positive whole ticks with an optional unsigned 32-bit input, or one allowed command.` };
    }
    const step = parsed.data;
    if ("ticks" in step) ticks += step.ticks;
    else commands++;
    if (ticks > 7200 || commands > 64) return { error: "Limit the script to 7200 ticks and 64 commands." };
    steps.push(step);
  }
  return { steps, ticks, commands };
}

export function parsePreviewScript(text: string): PreviewScript {
  if (text.length > 131072) return { error: "Script exceeds 128 KiB." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: "Enter a valid JSON array of steps." };
  }
  return validatePreviewSteps(raw);
}

export function previewAspect(aspect?: string): string {
  // Desktop CLI disables widescreen for the original 4:3 camera.
  return aspect === "off" ? "4:3" : aspect ?? "16:9";
}

export function postLaunchSceneIfReady(
  target: PostMessageTarget | null | undefined,
  targetOrigin: string | null,
  runtimeState: LiveRuntimeProtocolState,
  stage: Bof3StageScenePayload,
  studioServer?: StudioServerInput,
  replay?: { requestId: string; steps: Bof3PreviewStep[] },
): Bof3LoadStateMessage | Bof3PlaySliceMessage | Bof3PreviewMessage | null {
  if (!canDispatchRuntimeScene(runtimeState) || runtimeState.liveMounted) return null;
  if (!target || !isTrustedStudioOrigin(targetOrigin)) return null;

  if (replay) {
    const script = validatePreviewSteps(replay.steps);
    if (!runtimeState.previewSupported || !script.steps || !replay.requestId || replay.requestId.length > 128) return null;
    const message: Bof3PreviewMessage = {
      type: "bof3:preview",
      payload: {
        requestId: replay.requestId,
        steps: script.steps,
        paused: true,
        preset: stage.preset,
        aspect: previewAspect(stage.aspect),
      },
    };
    target.postMessage(message, targetOrigin);
    return message;
  }
  if (runtimeState.discImageMounted) return null;
  const launchMsg = buildLaunchSceneMessage(stage, studioServer);
  if (launchMsg.type === "bof3:load-state") {
    return postLoadStateMessage(target, targetOrigin, launchMsg.payload);
  }
  target.postMessage(launchMsg, targetOrigin);
  return launchMsg;
}

function describeRenderSettings({ preset, aspect }: Bof3PreviewMessage["payload"], reply: Bof3PreviewReply): string {
  const report = PreviewRenderSchema.safeParse(reply);
  if (!report.success) return `Render details unavailable (requested ${preset}, ${aspect})`;
  const r = report.data;
  const mode = r.preset === r.renderMode ? r.renderMode : `${r.preset} (${r.renderMode})`;
  const actual = [
    r.presetApplied ? mode : `${preset} unsupported → ${mode}`,
    r.aspectApplied ? r.aspect : `${aspect} unsupported → ${r.aspect}`,
    `${r.contentWidth}×${r.contentHeight} content`,
    r.backend,
  ];
  if (!r.settingsApplied && r.presetApplied && r.aspectApplied) actual.push("Settings not fully applied");
  if (r.local_lighting === "unavailable") actual.push("Local lighting unavailable");
  else if (r.renderMode === "vanilla") actual.push("Local lighting off");
  else {
    actual.push(`Mesh diffuse · ${r.local_lights_active}/${r.local_light_limit} active lights · ${r.local_lights_submitted} submitted`);
  }
  if (!r.local_shadow_maps) actual.push("No local shadow maps");
  actual.push(`Lighting revision ${r.local_lighting_revision}`);
  return actual.join(" · ");
}

export function describePreviewReply(request: Bof3PreviewMessage, reply: Bof3PreviewReply): string | null {
  const { requestId, steps } = request.payload;
  if (reply.requestId !== requestId) return null;
  const results: readonly unknown[] = Array.isArray(reply.results) ? reply.results : [];
  if (reply.ok === false) {
    const step = typeof reply.failedStep === "number" ? ` at step ${reply.failedStep + 1}` : "";
    const detail = results.at(-1);
    const reason = detail && typeof detail === "object" && "ok" in detail && detail.ok === false &&
      "message" in detail && typeof detail.message === "string" ? detail.message : reply.error;
    return `Preview failed${step}: ${reason}`;
  }
  const expectedTicks = steps.reduce((sum, step) => sum + ("ticks" in step ? step.ticks : 0), 0);
  if (reply.ok !== true || reply.paused !== true || reply.ticks !== expectedTicks) {
    return `Preview failed: expected a paused result at tick ${expectedTicks}.`;
  }
  if (
    typeof reply.digest !== "string" || !/^[a-f0-9]{64}$/.test(reply.digest) ||
    typeof reply.phase !== "string" || typeof reply.fallback !== "boolean" ||
    !Number.isInteger(reply.viewportWidth) || !Number.isInteger(reply.viewportHeight) ||
    reply.viewportWidth <= 0 || reply.viewportHeight <= 0
  ) {
    return "Preview failed: invalid runtime result.";
  }
  const settings = describeRenderSettings(request.payload, reply);
  const viewport = `${reply.viewportWidth}×${reply.viewportHeight} canvas`;
  const runtime = reply.fallback ? "Synthetic fallback" : "Runtime";
  const outcomes = results.flatMap((result) => {
    if (!result || typeof result !== "object" || !("message" in result) || typeof result.message !== "string") return [];
    if (!("command" in result) || result.command !== "status") return [result.message.slice(0, 120)];
    return result.message.match(/\b(?:area|enemies)=\d+/g) ?? [];
  });
  return [runtime, reply.phase, ...outcomes, `Paused at tick ${reply.ticks}`, viewport, settings, reply.digest].join(" · ");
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

function reduceLiveState(prev: LiveRuntimeProtocolState, msg: Bof3LiveState): LiveRuntimeProtocolState {
  if (!prev.liveMounted) return prev;
  if (msg.ok !== true) {
    const session = msg.terminated ? { ...prev, player: undefined, inputsMounted: false } : prev;
    return reduceRuntimeError(session, msg.error);
  }
  if (typeof msg.running !== "boolean" || !Number.isSafeInteger(msg.ticks) || msg.ticks < 0 ||
      typeof msg.phase !== "string" || typeof msg.backend !== "string") {
    return reduceRuntimeError(prev, "Invalid live player response.");
  }
  return {
    ...prev,
    phase: "mounted",
    player: msg,
    statusLabel: `${msg.running ? "Playing" : "Paused"} · ${msg.phase} · ${msg.backend}`,
    errorMessage: null,
  };
}

function reduceInputsMounted(prev: LiveRuntimeProtocolState, msg: Bof3MountedMessage): LiveRuntimeProtocolState {
  if (msg.live && (!prev.liveSupported || !msg.discImage)) {
    return reduceRuntimeError({ ...prev, inputsMounted: false }, "Unexpected live session.");
  }
  if (msg.discImage && (msg.fallback !== false || msg.mounted !== 1)) {
    return reduceRuntimeError({ ...prev, inputsMounted: false }, "The runtime did not mount the disc image.");
  }
  return {
    ...prev,
    phase: "mounted",
    runtimeReady: true,
    inputsMounted: true,
    discImageMounted: msg.discImage === true,
    liveMounted: msg.live === true,
    player: undefined,
    statusLabel: msg.live ? "Starting live player..." : msg.discImage ? "Disc image mounted · Preview only" : "Inputs mounted",
    errorMessage: null,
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
        previewSupported: msg.preview === true,
        liveSupported: msg.live === true && msg.discImage === true,
        liveMounted: false,
        player: undefined,
        discImageSupported: msg.discImage === true,
        discImageMounted: false,
        inputsMounted: false,
        runtimeReady: true,
        statusLabel: "Live runtime connected",
        errorMessage: null,
      };
    case "bof3:live-state":
      return reduceLiveState(prev, msg);
    case "bof3:mounted":
      return reduceInputsMounted(prev, msg);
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
