import { modArchiveName, modArchiveStem, type ByteSliceSource, type LocalInputFile } from "./types.ts";
import { studioPackSources } from "./workspaces/pipelineClient.ts";
import { makeLocalInputFile } from "./streamHost.ts";
import { isValidRuntimeUrl } from "./discovery.ts";

export const DEFAULT_MOD_CATALOG_URL = "packs/catalog.toml";

const MOD_STATE_STORAGE_KEY = "bof3-previews-mod-state-v1";
const PACK_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_RE = /^[0-9a-f]{64}$/;

export interface ModCatalogEntry {
  id: string;
  name: string;
  description?: string;
  version?: string;
  category?: string;
  minEngineVersion?: string;
  defaultEnabled: boolean;
  restartRequired: boolean;
  url: string;
  sha256: string;
  bytes: number;
}

export interface ModCatalog {
  schema: 1;
  packs: ModCatalogEntry[];
}

export interface ModStateEntry {
  id: string;
  enabled: boolean;
  version?: string;
  sha256?: string;
  filename?: string;
}

export interface ModStateDoc {
  schema: 1;
  mods: Record<string, ModStateEntry>;
}

export type ModInstallStatus = "not-installed" | "up-to-date" | "update-available";

function stripTomlComment(line: string): string {
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === "#" && !inQuotes) return line.slice(0, i);
  }
  return line;
}

function parseTomlScalar(raw: string): string | number | boolean {
  const val = raw.trim();
  if (val === "true") return true;
  if (val === "false") return false;
  if (/^[+-]?\d+$/.test(val)) return Number.parseInt(val, 10);
  if (val.startsWith('"') && val.endsWith('"')) {
    return JSON.parse(val) as string;
  }
  return val.replace(/^['"]|['"]$/g, "");
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function resolveCatalogPackUrl(rawUrl: string, baseUrl?: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\")) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return isValidRuntimeUrl(trimmed) ? trimmed : null;
  }
  if (!baseUrl) return trimmed;
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    return isValidRuntimeUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * Parses a unified `schema = 1` `catalog.toml` document emitted by `bof3-modpacks/catalog.py`.
 */
export function parseModCatalogToml(text: string, baseUrl?: string): ModCatalog {
  let rootSchema: number | undefined;
  let rootVersion: number | undefined;
  const rawPacks: Record<string, string | number | boolean>[] = [];
  let current: Record<string, string | number | boolean> | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;
    if (line === "[[packs]]") {
      current = {};
      rawPacks.push(current);
      continue;
    }
    if (line.startsWith("[")) {
      current = null;
      continue;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = parseTomlScalar(line.slice(eq + 1));
    if (current) {
      current[key] = val;
    } else if (key === "schema" && typeof val === "number") {
      rootSchema = val;
    } else if (key === "version" && typeof val === "number") {
      rootVersion = val;
    }
  }

  if ((rootSchema !== undefined && rootSchema !== 1) || (rootVersion !== undefined && rootVersion !== 1)) {
    throw new Error("Unsupported catalog.toml schema (expected schema = 1)");
  }
  if (rootSchema === undefined && rootVersion === undefined) {
    throw new Error("catalog.toml must declare schema = 1");
  }

  const seen = new Set<string>();
  const packs: ModCatalogEntry[] = [];
  for (const raw of rawPacks) {
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const urlRaw = typeof raw.url === "string" ? raw.url.trim() : "";
    const sha256 = typeof raw.sha256 === "string" ? raw.sha256.trim().toLowerCase() : "";
    const bytes = typeof raw.bytes === "number" ? raw.bytes : 0;

    if (!PACK_ID_RE.test(id)) throw new Error(`Invalid pack id: ${id}`);
    if (seen.has(id)) throw new Error(`Duplicate pack id: ${id}`);
    seen.add(id);
    if (!name) throw new Error(`Pack ${id} is missing a name`);
    const resolvedUrl = resolveCatalogPackUrl(urlRaw, baseUrl);
    if (!resolvedUrl) throw new Error(`Pack ${id} has invalid URL: ${urlRaw}`);
    if (!SHA256_RE.test(sha256)) throw new Error(`Pack ${id} has invalid sha256 digest`);
    if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error(`Pack ${id} has invalid byte size`);

    packs.push({
      id,
      name,
      description: typeof raw.description === "string" ? raw.description : undefined,
      version: typeof raw.version === "string" ? raw.version : undefined,
      category: typeof raw.category === "string" ? raw.category : undefined,
      minEngineVersion:
        typeof raw.min_engine_version === "string" ? raw.min_engine_version : undefined,
      defaultEnabled: raw.default_enabled === true,
      restartRequired: raw.restart_required === true || raw.category === "movie",
      url: resolvedUrl,
      sha256,
      bytes,
    });
  }

  return { schema: 1, packs };
}

export function parseModStateToml(text: string): ModStateDoc {
  const mods: Record<string, ModStateEntry> = {};
  let currentId: string | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;
    const section = /^\[mods\.(?:"([^"]+)"|([a-z0-9-]+))\]$/i.exec(line);
    if (section) {
      const id = (section[1] ?? section[2] ?? "").trim();
      if (PACK_ID_RE.test(id)) {
        currentId = id;
        mods[id] = mods[id] ?? { id, enabled: true };
      } else {
        currentId = null;
      }
      continue;
    }
    if (line.startsWith("[")) {
      currentId = null;
      continue;
    }
    if (!currentId) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = parseTomlScalar(line.slice(eq + 1));
    const entry = mods[currentId]!;
    if (key === "enabled" && typeof val === "boolean") entry.enabled = val;
    else if (key === "version" && typeof val === "string") entry.version = val;
    else if (key === "sha256" && typeof val === "string") entry.sha256 = val.toLowerCase();
    else if (key === "filename" && typeof val === "string") entry.filename = val;
  }

  return { schema: 1, mods };
}

export function serializeModStateToml(doc: ModStateDoc): string {
  const lines = ["schema = 1"];
  const ids = Object.keys(doc.mods).sort();
  for (const id of ids) {
    const entry = doc.mods[id];
    if (!entry || !PACK_ID_RE.test(id)) continue;
    lines.push("", `[mods.${tomlString(id)}]`, `enabled = ${entry.enabled ? "true" : "false"}`);
    if (entry.version) lines.push(`version = ${tomlString(entry.version)}`);
    if (entry.sha256) lines.push(`sha256 = ${tomlString(entry.sha256.toLowerCase())}`);
    if (entry.filename) lines.push(`filename = ${tomlString(entry.filename)}`);
  }
  return `${lines.join("\n")}\n`;
}

function parseSemVer(version?: string): [number, number, number] | null {
  if (!version) return null;
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemVer(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

export function computeModInstallStatus(
  entry: ModCatalogEntry,
  installed: ModStateEntry | undefined,
): ModInstallStatus {
  if (!installed) return "not-installed";
  if (installed.sha256 && entry.sha256 && installed.sha256.toLowerCase() !== entry.sha256.toLowerCase()) {
    return "update-available";
  }
  const localVer = parseSemVer(installed.version);
  const remoteVer = parseSemVer(entry.version);
  if (localVer && remoteVer && compareSemVer(remoteVer, localVer) > 0) {
    return "update-available";
  }
  return "up-to-date";
}

export async function verifySha256(bytes: Uint8Array, expectedHex: string): Promise<boolean> {
  const expected = expectedHex.trim().toLowerCase();
  if (!SHA256_RE.test(expected)) return false;
  if (!globalThis.crypto?.subtle) return false;
  const digestBuf = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  const actual = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return actual === expected;
}

export async function fetchModCatalog(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Pack catalog HTTP ${response.status}`);
  const source = await response.text();
  return { source, ...parseModCatalogToml(source, url) };
}

export async function fetchPack(pack: ModCatalogEntry) {
  const response = await fetch(pack.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== pack.bytes || !await verifySha256(bytes, pack.sha256)) {
    throw new Error("Pack size or SHA-256 verification failed");
  }
  return { filename: modArchiveName(pack.id), bytes };
}

export function packFile({ filename, bytes }: Awaited<ReturnType<typeof fetchPack>>) {
  return new File([bytes], filename, { type: "application/zip" });
}

export function loadLocalModState(): ModStateDoc {
  try {
    const raw =
      typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage.getItem(MOD_STATE_STORAGE_KEY)
        : null;
    if (!raw) return { schema: 1, mods: {} };
    return parseModStateToml(raw);
  } catch {
    return { schema: 1, mods: {} };
  }
}

export const MOD_STATE_CHANGED = "bof3-mod-state-changed";

export function saveLocalModState(doc: ModStateDoc): void {
  try {
    if (typeof globalThis.localStorage === "undefined") return;
    globalThis.localStorage.setItem(MOD_STATE_STORAGE_KEY, serializeModStateToml(doc));
    globalThis.dispatchEvent?.(new Event(MOD_STATE_CHANGED));
  } catch {
    /* ignore storage limits */
  }
}

async function archiveModId(source: ByteSliceSource): Promise<string> {
  const { Reader, TextWriter, ZipReader } = await import("@zip.js/zip.js");
  const reader = new Reader(source);
  reader.size = source.size;
  reader.readUint8Array = async (start, length) =>
    new Uint8Array(await source.slice(start, start + length).arrayBuffer());
  const zip = new ZipReader(reader, { useWebWorkers: false });
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (entry.filename !== "mod.toml" || entry.directory) continue;
      if (entry.uncompressedSize > 65536) throw new Error("Oversized mod.toml");
      const manifest = await entry.getData(new TextWriter(), { checkSignature: true });
      const id = /^\s*id\s*=\s*["']([a-z0-9][a-z0-9._-]*)["']/im.exec(manifest)?.[1];
      if (id) return id;
      break;
    }
    throw new Error("Missing mod.toml ID");
  } finally {
    await zip.close();
  }
}

export interface PreviewPack {
  file: LocalInputFile;
  id: string;
  label: string;
  enabled: boolean;
}

async function catalogPreviews(url: string, localNames: string[], errors: string[]) {
  const localIds = new Set(localNames.map(modArchiveStem));
  const catalog = await fetchModCatalog(url);
  const packs = catalog.packs.filter(pack => !localIds.has(pack.id));
  const movie = packs.find(pack => pack.category === "movie");
  const data = packs.filter(pack => pack.category !== "movie");
  const releases = await Promise.all(data.map(async pack => {
    try {
      const file = makeLocalInputFile(packFile(await fetchPack(pack)));
      return { file, label: pack.name, enabled: pack.defaultEnabled, id: pack.id };
    } catch {
      errors.push(`${pack.name} unavailable`);
      return null;
    }
  }));
  return { movie, releases: releases.filter(pack => pack !== null) };
}

// Later entries replace earlier ones by manifest ID, matching Enhanced discovery.
function zipLast(a: { name: string }, b: { name: string }) {
  return Number(/\.zip$/i.test(a.name)) - Number(/\.zip$/i.test(b.name));
}

export async function previewPacks(
  catalogUrl: string,
  local: LocalInputFile[],
  studio: boolean,
  state: ModStateDoc,
) {
  const errors: string[] = [];
  const files = new Map(local.map(file => [file.name, file]));
  const [{ movie, releases }, remote] = await Promise.all([
    catalogPreviews(catalogUrl, [...files.keys()], errors).catch(() => {
      errors.push("Public catalog unavailable");
      return { movie: undefined, releases: [] };
    }),
    studio ? studioPackSources().catch(() => {
      errors.push("Studio packs unavailable");
      return [];
    }) : [],
  ]);
  const packs = new Map<string, PreviewPack>(releases.map(pack => [pack.id, pack]));
  const candidates = [
    ...remote.filter(pack => !files.has(pack.name)).sort(zipLast)
      .map(pack => ({ file: makeLocalInputFile(pack), origin: "Studio" })),
    ...[...files.values()].sort(zipLast).map(file => ({ file, origin: "Local" })),
  ];
  for (const { file, origin } of candidates) {
    try {
      const id = await archiveModId(file.source);
      const enabled = origin === "Local" || packs.get(id)?.enabled === true;
      packs.set(id, { file, label: `${file.name} · ${origin}`, id, enabled });
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : "Invalid archive"}`);
    }
  }
  for (const pack of packs.values()) pack.enabled = state.mods[pack.id]?.enabled ?? pack.enabled;
  return { packs: [...packs.values()], movie, errors };
}
