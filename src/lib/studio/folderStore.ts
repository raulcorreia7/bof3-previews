const DB_NAME = "bof3-previews-folders";
const STORE_NAME = "handles";
const DATA_FOLDER_KEY = "data-folder";
const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".cache"]);

export interface WritableDirectoryHandle {
  readonly name: string;
  queryPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(opts?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  getDirectoryHandle(
    name: string,
    opts?: { create?: boolean },
  ): Promise<WritableDirectoryHandle>;
  getFileHandle(
    name: string,
    opts?: { create?: boolean },
  ): Promise<{
    getFile(): Promise<File>;
    createWritable(): Promise<{
      write(data: Uint8Array | ArrayBuffer | string | Blob): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
  values(): AsyncIterable<
    | { readonly kind: "file"; readonly name: string; getFile(): Promise<File> }
    | (WritableDirectoryHandle & { readonly kind: "directory" })
  >;
}

function openFolderDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDirectoryHandle(handle: WritableDirectoryHandle): Promise<boolean> {
  const db = await openFolderDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(handle, DATA_FOLDER_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadDirectoryHandle(): Promise<WritableDirectoryHandle | null> {
  const db = await openFolderDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(DATA_FOLDER_KEY);
      req.onsuccess = () => resolve((req.result as WritableDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearDirectoryHandle(): Promise<void> {
  const db = await openFolderDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(DATA_FOLDER_KEY);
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

export async function collectHandleFiles(
  handle: WritableDirectoryHandle,
  depth = 0,
  maxDepth = 4,
): Promise<File[]> {
  const out: File[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind === "file") {
      out.push(await entry.getFile());
    } else if (entry.kind === "directory" && depth < maxDepth && !SKIP_DIRS.has(entry.name)) {
      out.push(...(await collectHandleFiles(entry, depth + 1, maxDepth)));
    }
  }
  return out;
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
    const files = await collectHandleFiles(handle);
    return {
      supported: true,
      cancelled: false,
      handle,
      folderName: handle.name,
      files,
      writable: true,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { supported: true, cancelled: true };
    }
    return { supported: false };
  }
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
