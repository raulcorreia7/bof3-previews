<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import DiscIcon from "@lucide/svelte/icons/disc";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import PackageIcon from "@lucide/svelte/icons/package";
  import PlayIcon from "@lucide/svelte/icons/play";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import ServerIcon from "@lucide/svelte/icons/server";
  import TerminalIcon from "@lucide/svelte/icons/terminal";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import { toast } from "svelte-sonner";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import * as Select from "$lib/components/ui/select/index.js";
  import { Separator } from "$lib/components/ui/separator/index.js";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { copyToClipboard } from "$lib/clipboard.ts";
  import {
    autoWireStudioServer,
    discoverStudioServer,
    isValidDiscUrl,
    isValidRuntimeUrl,
    labelFromUrl,
    parseSourcesToml,
  } from "$lib/studio/discovery.ts";
  import {
    clearAllPersistedDiscCaches,
    collectHandleFilesWithPaths,
    ensureDirectoryPermission,
    ensureFileHandlesPermission,
    extractDroppedItems,
    loadFileHandles,
    loadOpfsDiscCache,
    loadSavedFolderRecord,
    pickAndPersistDataFolder,
    pickAndPersistDiscFiles,
    readTextFromDirectory,
    type SavedFilesRecord,
    type SavedFolderRecord,
    saveDirectoryHandle,
    saveFileHandles,
    saveOpfsDiscCache,
    selectCacheableFolderFiles,
    toOpfsCacheMeta,
    type WritableDirectoryHandle,
    writeFileToDirectory,
  } from "$lib/studio/folderStore.ts";
  import {
    computeModInstallStatus,
    DEFAULT_MOD_CATALOG_URL,
    loadLocalModState,
    type ModCatalogEntry,
    type ModStateDoc,
    parseModCatalogToml,
    parseModStateToml,
    saveLocalModState,
    serializeModStateToml,
    verifySha256,
  } from "$lib/studio/modCatalog.ts";
  import {
    applyLocalFolderScan,
    attachDiscFiles,
    formatBytesCompact,
    formatStreamTelemetry,
    hasLiveEngineReady,
    makeLocalInputFile,
    scanLocalFolderFiles,
  } from "$lib/studio/streamHost.ts";
  import {
    EMPTY_INPUTS_STATE,
    type OpfsDiscManifest,
    STUDIO_SERVER_PRESETS,
    type StreamTelemetry,
    type StudioInputsState,
  } from "$lib/studio/types.ts";

  interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    inputs: StudioInputsState;
    telemetry: StreamTelemetry;
    onChangeInputs: (next: StudioInputsState) => void;
    onLaunchLive?: () => void;
  }

  let {
    open,
    onOpenChange,
    inputs,
    telemetry,
    onChangeInputs,
    onLaunchLive,
  }: Props = $props();

  let serverUrl = $state("http://127.0.0.1:8765");
  let probing = $state(false);
  let customEngineUrl = $state("");
  let customDiscUrl = $state("");
  let folderInputEl = $state<HTMLInputElement | null>(null);
  let discInputEl = $state<HTMLInputElement | null>(null);

  // Shared IndexedDB (bof3-web-handles) + OPFS (bof3-disc-cache/v1) persistence state
  let savedDirRecord = $state<SavedFolderRecord | null>(null);
  let savedFilesRecord = $state<SavedFilesRecord | null>(null);
  let activeDirHandle = $state<WritableDirectoryHandle | null>(null);
  let opfsManifest = $state<OpfsDiscManifest | null>(null);
  let cachingPct = $state<number | null>(null);
  let dragOver = $state(false);
  let dirWritable = $state(false);
  let reconnectingFolder = $state(false);

  // Mod catalog & mod_state.toml state
  let catalogUrl = $state(DEFAULT_MOD_CATALOG_URL);
  let catalogPacks = $state<ModCatalogEntry[]>([]);
  let loadingCatalog = $state(false);
  let installingPackId = $state<string | null>(null);
  let modState = $state<ModStateDoc>(loadLocalModState());

  // Self-host / Desktop install snippet tab
  let deployTab = $state<"docker" | "desktop">("docker");
  let copiedSnippet = $state<string | null>(null);

  const DOCKER_COMPOSE_SNIPPET = `services:
  bof3-previews:
    image: ghcr.io/raulcorreia7/bof3-previews:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    read_only: true
    mem_limit: 64m`;

  const DESKTOP_INSTALL_SNIPPET = `# Download the latest desktop release from:
# https://github.com/raulcorreia7/bof3-enhanced/releases/latest
# Or start the local Studio API server from bof3-tools:
bof3-edit serve --port 8765 --data-dir ./bof3-data`;

  $effect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.all([
      loadOpfsDiscCache(),
      loadSavedFolderRecord(),
      loadFileHandles(),
    ]).then(([loadedOpfs, dirRec, filesRec]) => {
      if (cancelled) return;
      opfsManifest = loadedOpfs?.manifest ?? null;
      savedDirRecord = dirRec;
      savedFilesRecord = filesRec;
      if (loadedOpfs && inputs.disc.kind === "none") {
        const meta = toOpfsCacheMeta(loadedOpfs.manifest);
        if (loadedOpfs.manifest.kind === "folder") {
          const scan = scanLocalFolderFiles(loadedOpfs.files, {
            folderName: loadedOpfs.manifest.name,
            createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
          });
          onChangeInputs(applyLocalFolderScan(inputs, scan, meta));
        } else {
          onChangeInputs({ ...inputs, disc: attachDiscFiles(loadedOpfs.files, meta) });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  });

  const activeCacheInfo = $derived.by(() => {
    if (opfsManifest) {
      return {
        name: opfsManifest.name,
        totalBytes: opfsManifest.totalBytes,
        kind: opfsManifest.kind,
      };
    }
    if (inputs.disc.kind === "local" && inputs.disc.opfsCache) {
      return {
        name: inputs.disc.opfsCache.name,
        totalBytes: inputs.disc.opfsCache.totalBytes,
        kind: inputs.disc.opfsCache.kind,
      };
    }
    return null;
  });

  const hasSavedPersistence = $derived(
    Boolean(activeCacheInfo || savedDirRecord || savedFilesRecord),
  );

  const liveReady = $derived(hasLiveEngineReady(inputs));

  const serverEngines = $derived(
    inputs.studioServer.kind === "connected" ? (inputs.studioServer.engines ?? []) : [],
  );

  const engineSelectValue = $derived.by(() => {
    const eng = inputs.engine;
    if (eng.kind === "none") return "auto";
    if (eng.kind === "local") return "local";
    if (eng.origin === "auto") return "auto";
    const matched = serverEngines.find((e) => e.url === eng.url);
    return matched ? `engine:${matched.id}` : "custom";
  });

  const catalogRows = $derived(
    catalogPacks.map((pack) => {
      const installed = modState.mods[pack.id];
      return {
        pack,
        installed,
        status: computeModInstallStatus(pack, installed),
      };
    }),
  );

  const engineOriginBadge = $derived.by(() => {
    if (inputs.engine.kind === "url") {
      if (inputs.engine.origin === "query") return "Query";
      if (inputs.engine.origin === "user") return "User";
      return "Auto";
    }
    if (inputs.engine.kind === "local") return "Local";
    return null;
  });

  async function persistModState(next: ModStateDoc) {
    modState = next;
    saveLocalModState(next);
    if (activeDirHandle && dirWritable) {
      await writeFileToDirectory(activeDirHandle, "mods/mod_state.toml", serializeModStateToml(next));
    }
  }

  async function cacheFilesToOpfs(
    name: string,
    kind: "image" | "folder",
    entries: Array<{ path: string; source: File }>,
    applyNext: (meta: ReturnType<typeof toOpfsCacheMeta>) => void,
  ) {
    const toCache = kind === "folder" ? selectCacheableFolderFiles(entries) : entries;
    if (toCache.length === 0) return;
    cachingPct = 0;
    try {
      const manifest = await saveOpfsDiscCache({
        name,
        kind,
        files: toCache,
        onProgress: (done, total) => {
          cachingPct = total > 0 ? Math.round((done / total) * 100) : 100;
        },
      });
      if (manifest) {
        opfsManifest = manifest;
        applyNext(toOpfsCacheMeta(manifest));
      }
    } finally {
      cachingPct = null;
    }
  }

  async function mountDirectoryHandle(handle: WritableDirectoryHandle, writable: boolean) {
    const filesWithPaths = await collectHandleFilesWithPaths(handle);
    const files = filesWithPaths.map((f) => f.file);
    const scan = scanLocalFolderFiles(files, {
      folderName: handle.name,
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    activeDirHandle = handle;
    savedDirRecord = { name: handle.name, handle, savedAt: Date.now() };
    dirWritable = writable;
    const mounted = applyLocalFolderScan(inputs, scan);
    onChangeInputs(mounted);

    const existingStateText = await readTextFromDirectory(handle, "mods/mod_state.toml");
    if (existingStateText) {
      const parsed = parseModStateToml(existingStateText);
      modState = parsed;
      saveLocalModState(parsed);
    }
    toast.success(`Mounted ${handle.name}: ${scan.summaryLabel}`);
    void cacheFilesToOpfs(
      handle.name,
      "folder",
      filesWithPaths.map((f) => ({ path: f.path, source: f.file })),
      (meta) => {
        if (mounted.disc.kind === "local") {
          onChangeInputs({ ...mounted, disc: { ...mounted.disc, opfsCache: meta } });
        }
      },
    );
  }

  async function handlePickFolder() {
    const picked = await pickAndPersistDataFolder();
    if (picked.supported) {
      if (picked.cancelled) return;
      const scan = scanLocalFolderFiles(picked.files, {
        folderName: picked.folderName,
        createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
      });
      activeDirHandle = picked.handle;
      savedDirRecord = { name: picked.folderName, handle: picked.handle, savedAt: Date.now() };
      dirWritable = picked.writable;
      const mounted = applyLocalFolderScan(inputs, scan);
      onChangeInputs(mounted);

      const existingStateText = await readTextFromDirectory(picked.handle, "mods/mod_state.toml");
      if (existingStateText) {
        const parsed = parseModStateToml(existingStateText);
        modState = parsed;
        saveLocalModState(parsed);
      }
      toast.success(`Mounted ${picked.folderName}: ${scan.summaryLabel}`);
      void cacheFilesToOpfs(
        picked.folderName,
        "folder",
        picked.filesWithPaths.map((f) => ({ path: f.path, source: f.file })),
        (meta) => {
          if (mounted.disc.kind === "local") {
            onChangeInputs({ ...mounted, disc: { ...mounted.disc, opfsCache: meta } });
          }
        },
      );
      return;
    }
    folderInputEl?.click();
  }

  async function handleReconnectSaved() {
    if (savedDirRecord) {
      reconnectingFolder = true;
      try {
        const perm = await ensureDirectoryPermission(savedDirRecord.handle, "readwrite");
        if (!perm.granted) {
          toast.error("Folder permission was denied");
          return;
        }
        await mountDirectoryHandle(savedDirRecord.handle, perm.writable);
      } finally {
        reconnectingFolder = false;
      }
      return;
    }
    if (savedFilesRecord) {
      reconnectingFolder = true;
      try {
        const ok = await ensureFileHandlesPermission(savedFilesRecord.handles, true);
        if (!ok) {
          toast.error("Disc file permission was denied");
          return;
        }
        const files = await Promise.all(savedFilesRecord.handles.map((h) => h.getFile()));
        const nextDisc = attachDiscFiles(files);
        onChangeInputs({ ...inputs, disc: nextDisc });
        toast.success(`Reconnected ${savedFilesRecord.name}`);
        void cacheFilesToOpfs(
          savedFilesRecord.name,
          "image",
          files.map((f) => ({ path: f.name, source: f })),
          (meta) => {
            if (nextDisc.kind === "local") {
              onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: meta } });
            }
          },
        );
      } finally {
        reconnectingFolder = false;
      }
    }
  }

  async function handleForgetCachedDisc() {
    await clearAllPersistedDiscCaches();
    opfsManifest = null;
    savedDirRecord = null;
    savedFilesRecord = null;
    activeDirHandle = null;
    dirWritable = false;
    if (inputs.disc.kind === "local") {
      onChangeInputs({ ...inputs, disc: { kind: "none" } });
    }
    toast.info("Cleared cached disc and remembered handles");
  }

  function handleFallbackFolderChange(ev: Event) {
    const list = (ev.currentTarget as HTMLInputElement).files;
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
    const folderName = firstRel.includes("/") ? firstRel.split("/")[0]! : "Local Folder";
    const scan = scanLocalFolderFiles(files, {
      folderName,
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    const mounted = applyLocalFolderScan(inputs, scan);
    onChangeInputs(mounted);
    toast.success(`Mounted ${scan.summaryLabel}`);
    const entries = files.map((f) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const trimmed = rel.startsWith(`${folderName}/`) ? rel.slice(folderName.length + 1) : rel;
      return { path: trimmed || f.name, source: f };
    });
    void cacheFilesToOpfs(folderName, "folder", entries, (meta) => {
      if (mounted.disc.kind === "local") {
        onChangeInputs({ ...mounted, disc: { ...mounted.disc, opfsCache: meta } });
      }
    });
  }

  async function handleDropZone(ev: DragEvent) {
    ev.preventDefault();
    dragOver = false;
    if (!ev.dataTransfer) return;
    const dropped = await extractDroppedItems(ev.dataTransfer);
    if (dropped.kind === "folder") {
      await saveDirectoryHandle(dropped.handle);
      await mountDirectoryHandle(dropped.handle, true);
      return;
    }
    if (dropped.kind === "files" && dropped.files.length > 0) {
      if (dropped.handles.length > 0) {
        await saveFileHandles(dropped.handles);
        savedFilesRecord = {
          name: dropped.files[0]!.name,
          handles: dropped.handles,
          savedAt: Date.now(),
        };
      }
      const nextDisc = attachDiscFiles(dropped.files);
      onChangeInputs({ ...inputs, disc: nextDisc });
      toast.success(`Attached ${dropped.files[0]!.name} (caching to OPFS...)`);
      void cacheFilesToOpfs(
        dropped.files[0]!.name,
        "image",
        dropped.files.map((f) => ({ path: f.name, source: f })),
        (meta) => {
          if (nextDisc.kind === "local") {
            onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: meta } });
          }
        },
      );
    }
  }

  async function handleProbeServer(targetUrl: string) {
    probing = true;
    try {
      const result = await discoverStudioServer(targetUrl, {
        autoDetected: false,
        origin: "user",
      });
      if (result.kind === "connected") {
        onChangeInputs(autoWireStudioServer(inputs, result));
        toast.success(`Connected to ${result.label}`);
      } else {
        toast.error(`Studio Server not reachable at ${targetUrl || "same-origin"}`);
      }
    } finally {
      probing = false;
    }
  }

  function handleDisconnectServer() {
    onChangeInputs({
      ...inputs,
      studioServer: { kind: "none" },
      engine:
        inputs.engine.kind === "url" && inputs.engine.origin === "auto"
          ? { kind: "none" }
          : inputs.engine,
      disc:
        inputs.disc.kind === "url" && inputs.disc.origin === "auto"
          ? { kind: "none" }
          : inputs.disc,
    });
    toast.info("Disconnected Studio Server");
  }

  function handleEngineSelectChange(val: string) {
    if (val === "auto") {
      resetEngineOverride();
      return;
    }
    if (val === "custom") {
      const inputEl = document.querySelector<HTMLInputElement>('[data-testid="custom-engine-url"]');
      inputEl?.focus();
      return;
    }
    if (val.startsWith("engine:")) {
      const id = val.slice("engine:".length);
      const found = serverEngines.find((e) => e.id === id);
      if (found) {
        onChangeInputs({
          ...inputs,
          engine: { kind: "url", url: found.url, label: found.label, origin: "user" },
        });
        toast.success(`Selected engine: ${found.label}`);
      }
    }
  }

  function attachEngineUrl() {
    const trimmed = customEngineUrl.trim();
    if (!isValidRuntimeUrl(trimmed)) {
      toast.error("Enter a valid https://, localhost, or LAN/Tailscale engine URL");
      return;
    }
    onChangeInputs({
      ...inputs,
      engine: { kind: "url", url: trimmed, label: labelFromUrl(trimmed), origin: "user" },
    });
    customEngineUrl = "";
    toast.success("Engine runtime URL saved");
  }

  function resetEngineOverride() {
    const cleared: StudioInputsState = { ...inputs, engine: { kind: "none" } };
    onChangeInputs(
      inputs.studioServer.kind === "connected"
        ? autoWireStudioServer(cleared, inputs.studioServer)
        : cleared,
    );
    toast.success(
      inputs.studioServer.kind === "connected"
        ? "Using Auto (latest) WASM runtime"
        : "Cleared engine runtime override",
    );
  }

  async function attachDiscUrl() {
    const trimmed = customDiscUrl.trim();
    if (!isValidDiscUrl(trimmed)) {
      toast.error("Enter a valid https://, localhost, or LAN/Tailscale disc URL");
      return;
    }
    if (trimmed.endsWith(".toml")) {
      try {
        const res = await fetch(trimmed);
        if (!res.ok) throw new Error(res.statusText);
        const parsed = parseSourcesToml(await res.text());
        const next = { ...inputs };
        if (parsed.engineUrl) {
          next.engine = {
            kind: "url",
            url: parsed.engineUrl,
            label: labelFromUrl(parsed.engineUrl),
            origin: "user",
          };
        }
        if (parsed.discUrl) {
          next.disc = {
            kind: "url",
            url: parsed.discUrl,
            manifestType: "sources.toml",
            totalBytes: parsed.totalBytes ?? 0,
            label: labelFromUrl(parsed.discUrl),
            origin: "user",
          };
        }
        onChangeInputs(next);
        customDiscUrl = "";
        toast.success("Parsed sources.toml endpoints");
        return;
      } catch {
        toast.error("Failed to fetch sources.toml");
        return;
      }
    }
    onChangeInputs({
      ...inputs,
      disc: {
        kind: "url",
        url: trimmed,
        manifestType: "range",
        totalBytes: 0,
        label: labelFromUrl(trimmed),
        origin: "user",
      },
    });
    customDiscUrl = "";
    toast.success("HTTP Range disc endpoint attached");
  }

  async function handlePickDiscFiles() {
    const picked = await pickAndPersistDiscFiles();
    if (picked.supported) {
      if (picked.cancelled) return;
      savedFilesRecord = { name: picked.name, handles: picked.handles, savedAt: Date.now() };
      const nextDisc = attachDiscFiles(picked.files);
      onChangeInputs({ ...inputs, disc: nextDisc });
      toast.success(`Attached ${picked.name} (zero-copy + OPFS cache)`);
      void cacheFilesToOpfs(
        picked.name,
        "image",
        picked.files.map((f) => ({ path: f.name, source: f })),
        (meta) => {
          if (nextDisc.kind === "local") {
            onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: meta } });
          }
        },
      );
      return;
    }
    discInputEl?.click();
  }

  function handleDiscFileUpload(ev: Event) {
    const files = (ev.currentTarget as HTMLInputElement).files;
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const nextDisc = attachDiscFiles(list);
    onChangeInputs({
      ...inputs,
      disc: nextDisc,
    });
    toast.success("Local disc attached (zero-copy File.slice + OPFS cache)");
    void cacheFilesToOpfs(
      list[0]!.name,
      "image",
      list.map((f) => ({ path: f.name, source: f })),
      (meta) => {
        if (nextDisc.kind === "local") {
          onChangeInputs({ ...inputs, disc: { ...nextDisc, opfsCache: meta } });
        }
      },
    );
  }

  function handleModsUpload(ev: Event) {
    const files = (ev.currentTarget as HTMLInputElement).files;
    if (!files || files.length === 0) return;
    const added = Array.from(files).map((f) => makeLocalInputFile(f, f.type));
    onChangeInputs({ ...inputs, mods: [...inputs.mods, ...added] });
    toast.success(`Attached ${added.length} mod pack(s)`);
  }

  async function handleRefreshCatalog() {
    const trimmed = catalogUrl.trim();
    if (!isValidRuntimeUrl(trimmed)) {
      toast.error("Enter a valid https:// or loopback catalog.toml URL");
      return;
    }
    loadingCatalog = true;
    try {
      const res = await fetch(trimmed);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseModCatalogToml(await res.text(), trimmed);
      catalogPacks = parsed.packs;
      toast.success(`Loaded ${parsed.packs.length} pack(s) from catalog.toml`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Catalog load failed: ${msg}`);
    } finally {
      loadingCatalog = false;
    }
  }

  async function handleInstallOrUpdatePack(pack: ModCatalogEntry) {
    installingPackId = pack.id;
    try {
      const res = await fetch(pack.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      const valid = await verifySha256(bytes, pack.sha256);
      if (!valid) throw new Error("SHA-256 verification failed");

      const filename = `${pack.id}.pk4`;
      if (activeDirHandle && dirWritable) {
        await writeFileToDirectory(activeDirHandle, `mods/${filename}`, bytes);
      }

      const blob = new Blob([bytes], { type: "application/zip" });
      const fileSource = {
        name: filename,
        size: bytes.byteLength,
        slice: (s?: number, e?: number) => blob.slice(s, e),
      };
      const localEntry = makeLocalInputFile(fileSource, "application/zip");
      const filteredMods = inputs.mods.filter((m) => m.name !== filename);
      onChangeInputs({ ...inputs, mods: [...filteredMods, localEntry] });

      const nextDoc: ModStateDoc = {
        schema: 1,
        mods: {
          ...modState.mods,
          [pack.id]: {
            id: pack.id,
            enabled: true,
            version: pack.version,
            sha256: pack.sha256,
            filename,
          },
        },
      };
      await persistModState(nextDoc);
      toast.success(`Installed ${pack.name} (${formatBytesCompact(bytes.byteLength)})`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Install failed for ${pack.name}: ${msg}`);
    } finally {
      installingPackId = null;
    }
  }

  async function handleTogglePackEnabled(packId: string, enabled: boolean) {
    const existing = modState.mods[packId];
    if (!existing) return;
    const nextDoc: ModStateDoc = {
      schema: 1,
      mods: {
        ...modState.mods,
        [packId]: { ...existing, enabled },
      },
    };
    await persistModState(nextDoc);
  }

  async function copySnippet(key: string, text: string, label: string) {
    const ok = await copyToClipboard(text, label);
    if (ok) {
      copiedSnippet = key;
      window.setTimeout(() => {
        if (copiedSnippet === key) copiedSnippet = null;
      }, 1500);
    }
  }
</script>

<Sheet.Root {open} {onOpenChange}>
  <Sheet.Content side="right" class="studio-scroll flex w-full flex-col overflow-y-auto p-4 sm:max-w-md">
    <Sheet.Header class="space-y-1 text-left">
      <Sheet.Title class="flex items-center gap-2 text-sm font-semibold">
        <HardDriveIcon class="size-4 text-primary" />
        <span>Studio Live Inputs</span>
        {#if liveReady}
          <Badge variant="default" class="text-[10px]">Ready</Badge>
        {/if}
      </Sheet.Title>
      <Sheet.Description class="text-xs">
        Open your local data folder, connect a Studio Server / PIE backend, select a WASM runtime,
        or install schema-1 mod packs. Local files stream via zero-copy File.slice().
      </Sheet.Description>
    </Sheet.Header>

    <div class="mt-4 space-y-4 text-xs">
      <!-- 1. 1-Click Open / Drop / Reconnect Data Folder & Shared OPFS Disc Cache -->
      <Card.Root
        class={dragOver ? "border-primary bg-primary/5" : ""}
        ondragover={(ev) => {
          ev.preventDefault();
          dragOver = true;
        }}
        ondragleave={() => (dragOver = false)}
        ondrop={(ev) => void handleDropZone(ev)}
      >
        <Card.Header class="p-3 pb-2">
          <Card.Title class="flex items-center justify-between gap-1.5 text-xs">
            <span class="flex items-center gap-1.5">
              <FolderOpenIcon class="size-3.5 text-primary" />
              <span>Data Folder &amp; Shared Disc Cache</span>
            </span>
            {#if cachingPct !== null}
              <Badge variant="secondary" class="font-mono text-[10px]">
                Caching {cachingPct}%
              </Badge>
            {:else if activeCacheInfo}
              <Badge
                variant="secondary"
                data-testid="opfs-cached-badge"
                class="border-emerald-500/40 bg-emerald-500/15 font-mono text-[10px] text-emerald-300"
              >
                Cached · {activeCacheInfo.name} ({formatBytesCompact(activeCacheInfo.totalBytes)})
              </Badge>
            {:else if activeDirHandle}
              <Badge variant="secondary" class="font-mono text-[10px]">
                {activeDirHandle.name}{dirWritable ? " (RW)" : " (RO)"}
              </Badge>
            {/if}
          </Card.Title>
          <Card.Description class="text-[11px]">
            Pick or drop a disc (.bin/.cue/.iso) or game folder once. Cached in shared OPFS
            (bof3-disc-cache/v1) and bof3-web-handles across reloads and /engines/latest/ or
            /engines/openbof3/.
          </Card.Description>
        </Card.Header>
        <Card.Content class="space-y-2 p-3 pt-0">
          {#if (savedDirRecord || savedFilesRecord) && !activeDirHandle && !activeCacheInfo}
            <Button
              variant="default"
              size="sm"
              class="w-full gap-1.5 text-xs"
              disabled={reconnectingFolder}
              onclick={() => void handleReconnectSaved()}
            >
              <RefreshCwIcon class={`size-3.5 ${reconnectingFolder ? "animate-spin" : ""}`} />
              <span>1-Click Reconnect "{savedDirRecord?.name ?? savedFilesRecord?.name}"</span>
            </Button>
          {/if}
          <div class="flex gap-1.5">
            <Button
              variant={hasSavedPersistence ? "outline" : "default"}
              size="sm"
              class="flex-1 gap-1.5 text-xs"
              onclick={() => void handlePickFolder()}
            >
              <FolderOpenIcon class="size-3.5" />
              <span>{hasSavedPersistence ? "Change Folder" : "Open Data Folder"}</span>
            </Button>
            {#if hasSavedPersistence}
              <Button
                variant="ghost"
                size="sm"
                data-testid="forget-disc-cache"
                class="px-2 text-xs text-muted-foreground hover:text-destructive"
                onclick={() => void handleForgetCachedDisc()}
              >
                Forget
              </Button>
            {/if}
          </div>
          <input
            bind:this={folderInputEl}
            type="file"
            multiple
            webkitdirectory
            class="hidden"
            onchange={handleFallbackFolderChange}
          />
        </Card.Content>
      </Card.Root>

      <!-- 2. Connect Studio Server / PIE -->
      <div class="space-y-2">
        <Label class="flex items-center gap-1.5 text-xs font-semibold">
          <ServerIcon class="size-3.5 text-primary" />
          <span>Connect Server / PIE (/api/v1/*)</span>
        </Label>
        <div class="flex flex-wrap gap-1.5">
          {#each STUDIO_SERVER_PRESETS as preset (preset.url)}
            <Button
              variant="outline"
              size="xs"
              disabled={probing}
              onclick={() => {
                serverUrl = preset.url;
                void handleProbeServer(preset.url);
              }}
            >
              {preset.label} ({preset.hint})
            </Button>
          {/each}
        </div>
        <div class="flex gap-1.5">
          <Input
            bind:value={serverUrl}
            placeholder="http://127.0.0.1:8765 or https://studio.ts.net"
            class="h-8 text-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={probing}
            onclick={() => void handleProbeServer(serverUrl)}
            aria-label="Probe Studio Server"
          >
            <RefreshCwIcon class={`size-3.5 ${probing ? "animate-spin" : ""}`} />
          </Button>
        </div>
        {#if inputs.studioServer.kind === "connected"}
          <div class="space-y-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-300">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate font-medium">
                {inputs.studioServer.label}
                {#if inputs.studioServer.discSerial}
                  ({inputs.studioServer.discSerial})
                {/if}
              </span>
              <Button variant="ghost" size="xs" class="h-5 px-1.5 text-[10px]" onclick={handleDisconnectServer}>
                Disconnect
              </Button>
            </div>
            <div class="flex flex-wrap gap-1">
              <Badge variant={inputs.studioServer.hasDisc ? "default" : "outline"} class="h-4 px-1.5 text-[9px]">
                {inputs.studioServer.hasDisc ? "Disc Ready" : "No Server Disc"}
              </Badge>
              <Badge variant={inputs.studioServer.hasSlices ? "secondary" : "outline"} class="h-4 px-1.5 text-[9px]">
                {inputs.studioServer.hasSlices ? "Slices Enabled" : "Direct Launch"}
              </Badge>
              {#if inputs.studioServer.origin}
                <Badge variant="outline" class="h-4 px-1.5 font-mono text-[9px]">
                  {inputs.studioServer.origin}
                </Badge>
              {/if}
            </div>
          </div>
        {/if}
      </div>

      <Separator />

      <!-- 3. Engine Runtime <Select> (Auto Latest + Server Engines + Custom Override) -->
      <div class="space-y-2.5">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <Label class="text-xs font-semibold">WASM Engine Runtime</Label>
            {#if engineOriginBadge}
              <Badge variant="outline" class="h-4 px-1.5 font-mono text-[9px]">
                {engineOriginBadge}
              </Badge>
            {/if}
          </div>

          <Select.Root
            type="single"
            value={engineSelectValue}
            onValueChange={handleEngineSelectChange}
          >
            <Select.Trigger
              aria-label="WASM Engine Runtime"
              data-testid="engine-runtime-select"
              class="h-8 w-full justify-between bg-background text-xs"
            >
              <span class="truncate">
                {#if engineSelectValue === "auto"}
                  Auto (Latest)
                {:else if inputs.engine.kind !== "none"}
                  {inputs.engine.label}
                {:else}
                  Select WASM engine...
                {/if}
              </span>
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="auto" label="Auto (Latest)" class="text-xs">
                Auto (Latest from Studio Server)
              </Select.Item>
              {#each serverEngines as eng (eng.id)}
                <Select.Item value={`engine:${eng.id}`} label={eng.label} class="text-xs">
                  {eng.label}
                </Select.Item>
              {/each}
              <Select.Item value="custom" label="Custom URL Override" class="text-xs">
                Custom URL Override
              </Select.Item>
            </Select.Content>
          </Select.Root>

          <div class="flex gap-1.5">
            <Input
              bind:value={customEngineUrl}
              data-testid="custom-engine-url"
              placeholder="https://... or http://127.0.0.1:8765/engines/enhanced/"
              class="h-8 text-xs"
            />
            <Button variant="outline" size="sm" onclick={attachEngineUrl}>Set</Button>
          </div>
          {#if inputs.engine.kind !== "none"}
            <div class="flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
              <span class="truncate">Active: {inputs.engine.label}</span>
              <Button variant="ghost" size="xs" class="h-5 px-1.5 text-[10px]" onclick={resetEngineOverride}>
                {inputs.studioServer.kind === "connected" ? "Use Auto" : "Clear"}
              </Button>
            </div>
          {/if}
        </div>

        <div class="space-y-1">
          <Label class="flex items-center gap-1.5 text-xs font-semibold">
            <DiscIcon class="size-3.5" />
            <span>Disc Image (Zero-Copy Local or HTTP Range / sources.toml)</span>
          </Label>
          <div class="flex gap-1.5">
            <Input
              bind:value={customDiscUrl}
              placeholder="https://.../disc.bin or sources.toml"
              class="h-8 text-xs"
            />
            <Button variant="outline" size="sm" onclick={() => void attachDiscUrl()}>Set</Button>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="outline"
              size="xs"
              class="h-7 gap-1.5 px-2.5 text-[11px]"
              onclick={() => void handlePickDiscFiles()}
            >
              <DiscIcon class="size-3" />
              <span>{inputs.disc.kind === "local" ? "Change .bin / .cue" : "Pick .bin / .cue"}</span>
            </Button>
            <input
              bind:this={discInputEl}
              type="file"
              multiple
              accept=".bin,.cue,.iso,.img,.bfs"
              class="hidden"
              onchange={handleDiscFileUpload}
            />
            {#if inputs.disc.kind !== "none"}
              <span class="truncate font-mono text-[11px] text-muted-foreground">
                {inputs.disc.kind === "local"
                  ? `${inputs.disc.primaryName} (${formatBytesCompact(inputs.disc.totalBytes)})`
                  : inputs.disc.label}
              </span>
            {/if}
          </div>
        </div>
      </div>

      <Separator />

      <!-- 4. 1-Click Mod Catalog (schema-1 catalog.toml + mod_state.toml) -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <Label class="flex items-center gap-1.5 text-xs font-semibold">
            <PackageIcon class="size-3.5 text-primary" />
            <span>Mod Catalog (schema-1)</span>
          </Label>
          <label class="cursor-pointer text-[11px] text-primary hover:underline">
            + Add local .pk4
            <input
              type="file"
              multiple
              accept=".pk4,.zip"
              class="hidden"
              onchange={handleModsUpload}
            />
          </label>
        </div>

        <div class="flex gap-1.5">
          <Input
            bind:value={catalogUrl}
            placeholder="https://.../catalog.toml"
            class="h-8 font-mono text-[11px]"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={loadingCatalog}
            onclick={() => void handleRefreshCatalog()}
            aria-label="Fetch mod catalog"
          >
            <RefreshCwIcon class={`size-3.5 ${loadingCatalog ? "animate-spin" : ""}`} />
          </Button>
        </div>

        {#if catalogRows.length > 0}
          <div class="space-y-1.5">
            {#each catalogRows as row (row.pack.id)}
              <div class="flex items-center justify-between gap-2 rounded-md border bg-background/60 p-2">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-xs font-medium">{row.pack.name}</span>
                    {#if row.pack.version}
                      <Badge variant="outline" class="h-4 px-1 font-mono text-[9px]">
                        v{row.pack.version}
                      </Badge>
                    {/if}
                  </div>
                  <div class="truncate text-[10px] text-muted-foreground">
                    {row.pack.category ?? "mod"} · {formatBytesCompact(row.pack.bytes)}
                    {#if row.pack.description}
                      · {row.pack.description}
                    {/if}
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-1.5">
                  {#if row.installed}
                    <Switch
                      checked={row.installed.enabled}
                      onCheckedChange={(checked) => void handleTogglePackEnabled(row.pack.id, checked)}
                      aria-label={`Toggle ${row.pack.name}`}
                    />
                  {/if}
                  {#if row.status !== "up-to-date"}
                    <Button
                      variant={row.status === "update-available" ? "default" : "outline"}
                      size="xs"
                      class="h-6 gap-1 px-2 text-[10px]"
                      disabled={installingPackId === row.pack.id}
                      onclick={() => void handleInstallOrUpdatePack(row.pack)}
                    >
                      <DownloadIcon class="size-3" />
                      <span>{row.status === "update-available" ? "Update" : "Install"}</span>
                    </Button>
                  {:else}
                    <Badge variant="secondary" class="h-5 px-1.5 text-[9px]">Installed</Badge>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}

        {#if inputs.mods.length > 0}
          <div class="space-y-1">
            <div class="text-[11px] font-medium text-muted-foreground">
              Attached Packs ({inputs.mods.length})
            </div>
            {#each inputs.mods as mod (mod.id)}
              <div class="flex items-center justify-between rounded border bg-background/60 px-2 py-1 font-mono text-[11px]">
                <span class="truncate">{mod.name}</span>
                <span class="shrink-0 text-muted-foreground">{formatBytesCompact(mod.size)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <Separator />

      <!-- 5. Copyable Self-Host Docker Compose / Desktop Install -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <Label class="flex items-center gap-1.5 text-xs font-semibold">
            <TerminalIcon class="size-3.5 text-primary" />
            <span>Self-Host &amp; Desktop Install</span>
          </Label>
          <div class="flex gap-1">
            <Button
              variant={deployTab === "docker" ? "secondary" : "ghost"}
              size="xs"
              class="h-6 px-2 text-[10px]"
              onclick={() => (deployTab = "docker")}
            >
              Docker Compose
            </Button>
            <Button
              variant={deployTab === "desktop" ? "secondary" : "ghost"}
              size="xs"
              class="h-6 px-2 text-[10px]"
              onclick={() => (deployTab = "desktop")}
            >
              Desktop CLI
            </Button>
          </div>
        </div>

        <div class="relative rounded-md border bg-muted/40 p-2">
          <pre class="overflow-x-auto font-mono text-[10px] leading-relaxed text-foreground">{deployTab === "docker" ? DOCKER_COMPOSE_SNIPPET : DESKTOP_INSTALL_SNIPPET}</pre>
          <Button
            variant="outline"
            size="xs"
            class="mt-2 w-full gap-1.5 text-[11px]"
            onclick={() =>
              void copySnippet(
                deployTab,
                deployTab === "docker" ? DOCKER_COMPOSE_SNIPPET : DESKTOP_INSTALL_SNIPPET,
                deployTab === "docker" ? "Docker Compose copied" : "Desktop install commands copied",
              )}
          >
            {#if copiedSnippet === deployTab}
              <CheckIcon class="size-3 text-emerald-400" />
              <span>Copied</span>
            {:else}
              <CopyIcon class="size-3" />
              <span>Copy {deployTab === "docker" ? "compose.yaml" : "Desktop Commands"}</span>
            {/if}
          </Button>
        </div>
      </div>

      <!-- Live Stream Telemetry -->
      <div class="rounded-md border bg-background/60 p-2.5 font-mono text-[11px] text-muted-foreground">
        {formatStreamTelemetry(telemetry)}
      </div>
    </div>

    <Sheet.Footer class="mt-auto flex flex-row items-center justify-between gap-2 border-t pt-3">
      <Button
        variant="ghost"
        size="sm"
        class="gap-1.5 text-xs text-destructive"
        onclick={() => {
          onChangeInputs(EMPTY_INPUTS_STATE);
          toast.info("Cleared studio inputs");
        }}
      >
        <Trash2Icon class="size-3.5" />
        <span>Clear All</span>
      </Button>

      {#if liveReady && onLaunchLive}
        <Button
          variant="default"
          size="sm"
          class="gap-1.5 text-xs"
          onclick={() => {
            onOpenChange(false);
            onLaunchLive();
          }}
        >
          <PlayIcon class="size-3.5" />
          <span>Launch Live Engine</span>
        </Button>
      {/if}
    </Sheet.Footer>
  </Sheet.Content>
</Sheet.Root>
