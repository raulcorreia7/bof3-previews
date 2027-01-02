/**
 * Client for the runtime-discovered `/api/v1/remaster/*` asset pipeline review API.
 * Strictly capability-gated: callers probe `probeIndex()` first and hide the
 * workspace unless the connected server returns 200 OK with a valid index payload.
 */

import * as z from "zod/mini";
import { modArchiveStem, type ByteSliceSource } from "../types.ts";

export interface PipelineSummary {
  tiers: number;
  t1: number;
  t2: number;
  t3: number;
  t4: {
    packs: number;
    dashboard: number;
  };
}

export interface PipelineAssetEntry {
  id: string;
  group: string;
  category: string;
  kind: string;
  title: string;
  family?: string;
  name?: string;
  cue_id?: string;
  thumb?: string | null;
  source?: string;
}

export interface PipelinePack {
  name: string;
  bytes: number;
  url: string;
}

export interface PipelineIndex {
  packs?: PipelinePack[];
  summary: PipelineSummary;
  assets: PipelineAssetEntry[];
}

export interface PipelineAssetFile {
  role: string;
  name: string;
  url: string;
  rel_path: string;
  bytes: number;
}

export interface PipelineAssetDetail {
  item: PipelineAssetEntry;
  files: PipelineAssetFile[];
  sidecars: Record<string, unknown>;
  override: Record<string, unknown> | null;
}

export interface PipelineAudioPeaks {
  duration_sec: number;
  sample_rate: number;
  buckets: number;
  min: number[];
  max: number[];
}

export interface PipelineOverrideResult {
  asset: string;
  override: Record<string, unknown>;
}

export interface PipelineRevertResult {
  asset: string;
  reverted: boolean;
}

export interface PipelineReviewClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

function encodeSegments(path: string): string {
  return path
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

const packSchema = z.object({
  name: z.string().check(z.regex(/^[a-z0-9][a-z0-9._ -]*$/i), z.refine(value => Boolean(modArchiveStem(value)))),
  bytes: z.int().check(z.positive()),
  url: z.string().check(z.regex(/^\/api\/v1\/remaster\/file\/t4\/(?!.*\.\.)[a-z0-9._ /-]+$/i), z.refine(value => Boolean(modArchiveStem(value)))),
});

function pipelinePacks(rows: unknown[]): PipelinePack[] {
  return rows.flatMap(row => {
    const result = packSchema.safeParse(row);
    return result.success ? [result.data] : [];
  });
}

const tierSummary = z.object({
  tiers: z.record(z.string(), z.boolean()),
  t1: z.optional(z.object({ catalog_entries: z.optional(z.nullable(z.int())) })),
  t3: z.optional(z.object({ completed: z.optional(z.int()) })),
  t4: z.object({ packs: z.array(z.unknown()), dashboard: z.optional(z.nullable(z.string())) }),
});

function parseIndex(value: unknown): PipelineIndex | null {
  if (!value || typeof value !== "object") return null;
  const { summary, assets } = value as PipelineIndex;
  if (!summary || !Array.isArray(assets)) return null;
  if (typeof summary.tiers === "number") return { summary, assets };
  const result = tierSummary.safeParse(summary);
  if (!result.success) return null;
  const tiers = result.data;
  const packs = pipelinePacks(tiers.t4.packs);
  return {
    assets,
    packs,
    summary: {
      tiers: Object.values(tiers.tiers).filter(Boolean).length,
      t1: tiers.t1?.catalog_entries ?? 0,
      t2: assets.length,
      t3: tiers.t3?.completed ?? 0,
      t4: { packs: packs.length, dashboard: Number(Boolean(tiers.t4.dashboard)) },
    },
  };
}

export class PipelineReviewClient {
  readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PipelineReviewClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private endpoint(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  /**
   * Resolve a server-relative `/api/v1/remaster/...` media URL safely.
   * Rejects cross-origin or non-API URLs so untrusted metadata cannot leak requests.
   */
  fileUrl(rawUrl: string): string | null {
    const trimmed = rawUrl.trim();
    if (!trimmed.startsWith("/api/v1/remaster/")) return null;
    return `${this.baseUrl}${trimmed}`;
  }

  async probeIndex(): Promise<PipelineIndex | null> {
    try {
      const res = await this.fetchImpl(this.endpoint("/api/v1/remaster/index"), {
        redirect: "error", signal: AbortSignal.timeout(10000), cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const body: unknown = await res.json();
      return parseIndex(body);
    } catch {
      return null;
    }
  }

  async previewPacks(): Promise<PipelinePack[]> {
    const index = await this.probeIndex();
    if (!index) throw new Error("Studio pack index unavailable");
    const packs = new Map(index.packs?.map(pack => [pack.name, pack]));
    // Standalone exports can precede the next packages.json rebuild.
    const tree = await this.fetchImpl(this.endpoint("/api/v1/remaster/tree/t4"), { redirect: "error", signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (tree.ok) {
      const rows: unknown = await tree.json();
      if (!Array.isArray(rows)) return [...packs.values()];
      const files = rows.map((row: PipelinePack) => ({ ...row, url: `/api/v1/remaster/file/t4/${row.name}` }));
      for (const pack of pipelinePacks(files)) packs.set(pack.name, pack);
    }
    return [...packs.values()];
  }

  async getAsset(id: string): Promise<PipelineAssetDetail | null> {
    try {
      const res = await this.fetchImpl(
        this.endpoint(`/api/v1/remaster/asset/${encodeSegments(id)}`),
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) return null;
      return (await res.json()) as PipelineAssetDetail;
    } catch {
      return null;
    }
  }

  async getAudioPeaks(
    tier: string,
    relPath: string,
    buckets = 400,
  ): Promise<PipelineAudioPeaks | null> {
    try {
      const clamped = Math.max(16, Math.min(2000, Math.round(buckets)));
      const res = await this.fetchImpl(
        this.endpoint(
          `/api/v1/remaster/peaks/${encodeURIComponent(tier)}/${encodeSegments(relPath)}?n=${clamped}`,
        ),
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) return null;
      return (await res.json()) as PipelineAudioPeaks;
    } catch {
      return null;
    }
  }

  async saveOverride(
    id: string,
    patch: Record<string, unknown>,
  ): Promise<{ ok: true; data: PipelineOverrideResult } | { ok: false; status: number; error: string }> {
    try {
      const res = await this.fetchImpl(
        this.endpoint(`/api/v1/remaster/override/${encodeSegments(id)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(patch),
        },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false, status: res.status, error: text || `HTTP ${res.status}` };
      }
      return { ok: true, data: (await res.json()) as PipelineOverrideResult };
    } catch (err) {
      return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async revertOverride(
    id: string,
  ): Promise<{ ok: true; data: PipelineRevertResult } | { ok: false; status: number; error: string }> {
    try {
      const res = await this.fetchImpl(
        this.endpoint(`/api/v1/remaster/revert/${encodeSegments(id)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: "{}",
        },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false, status: res.status, error: text || `HTTP ${res.status}` };
      }
      return { ok: true, data: (await res.json()) as PipelineRevertResult };
    } catch (err) {
      return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

export function hasPipelineCapability(workspaces: readonly string[]): boolean {
  return workspaces.includes("pipeline");
}

export function extractTierAndRelPath(fileUrl: string): { tier: string; relPath: string } | null {
  const match = /^\/api\/v1\/remaster\/(?:file|video)\/([^/]+)\/(.+)$/.exec(fileUrl);
  if (!match) return null;
  const tier = match[1];
  const relPath = match[2];
  if (!tier || !relPath) return null;
  return { tier: decodeURIComponent(tier), relPath: decodeURIComponent(relPath) };
}

async function readPackRange(pack: PipelinePack, start: number, end: number) {
  const response = await fetch(pack.url, {
    mode: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    headers: { Range: `bytes=${start}-${end - 1}` },
  });
  const expected = `bytes ${start}-${end - 1}/${pack.bytes}`;
  if (response.status !== 206 || response.headers.get("content-range") !== expected) {
    throw new Error("Studio pack range unavailable");
  }
  return response.arrayBuffer();
}

function pipelineSource(pack: PipelinePack): ByteSliceSource {
  return {
    name: pack.name,
    size: pack.bytes,
    slice: (start = 0, end = pack.bytes) => ({ arrayBuffer: () => readPackRange(pack, start, end) }),
  };
}

export async function studioPackSources(): Promise<ByteSliceSource[]> {
  const caps = await fetch("/api/v1/capabilities", {
    mode: "same-origin", redirect: "error", signal: AbortSignal.timeout(3000),
  });
  if (!caps.ok) return [];
  const { workspaces } = await caps.json();
  if (!Array.isArray(workspaces) || !hasPipelineCapability(workspaces)) return [];
  return (await new PipelineReviewClient().previewPacks()).map(pipelineSource);
}
