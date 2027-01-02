import { modArchiveStem } from "./types.ts";
import type {
  ByteSliceSource,
  OpfsDiscCacheMeta,
  OpfsDiscFileEntry,
  OpfsDiscManifest,
} from "./types.ts";

// Shared IndexedDB namespace (version 1, store "folders") matching /engines/latest/ & /engines/openbof3/.
// Never bump DB version so sibling web shells opening version 1 never hit VersionError.
export const HANDLE_DB_NAME = "bof3-web-handles";
export const HANDLE_STORE_NAME = "folders";
export const LAST_FOLDER_KEY = "last-disc-folder";
export const LAST_FILES_KEY = "last-disc-files";

// Shared OPFS namespace matching /engines/latest/ and /engines/openbof3/.
export const OPFS_CACHE_ROOT = "bof3-disc-cache";
export const OPFS_CACHE_VERSION = "v1";
export const OPFS_CACHE_FILES_DIR = "files";
export const OPFS_MANIFEST_FILE = "manifest.json";

const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".cache"]);
const CACHEABLE_FOLDER_FILE_RE = /\.(cue|bin|iso|img|bfs|mcr|mcd|srm|bof3save|sav)$|^mod_state\.toml$/i;
const DISC_IMAGE_RE = /\.(bin|iso|img|bfs)$/i;
const CUE_FILE_RE = /\.cue$/i;
const CHUNK_WRITE_BYTES = 4 * 1024 * 1024;

export interface ReadableFileHandle {
  readonly kind?: "file";
  readonly name: string;
  getFile(): Promise<File>;
  queryPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
}

export interface OpfsWritableStreamLike {
  write(data: Uint8Array | ArrayBuffer | string | Blob): Promise<void>;
  close(): Promise<void>;
}

export interface OpfsFileHandleLike {
  readonly kind?: "file";
  readonly name?: string;
  getFile(): Promise<File>;
  createWritable(): Promise<OpfsWritableStreamLike>;
}

export interface OpfsDirectoryLike {
  readonly name?: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<OpfsDirectoryLike>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<OpfsFileHandleLike>;
  removeEntry?(name: string, opts?: { recursive?: boolean }): Promise<void>;
}

export interface WritableDirectoryHandle extends OpfsDirectoryLike {
  readonly name: string;
  queryPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<WritableDirectoryHandle>;
  values(): AsyncIterable<
    | (ReadableFileHandle & { readonly kind: "file" })
    | (WritableDirectoryHandle & { readonly kind: "directory" })
  >;
}

export interface SavedFolderRecord {
  name: string;
  handle: WritableDirectoryHandle;
  savedAt: number;
}

export interface SavedFilesRecord {
  name: string;
  handles: ReadableFileHandle[];
  savedAt: number;
}

export interface HandleFileWithPath {
  path: string;
  file: File;
}

export type RestoredDiscResult =
  | {
      source: "opfs";
      manifest: OpfsDiscManifest;
      files: File[];
      savedFolder: SavedFolderRecord | null;
      savedFiles: SavedFilesRecord | null;
    }
  | {
      source: "handle-folder";
      handle: WritableDirectoryHandle;
      folderName: string;
      files: File[];
      writable: boolean;
    }
  | {
      source: "handle-files";
      handles: ReadableFileHandle[];
      name: string;
      files: File[];
    }
  | {
      source: "prompt";
      savedFolder: SavedFolderRecord | null;
      savedFiles: SavedFilesRecord | null;
    }
  | { source: "none" };

export function toOpfsCacheMeta(manifest: OpfsDiscManifest): OpfsDiscCacheMeta {
  return {
    namespace: "bof3-disc-cache/v1",
    name: manifest.name,
    kind: manifest.kind,
    entryPath: manifest.entryPath,
    totalBytes: manifest.totalBytes,
    savedAt: manifest.savedAt,
  };
}

export function sanitizeRelativePath(raw: string): string | null {
  const normalized = raw.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "");
  const parts = normalized.split("/").filter((part) => part.length > 0);
  if (parts.length === 0) return null;
  if (parts.some((part) => part === "." || part === "..")) return null;
  return parts.join("/");
}

export function selectPrimaryEntryPath(entries: readonly OpfsDiscFileEntry[]): string {
  const cue = entries.find((e) => CUE_FILE_RE.test(e.path));
  if (cue) return cue.path;
  const largeDiscs = entries
    .filter((e) => DISC_IMAGE_RE.test(e.path) && e.size >= 10 * 1024 * 1024)
    .sort((a, b) => b.size - a.size);
  if (largeDiscs[0]) return largeDiscs[0].path;
  const anyDisc = entries
    .filter((e) => DISC_IMAGE_RE.test(e.path))
    .sort((a, b) => b.size - a.size);
  if (anyDisc[0]) return anyDisc[0].path;
  return entries[0]?.path ?? "";
}

export function selectCacheableFolderFiles<T extends { path: string; source: ByteSliceSource }>(
  items: readonly T[],
): T[] {
  const filtered = items.filter((item) => {
    const base = item.path.split("/").pop() ?? item.path;
    return Boolean(modArchiveStem(base)) || CACHEABLE_FOLDER_FILE_RE.test(base);
  });
  return filtered.length > 0 ? filtered : [...items];
}

function getIdbFactory(override?: IDBFactory): IDBFactory | null {
  if (override) return override;
  return typeof indexedDB !== "undefined" ? indexedDB : null;
}

function openHandleDb(idbFactory?: IDBFactory): Promise<IDBDatabase | null> {
  const idb = getIdbFactory(idbFactory);
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = idb.open(HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(HANDLE_STORE_NAME)) {
          req.result.createObjectStore(HANDLE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDirectoryHandle(
  handle: WritableDirectoryHandle,
  opts: { idbFactory?: IDBFactory } = {},
): Promise<boolean> {
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return false;
  const record: SavedFolderRecord = {
    name: handle.name || "Disc folder",
    handle,
    savedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(HANDLE_STORE_NAME).put(record, LAST_FOLDER_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadSavedFolderRecord(
  opts: { idbFactory?: IDBFactory } = {},
): Promise<SavedFolderRecord | null> {
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
      const req = tx.objectStore(HANDLE_STORE_NAME).get(LAST_FOLDER_KEY);
      req.onsuccess = () => {
        const val = req.result as SavedFolderRecord | WritableDirectoryHandle | undefined;
        if (!val) {
          resolve(null);
          return;
        }
        if ("handle" in val && val.handle) {
          resolve({
            name: val.name || val.handle.name || "Disc folder",
            handle: val.handle,
            savedAt: typeof val.savedAt === "number" ? val.savedAt : Date.now(),
          });
          return;
        }
        if ("getFileHandle" in val) {
          resolve({ name: val.name || "Disc folder", handle: val, savedAt: Date.now() });
          return;
        }
        resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadDirectoryHandle(
  opts: { idbFactory?: IDBFactory } = {},
): Promise<WritableDirectoryHandle | null> {
  const rec = await loadSavedFolderRecord(opts);
  return rec?.handle ?? null;
}

export async function clearDirectoryHandle(
  opts: { idbFactory?: IDBFactory } = {},
): Promise<void> {
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(HANDLE_STORE_NAME).delete(LAST_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveFileHandles(
  handles: readonly ReadableFileHandle[],
  opts: { name?: string; idbFactory?: IDBFactory } = {},
): Promise<boolean> {
  if (handles.length === 0) return false;
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return false;
  const primary =
    handles.find((h) => CUE_FILE_RE.test(h.name)) ??
    handles.find((h) => DISC_IMAGE_RE.test(h.name)) ??
    handles[0]!;
  const record: SavedFilesRecord = {
    name: opts.name || primary.name || "Disc image",
    handles: [...handles],
    savedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(HANDLE_STORE_NAME).put(record, LAST_FILES_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadFileHandles(
  opts: { idbFactory?: IDBFactory } = {},
): Promise<SavedFilesRecord | null> {
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
      const req = tx.objectStore(HANDLE_STORE_NAME).get(LAST_FILES_KEY);
      req.onsuccess = () => {
        const val = req.result as SavedFilesRecord | undefined;
        if (!val || !Array.isArray(val.handles) || val.handles.length === 0) {
          resolve(null);
          return;
        }
        resolve({
          name: val.name || val.handles[0]?.name || "Disc image",
          handles: val.handles,
          savedAt: typeof val.savedAt === "number" ? val.savedAt : Date.now(),
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearFileHandles(opts: { idbFactory?: IDBFactory } = {}): Promise<void> {
  const db = await openHandleDb(opts.idbFactory);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      tx.objectStore(HANDLE_STORE_NAME).delete(LAST_FILES_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function ensureDirectoryPermission(
  handle: WritableDirectoryHandle,
  mode: "read" | "readwrite" = "readwrite",
): Promise<{ granted: boolean; writable: boolean }> {
  try {
    if (typeof handle.queryPermission === "function") {
      const current = await handle.queryPermission({ mode });
      if (current === "granted") {
        return { granted: true, writable: mode === "readwrite" };
      }
    }
    if (typeof handle.requestPermission === "function") {
      const asked = await handle.requestPermission({ mode });
      if (asked === "granted") {
        return { granted: true, writable: mode === "readwrite" };
      }
      if (mode === "readwrite") {
        const readOnly = await handle.requestPermission({ mode: "read" });
        return { granted: readOnly === "granted", writable: false };
      }
      return { granted: false, writable: false };
    }
    return { granted: true, writable: mode === "readwrite" };
  } catch {
    return { granted: false, writable: false };
  }
}

export async function ensureFileHandlesPermission(
  handles: readonly ReadableFileHandle[],
  prompt = true,
): Promise<boolean> {
  try {
    for (const handle of handles) {
      if (typeof handle.queryPermission === "function") {
        const cur = await handle.queryPermission({ mode: "read" });
        if (cur === "granted") continue;
      }
      if (!prompt) return false;
      if (typeof handle.requestPermission === "function") {
        const asked = await handle.requestPermission({ mode: "read" });
        if (asked !== "granted") return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function collectHandleFilesWithPaths(
  handle: WritableDirectoryHandle,
  prefix = "",
  depth = 0,
  maxDepth = 4,
): Promise<HandleFileWithPath[]> {
  const out: HandleFileWithPath[] = [];
  for await (const entry of handle.values()) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "file") {
      out.push({ path: rel, file: await entry.getFile() });
    } else if (entry.kind === "directory" && depth < maxDepth && !SKIP_DIRS.has(entry.name)) {
      out.push(...(await collectHandleFilesWithPaths(entry, rel, depth + 1, maxDepth)));
    }
  }
  return out;
}

export async function collectHandleFiles(
  handle: WritableDirectoryHandle,
  depth = 0,
  maxDepth = 4,
): Promise<File[]> {
  const entries = await collectHandleFilesWithPaths(handle, "", depth, maxDepth);
  return entries.map((e) => e.file);
}

async function resolveOpfsRoot(override?: OpfsDirectoryLike): Promise<OpfsDirectoryLike | null> {
  if (override) return override;
  if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
  try {
    return (await navigator.storage.getDirectory()) as unknown as OpfsDirectoryLike;
  } catch {
    return null;
  }
}

async function getOpfsCacheVersionDir(
  root: OpfsDirectoryLike,
  create: boolean,
): Promise<OpfsDirectoryLike | null> {
  try {
    const cacheRoot = await root.getDirectoryHandle(OPFS_CACHE_ROOT, { create });
    return await cacheRoot.getDirectoryHandle(OPFS_CACHE_VERSION, { create });
  } catch {
    return null;
  }
}

async function getFileHandleAtRelativePath(
  baseDir: OpfsDirectoryLike,
  relPath: string,
  create: boolean,
): Promise<OpfsFileHandleLike | null> {
  const clean = sanitizeRelativePath(relPath);
  if (!clean) return null;
  const parts = clean.split("/");
  try {
    let dir = baseDir;
    for (let i = 0; i < parts.length - 1; i += 1) {
      dir = await dir.getDirectoryHandle(parts[i]!, { create });
    }
    return await dir.getFileHandle(parts[parts.length - 1]!, { create });
  } catch {
    return null;
  }
}

async function streamSourceToOpfsFile(
  source: ByteSliceSource,
  fileHandle: OpfsFileHandleLike,
  onChunkBytes?: (delta: number) => void,
): Promise<void> {
  const writable = await fileHandle.createWritable();
  if (
    typeof Blob !== "undefined" &&
    source instanceof Blob &&
    typeof source.stream === "function" &&
    typeof WritableStream !== "undefined" &&
    writable instanceof WritableStream
  ) {
    await source.stream().pipeTo(writable);
    onChunkBytes?.(source.size);
    return;
  }

  let offset = 0;
  try {
    while (offset < source.size) {
      const end = Math.min(source.size, offset + CHUNK_WRITE_BYTES);
      const chunk = source.slice(offset, end);
      const buf = await chunk.arrayBuffer();
      await writable.write(new Uint8Array(buf));
      offset = end;
      onChunkBytes?.(buf.byteLength);
    }
  } finally {
    await writable.close();
  }
}

export function parseOpfsDiscManifest(raw: unknown): OpfsDiscManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return null;
  if (typeof obj.name !== "string" || !obj.name.trim()) return null;
  if (obj.kind !== "image" && obj.kind !== "folder") return null;
  const entryPath = typeof obj.entryPath === "string" ? sanitizeRelativePath(obj.entryPath) : null;
  if (!entryPath) return null;
  if (typeof obj.totalBytes !== "number" || !Number.isFinite(obj.totalBytes) || obj.totalBytes < 0) {
    return null;
  }
  if (typeof obj.savedAt !== "number" || !Number.isFinite(obj.savedAt)) return null;
  if (!Array.isArray(obj.files) || obj.files.length === 0) return null;

  const files: OpfsDiscFileEntry[] = [];
  for (const item of obj.files) {
    if (!item || typeof item !== "object") return null;
    const entry = item as Record<string, unknown>;
    const clean = typeof entry.path === "string" ? sanitizeRelativePath(entry.path) : null;
    if (!clean || typeof entry.size !== "number" || !Number.isFinite(entry.size) || entry.size < 0) {
      return null;
    }
    files.push({ path: clean, size: entry.size });
  }
  return {
    version: 1,
    name: obj.name.trim(),
    kind: obj.kind,
    entryPath,
    totalBytes: obj.totalBytes,
    savedAt: obj.savedAt,
    files,
  };
}

export async function clearOpfsDiscCache(
  opts: { opfsRoot?: OpfsDirectoryLike } = {},
): Promise<void> {
  const root = await resolveOpfsRoot(opts.opfsRoot);
  if (!root) return;
  try {
    const cacheRoot = await root.getDirectoryHandle(OPFS_CACHE_ROOT, { create: false });
    if (typeof cacheRoot.removeEntry === "function") {
      await cacheRoot.removeEntry(OPFS_CACHE_VERSION, { recursive: true });
      return;
    }
  } catch {
    return;
  }
}

export async function saveOpfsDiscCache(opts: {
  name: string;
  kind: "image" | "folder";
  files: ReadonlyArray<{ path: string; source: ByteSliceSource }>;
  opfsRoot?: OpfsDirectoryLike;
  onProgress?: (doneBytes: number, totalBytes: number) => void;
}): Promise<OpfsDiscManifest | null> {
  const root = await resolveOpfsRoot(opts.opfsRoot);
  if (!root) return null;

  const sanitized: Array<{ path: string; source: ByteSliceSource }> = [];
  const seen = new Set<string>();
  for (const item of opts.files) {
    const clean = sanitizeRelativePath(item.path);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    sanitized.push({ path: clean, source: item.source });
  }
  if (sanitized.length === 0) return null;

  try {
    if (typeof navigator !== "undefined" && typeof navigator.storage?.persist === "function") {
      await navigator.storage.persist().catch(() => {});
    }

    await clearOpfsDiscCache({ opfsRoot: root });
    const v1Dir = await getOpfsCacheVersionDir(root, true);
    if (!v1Dir) return null;
    const filesDir = await v1Dir.getDirectoryHandle(OPFS_CACHE_FILES_DIR, { create: true });

    const totalBytes = sanitized.reduce((sum, f) => sum + f.source.size, 0);
    let doneBytes = 0;
    const entries: OpfsDiscFileEntry[] = [];

    for (const item of sanitized) {
      const fh = await getFileHandleAtRelativePath(filesDir, item.path, true);
      if (!fh) return null;
      await streamSourceToOpfsFile(item.source, fh, (delta) => {
        doneBytes += delta;
        opts.onProgress?.(Math.min(doneBytes, totalBytes), totalBytes);
      });
      entries.push({ path: item.path, size: item.source.size });
    }

    const manifest: OpfsDiscManifest = {
      version: 1,
      name: opts.name.trim() || entries[0]!.path,
      kind: opts.kind,
      entryPath: selectPrimaryEntryPath(entries),
      totalBytes,
      savedAt: Date.now(),
      files: entries,
    };

    const manifestHandle = await v1Dir.getFileHandle(OPFS_MANIFEST_FILE, { create: true });
    const writable = await manifestHandle.createWritable();
    await writable.write(JSON.stringify(manifest));
    await writable.close();
    return manifest;
  } catch {
    return null;
  }
}

export async function readOpfsDiscManifest(
  opts: { opfsRoot?: OpfsDirectoryLike } = {},
): Promise<OpfsDiscManifest | null> {
  const root = await resolveOpfsRoot(opts.opfsRoot);
  if (!root) return null;
  const v1Dir = await getOpfsCacheVersionDir(root, false);
  if (!v1Dir) return null;
  try {
    const fh = await v1Dir.getFileHandle(OPFS_MANIFEST_FILE, { create: false });
    const file = await fh.getFile();
    const parsed = JSON.parse(await file.text()) as unknown;
    return parseOpfsDiscManifest(parsed);
  } catch {
    return null;
  }
}

export async function loadOpfsDiscCache(
  opts: { opfsRoot?: OpfsDirectoryLike } = {},
): Promise<{ manifest: OpfsDiscManifest; files: File[] } | null> {
  const root = await resolveOpfsRoot(opts.opfsRoot);
  if (!root) return null;
  const v1Dir = await getOpfsCacheVersionDir(root, false);
  if (!v1Dir) return null;
  const manifest = await readOpfsDiscManifest({ opfsRoot: root });
  if (!manifest) return null;

  const filesDir = await v1Dir
    .getDirectoryHandle(OPFS_CACHE_FILES_DIR, { create: false })
    .catch(() => null);

  const files: File[] = [];
  for (const entry of manifest.files) {
    // Prefer canonical v1/files/<path> (shared with /engines/latest/ & /engines/openbof3/),
    // falling back to legacy flat v1/<path> layout for backward compatibility.
    const fh =
      (filesDir ? await getFileHandleAtRelativePath(filesDir, entry.path, false) : null) ??
      (await getFileHandleAtRelativePath(v1Dir, entry.path, false));
    if (!fh) return null;
    try {
      const file = await fh.getFile();
      if (file.size !== entry.size) return null;
      files.push(file);
    } catch {
      return null;
    }
  }
  return { manifest, files };
}

export async function clearAllPersistedDiscCaches(
  opts: { opfsRoot?: OpfsDirectoryLike; idbFactory?: IDBFactory } = {},
): Promise<void> {
  await Promise.all([
    clearOpfsDiscCache({ opfsRoot: opts.opfsRoot }),
    clearDirectoryHandle({ idbFactory: opts.idbFactory }),
    clearFileHandles({ idbFactory: opts.idbFactory }),
  ]);
}

export async function restorePersistedDiscCache(
  opts: { opfsRoot?: OpfsDirectoryLike; idbFactory?: IDBFactory } = {},
): Promise<RestoredDiscResult> {
  const [opfs, savedFolder, savedFiles] = await Promise.all([
    loadOpfsDiscCache({ opfsRoot: opts.opfsRoot }),
    loadSavedFolderRecord({ idbFactory: opts.idbFactory }),
    loadFileHandles({ idbFactory: opts.idbFactory }),
  ]);

  if (opfs) {
    return {
      source: "opfs",
      manifest: opfs.manifest,
      files: opfs.files,
      savedFolder,
      savedFiles,
    };
  }

  if (savedFolder) {
    const perm =
      typeof savedFolder.handle.queryPermission === "function"
        ? await savedFolder.handle.queryPermission({ mode: "read" }).catch(() => "prompt" as const)
        : "granted";
    if (perm === "granted") {
      try {
        const files = await collectHandleFiles(savedFolder.handle);
        const rwPerm =
          typeof savedFolder.handle.queryPermission === "function"
            ? await savedFolder.handle.queryPermission({ mode: "readwrite" }).catch(() => "prompt" as const)
            : "granted";
        return {
          source: "handle-folder",
          handle: savedFolder.handle,
          folderName: savedFolder.name,
          files,
          writable: rwPerm === "granted",
        };
      } catch {
        /* fall through to prompt */
      }
    }
  }

  if (savedFiles) {
    const granted = await ensureFileHandlesPermission(savedFiles.handles, false);
    if (granted) {
      try {
        const files = await Promise.all(savedFiles.handles.map((h) => h.getFile()));
        return {
          source: "handle-files",
          handles: savedFiles.handles,
          name: savedFiles.name,
          files,
        };
      } catch {
        /* fall through to prompt */
      }
    }
  }

  if (savedFolder || savedFiles) {
    return { source: "prompt", savedFolder, savedFiles };
  }
  return { source: "none" };
}

export async function pickAndPersistDataFolder(): Promise<
  | { supported: false }
  | { supported: true; cancelled: true }
  | {
      supported: true;
      cancelled: false;
      handle: WritableDirectoryHandle;
      folderName: string;
      files: File[];
      filesWithPaths: HandleFileWithPath[];
      writable: boolean;
    }
> {
  if (typeof window === "undefined") return { supported: false };
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<WritableDirectoryHandle>;
    }
  ).showDirectoryPicker;
  if (typeof picker !== "function") return { supported: false };

  try {
    const handle = await picker({ mode: "readwrite" });
    await saveDirectoryHandle(handle);
    const filesWithPaths = await collectHandleFilesWithPaths(handle);
    return {
      supported: true,
      cancelled: false,
      handle,
      folderName: handle.name,
      files: filesWithPaths.map((f) => f.file),
      filesWithPaths,
      writable: true,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { supported: true, cancelled: true };
    }
    return { supported: false };
  }
}

export async function pickAndPersistDiscFiles(): Promise<
  | { supported: false }
  | { supported: true; cancelled: true }
  | {
      supported: true;
      cancelled: false;
      handles: ReadableFileHandle[];
      files: File[];
      name: string;
    }
> {
  if (typeof window === "undefined") return { supported: false };
  const picker = (
    window as unknown as {
      showOpenFilePicker?: (opts?: {
        multiple?: boolean;
        types?: Array<{ description?: string; accept: Record<string, string[]> }>;
      }) => Promise<ReadableFileHandle[]>;
    }
  ).showOpenFilePicker;
  if (typeof picker !== "function") return { supported: false };

  try {
    const handles = await picker({
      multiple: true,
      types: [
        {
          description: "BOF3 Disc Images",
          accept: { "application/octet-stream": [".bin", ".cue", ".iso", ".img", ".bfs"] },
        },
      ],
    });
    if (handles.length === 0) return { supported: true, cancelled: true };
    const files = await Promise.all(handles.map((h) => h.getFile()));
    const primary =
      files.find((f) => CUE_FILE_RE.test(f.name)) ??
      files.find((f) => DISC_IMAGE_RE.test(f.name)) ??
      files[0]!;
    await saveFileHandles(handles, { name: primary.name });
    return {
      supported: true,
      cancelled: false,
      handles,
      files,
      name: primary.name,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { supported: true, cancelled: true };
    }
    return { supported: false };
  }
}

export async function extractDroppedItems(dataTransfer: DataTransfer): Promise<
  | { kind: "folder"; handle: WritableDirectoryHandle; folderName: string; filesWithPaths: HandleFileWithPath[] }
  | { kind: "files"; handles: ReadableFileHandle[]; files: File[] }
  | { kind: "none" }
> {
  const items = Array.from(dataTransfer.items ?? []);
  const fileHandles: ReadableFileHandle[] = [];

  for (const item of items) {
    const withHandle = item as DataTransferItem & {
      getAsFileSystemHandle?: () => Promise<WritableDirectoryHandle | ReadableFileHandle | null>;
    };
    if (typeof withHandle.getAsFileSystemHandle !== "function") continue;
    try {
      const handle = await withHandle.getAsFileSystemHandle();
      if (!handle) continue;
      if ("getFileHandle" in handle && "values" in handle) {
        const dir = handle as WritableDirectoryHandle;
        const filesWithPaths = await collectHandleFilesWithPaths(dir);
        return { kind: "folder", handle: dir, folderName: dir.name || "Dropped folder", filesWithPaths };
      }
      if ("getFile" in handle) {
        fileHandles.push(handle as ReadableFileHandle);
      }
    } catch {
      /* fallback to dataTransfer.files */
    }
  }

  if (fileHandles.length > 0) {
    const files = await Promise.all(fileHandles.map((h) => h.getFile()));
    return { kind: "files", handles: fileHandles, files };
  }

  const fallbackFiles = Array.from(dataTransfer.files ?? []);
  if (fallbackFiles.length > 0) {
    return { kind: "files", handles: [], files: fallbackFiles };
  }
  return { kind: "none" };
}

export async function readTextFromDirectory(
  root: WritableDirectoryHandle,
  relPath: string,
): Promise<string | null> {
  try {
    const parts = relPath.split("/").filter(Boolean);
    if (parts.length === 0) return null;
    let dir = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      dir = await dir.getDirectoryHandle(parts[i]!, { create: false });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1]!, { create: false });
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export async function writeFileToDirectory(
  root: WritableDirectoryHandle,
  relPath: string,
  data: Uint8Array | string,
): Promise<boolean> {
  try {
    const parts = relPath.split("/").filter(Boolean);
    if (parts.length === 0 || parts.some((p) => p === ".." || p === ".")) return false;
    let dir = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      dir = await dir.getDirectoryHandle(parts[i]!, { create: true });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1]!, { create: true });
    const writable = await fh.createWritable();
    await writable.write(data);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}
