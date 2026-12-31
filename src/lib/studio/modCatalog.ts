import { isValidRuntimeUrl } from "./discovery.ts";

export const DEFAULT_MOD_CATALOG_URL =
  "https://github.com/raulcorreia7/bof3-mods/releases/latest/download/catalog.toml";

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

export function saveLocalModState(doc: ModStateDoc): void {
  try {
    if (typeof globalThis.localStorage === "undefined") return;
    globalThis.localStorage.setItem(MOD_STATE_STORAGE_KEY, serializeModStateToml(doc));
  } catch {
    /* ignore storage limits */
  }
}
