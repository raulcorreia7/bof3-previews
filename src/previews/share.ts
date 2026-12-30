import { buildShareUrl, resolveAbsoluteAssetUrl, type UrlState } from "./urlState.ts";

export const SITE_BASE_URL = "https://raulcorreia7.github.io/bof3-previews/";
export const RAW_GITHUB_BASE_URL =
  "https://raw.githubusercontent.com/raulcorreia7/bof3-previews/main/public/previews/";

export interface SharePayload {
  title: string;
  subtitle?: string;
  pr?: string;
  domain?: string;
  trackId?: string;
  pairLabel?: string;
  preset?: string;
  cli?: string;
  urlState?: Partial<UrlState>;
  deepLink?: string;
  mp4Path?: string;
  beforeMp4Path?: string;
  gifPath?: string;
  imagePath?: string;
  beforeImagePath?: string;
}

export interface PrLedgerEntry {
  pr: string;
  title: string;
  domain: string;
  status: "Live proof" | "Shorts audio" | "Pending handoff";
  target?: { view: "compare"; track: string; project?: "enhanced" | "openbof3" | "assets" };
  note?: string;
}

export const VISUAL_PR_LEDGER: PrLedgerEntry[] = [
  { pr: "#323", title: "Softer Shadows, Water Optimization, Battle Shimmer, Smooth Outlines & Spell Cohesion", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "softer-shadows" } },
  { pr: "#317", title: "Dev Room Sandbox & Unified Sprite Composition", domain: "Dev Room & Tools", status: "Live proof", target: { view: "compare", track: "dev-room-sandbox" } },
  { pr: "#316", title: "Steam Deck & Desktop Updater UI", domain: "UI, Fonts & Native Layouts", status: "Live proof", target: { view: "compare", track: "steam-deck-updater" } },
  { pr: "#281", title: "Gaist, Sample 9 & Guardian Party HUD", domain: "Boss & Widescreen", status: "Live proof", target: { view: "compare", track: "gaist-contours" } },
  { pr: "#312", title: "Battle Shadows & Grounded Auras", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "shadow-sovereignty" } },
  { pr: "#310 / decomp#4126", title: "Angler Thunder, Ragnarok & Timed Blow Fixes", domain: "Bug Fixes", status: "Live proof", target: { view: "compare", track: "angler-thunder" } },
  { pr: "#308", title: "Battle Glass / Chrysm Echo", domain: "Spells & VFX", status: "Live proof", target: { view: "compare", track: "battle-reveals" } },
  { pr: "#309", title: "Seamless Transitions", domain: "Transitions, Motion & Audio", status: "Live proof", target: { view: "compare", track: "seamless-transitions" } },
  { pr: "#300", title: "Chrysm Dragon & Battle Feel", domain: "Spells & VFX", status: "Pending handoff", note: "Matched captures pending handoff" },
  { pr: "#282", title: "Modern Spell & Battle VFX", domain: "Spells & VFX", status: "Live proof", target: { view: "compare", track: "spell-vfx" } },
  { pr: "#307", title: "Dynamic Water FX & Auras", domain: "Water & Atmosphere", status: "Live proof", target: { view: "compare", track: "dynamic-water-fx" } },
  { pr: "#289", title: "Cinematic Atmosphere & Weather", domain: "Water & Atmosphere", status: "Live proof", target: { view: "compare", track: "cinematic-atmosphere" } },
  { pr: "#288", title: "Actor Pigment Protection", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "actor-pigment" } },
  { pr: "#285", title: "Indoor Room-Key Shadow Steering", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "room-key" } },
  { pr: "#284", title: "Hall of Fire Carrier Surfaces", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "carrier-surfaces" } },
  { pr: "#302", title: "Mods Manager & Live Preview UI", domain: "UI, Fonts & Native Layouts", status: "Live proof", target: { view: "compare", track: "mods-ui" } },
  { pr: "#301", title: "Audio Craft & Capture Routing", domain: "Transitions, Motion & Audio", status: "Shorts audio", target: { view: "compare", track: "dynamic-water-fx" }, note: "Engine audio capture" },
  { pr: "#299", title: "Zero-Judder Pacing & 120 Hz Camera", domain: "Transitions, Motion & Audio", status: "Live proof", target: { view: "compare", track: "camera-interp" } },
  { pr: "#298", title: "Unlit Lantern Culling", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "unlit-lanterns" } },
  { pr: "#297", title: "Projected Lamp Mounts", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "mount-lighting" } },
  { pr: "bof3#571", title: "Modern Assets Wave 4 (Black Ship #136)", domain: "Modern Assets", status: "Live proof", target: { view: "compare", track: "modern-assets", project: "assets" } },
  { pr: "#295", title: "Outdoor Sky-Key Bounds", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "sky-bounds" } },
  { pr: "#293", title: "Preview Stage Landings", domain: "UI, Fonts & Native Layouts", status: "Live proof", target: { view: "compare", track: "stage-landings" } },
  { pr: "#279", title: "Dark Chrysm Lab, Light Bleed, Elevators & Modern Font", domain: "Lighting & Shadows", status: "Live proof", target: { view: "compare", track: "dark-lab-dev-room" } },
];

export function extractQaBadges(summary = ""): string[] {
  const badges: string[] = [];
  if (/0\s*LSB|byte[- ]exact|pixel[- ]exact|byte[- ]identical/i.test(summary)) {
    badges.push("0-LSB Vanilla");
  }
  if (/0\s*VUIDs/i.test(summary)) {
    badges.push("0 VUIDs");
  }
  if (/NVIDIA.*RADV.*SwiftShader|3x5\/5|5\/5 NVIDIA/i.test(summary)) {
    badges.push("3-GPU Verified");
  }
  if (/0 outside-panel/i.test(summary)) {
    badges.push("0px HUD Leak");
  }
  if (/pending handoff/i.test(summary)) {
    badges.push("Pending handoff");
  }
  return badges;
}

export function normalizeAssetRelPath(src: string): string {
  return src.replace(/^\.\//, "").replace(/^\/+/, "");
}

export function buildRawAssetUrl(src: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${RAW_GITHUB_BASE_URL}${normalizeAssetRelPath(src)}`;
}

export function buildDirectPagesUrl(src: string, baseHref = SITE_BASE_URL): string {
  return resolveAbsoluteAssetUrl(baseHref, src);
}

/**
 * Always emits canonical GitHub Pages URLs (`https://raulcorreia7.github.io/bof3-previews/...`)
 * so pasted .mp4, .gif, and .webp links auto-play and embed reliably in Discord and chats.
 */
export function buildCanonicalMediaUrl(src: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${SITE_BASE_URL}${normalizeAssetRelPath(src)}`;
}

export function buildDiscordSnippet(payload: SharePayload, baseHref = SITE_BASE_URL): string {
  const deepUrl = payload.deepLink
    ? payload.deepLink
    : payload.urlState
      ? buildShareUrl(baseHref, payload.urlState)
      : baseHref;
  const heading = payload.pr ? `**${payload.pr} | ${payload.title}**` : `**${payload.title}**`;
  const lines = [heading];
  if (payload.subtitle) lines.push(payload.subtitle);
  const directMedia = payload.mp4Path ?? payload.gifPath ?? payload.imagePath;
  if (directMedia) {
    lines.push(buildDirectPagesUrl(directMedia, baseHref));
  }
  lines.push(`Interactive preview: ${deepUrl}`);
  return lines.join("\n");
}

export function buildBugReproSnippet(payload: SharePayload, baseHref = SITE_BASE_URL): string {
  const deepUrl = payload.deepLink
    ? payload.deepLink
    : payload.urlState
      ? buildShareUrl(baseHref, payload.urlState)
      : baseHref;
  const lines = ["Visual Bug Triage Repro"];
  if (payload.pr) lines.push(`PR: ${payload.pr}`);
  if (payload.domain) lines.push(`Domain: ${payload.domain}`);
  if (payload.trackId) lines.push(`Track: ${payload.trackId}`);
  lines.push(`Target: ${payload.title}`);
  if (payload.pairLabel) lines.push(`Pair: ${payload.pairLabel}`);
  if (payload.preset) lines.push(`Preset / Setting: ${payload.preset}`);
  if (payload.cli) lines.push(`CLI: ${payload.cli}`);
  lines.push(`Preview Link: ${deepUrl}`);
  return lines.join("\n");
}
