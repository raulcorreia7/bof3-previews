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
  gifPath?: string;
  imagePath?: string;
}

export interface PrLedgerEntry {
  pr: string;
  title: string;
  domain: string;
  status: "Live proof" | "Layout Lab" | "Shorts audio" | "Pending handoff";
  target?: { view: "tracks"; track: string } | { view: "shorts"; short?: string } | { href: string };
  note?: string;
}

export const VISUAL_PR_LEDGER: PrLedgerEntry[] = [
  { pr: "bof3#571", title: "Modern Assets Wave 4 (Black Ship #136)", domain: "Modern Assets", status: "Live proof", target: { view: "tracks", track: "modern-assets" } },
  { pr: "#281", title: "Gaist, Sample 9 & Guardian Party HUD", domain: "Boss & Widescreen", status: "Live proof", target: { view: "tracks", track: "gaist-contours" } },
  { pr: "#282", title: "Modern Spell & Battle VFX", domain: "Spells & VFX", status: "Live proof", target: { view: "tracks", track: "spell-vfx" } },
  { pr: "#284", title: "Hall of Fire Carrier Surfaces", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "carrier-surfaces" } },
  { pr: "#285", title: "Indoor Room-Key Shadow Steering", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "room-key" } },
  { pr: "#288", title: "Actor Pigment Protection", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "actor-pigment" } },
  { pr: "#289", title: "Cinematic Atmosphere & Weather", domain: "Water & Atmosphere", status: "Live proof", target: { view: "tracks", track: "cinematic-atmosphere" } },
  { pr: "#293", title: "Preview Stage Landings", domain: "UI, Fonts & Native Layouts", status: "Live proof", target: { view: "tracks", track: "stage-landings" } },
  { pr: "#295", title: "Outdoor Sky-Key Bounds", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "sky-bounds" } },
  { pr: "#297", title: "Projected Lamp Mounts", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "mount-lighting" } },
  { pr: "#298", title: "Unlit Lantern Culling", domain: "Lighting & Shadows", status: "Live proof", target: { view: "tracks", track: "unlit-lanterns" } },
  { pr: "#299", title: "Zero-Judder Pacing & 120 Hz Camera", domain: "Transitions, Motion & Audio", status: "Live proof", target: { view: "tracks", track: "camera-interp" } },
  { pr: "#300", title: "Chrysm Dragon & Battle Feel", domain: "Spells & VFX", status: "Pending handoff", note: "Matched captures pending handoff" },
  { pr: "#301", title: "Audio Craft (Procedural Shorts Beds)", domain: "Transitions, Motion & Audio", status: "Shorts audio", target: { view: "shorts" }, note: "Original ambient audio only" },
  { pr: "#302", title: "Live Preview Apply & Split Compare", domain: "UI, Fonts & Native Layouts", status: "Layout Lab", target: { href: "./layout-lab/" } },
  { pr: "#306", title: "Modern Native UI Options (20 Layouts)", domain: "UI, Fonts & Native Layouts", status: "Layout Lab", target: { href: "./layout-lab/" } },
  { pr: "#307", title: "Dynamic Water FX & Auras", domain: "Water & Atmosphere", status: "Live proof", target: { view: "tracks", track: "dynamic-water-fx" } },
  { pr: "#308", title: "Battle Glass / Chrysm Echo", domain: "Spells & VFX", status: "Live proof", target: { view: "tracks", track: "battle-reveals" } },
  { pr: "#309", title: "Seamless Transitions", domain: "Transitions, Motion & Audio", status: "Live proof", target: { view: "tracks", track: "seamless-transitions" } },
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
