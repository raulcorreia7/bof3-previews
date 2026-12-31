import {
  buildCanonicalShareUrl,
  resolveAbsoluteAssetUrl,
  type UrlState,
} from "./urlState.ts";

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

export function normalizeAssetRelPath(src: string): string {
  return src.replace(/^\.\//, "").replace(/^\/+/, "");
}

function resolvePublicAssetUrl(baseUrl: string, src: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${baseUrl}${normalizeAssetRelPath(src)}`;
}

export function buildRawAssetUrl(src: string): string {
  return resolvePublicAssetUrl(RAW_GITHUB_BASE_URL, src);
}

export function buildDirectPagesUrl(src: string, baseHref = SITE_BASE_URL): string {
  return resolveAbsoluteAssetUrl(baseHref, src);
}

/**
 * Emits canonical GitHub Pages URLs so pasted .mp4 and .webp links embed cleanly in Discord.
 */
export function buildCanonicalMediaUrl(src: string): string {
  return resolvePublicAssetUrl(SITE_BASE_URL, src);
}

function resolveShareLink(payload: SharePayload, baseHref: string): string {
  if (payload.deepLink) return payload.deepLink;
  if (payload.urlState) {
    const withTrack =
      payload.trackId && !payload.urlState.track && payload.urlState.view !== "matrix" && payload.urlState.view !== "spells" && payload.urlState.view !== "studio"
        ? { ...payload.urlState, track: payload.trackId }
        : payload.urlState;
    return buildCanonicalShareUrl(baseHref, withTrack);
  }
  if (payload.trackId) {
    return buildCanonicalShareUrl(baseHref, { view: "compare", track: payload.trackId });
  }
  return baseHref;
}

export function buildDiscordSnippet(payload: SharePayload, baseHref = SITE_BASE_URL): string {
  const deepUrl = resolveShareLink(payload, baseHref);
  const heading = payload.pr ? `**${payload.pr} | ${payload.title}**` : `**${payload.title}**`;
  const lines = [heading];
  if (payload.subtitle && payload.subtitle !== payload.title) {
    lines.push(payload.subtitle);
  }
  const directMedia = payload.mp4Path ?? payload.gifPath ?? payload.imagePath;
  if (directMedia) {
    lines.push(buildDirectPagesUrl(directMedia, baseHref));
  }
  lines.push(deepUrl);
  return lines.join("\n");
}

export function buildBugReproSnippet(payload: SharePayload, baseHref = SITE_BASE_URL): string {
  const deepUrl = resolveShareLink(payload, baseHref);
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
