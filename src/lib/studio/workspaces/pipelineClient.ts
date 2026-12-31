/**
 * Client for the runtime-discovered `/api/v1/remaster/*` asset pipeline review API.
 * Strictly capability-gated: callers probe `probeIndex()` first and hide the
 * workspace unless the connected server returns 200 OK with a valid index payload.
 */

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

export interface PipelineIndex {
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

function isPipelineIndex(value: unknown): value is PipelineIndex {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const summary = record.summary as Record<string, unknown> | undefined;
  return (
    Boolean(summary) &&
    typeof summary === "object" &&
    typeof summary.tiers === "number" &&
    Array.isArray(record.assets)
  );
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
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const body: unknown = await res.json();
      return isPipelineIndex(body) ? body : null;
    } catch {
      return null;
    }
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
