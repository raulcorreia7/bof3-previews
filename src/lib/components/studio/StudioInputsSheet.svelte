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
    clearDirectoryHandle,
    collectHandleFiles,
    ensureDirectoryPermission,
    loadDirectoryHandle,
    pickAndPersistDataFolder,
    readTextFromDirectory,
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

  // Persisted IndexedDB Data Folder handle
  let savedDirHandle = $state<WritableDirectoryHandle | null>(null);
  let activeDirHandle = $state<WritableDirectoryHandle | null>(null);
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
    void loadDirectoryHandle().then((handle) => {
      if (!cancelled) savedDirHandle = handle;
    });
    return () => {
      cancelled = true;
    };
  });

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

  async function mountDirectoryHandle(handle: WritableDirectoryHandle, writable: boolean) {
    const files = await collectHandleFiles(handle);
    const scan = scanLocalFolderFiles(files, {
      folderName: handle.name,
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    activeDirHandle = handle;
    savedDirHandle = handle;
    dirWritable = writable;
    onChangeInputs(applyLocalFolderScan(inputs, scan));

    const existingStateText = await readTextFromDirectory(handle, "mods/mod_state.toml");
    if (existingStateText) {
      const parsed = parseModStateToml(existingStateText);
      modState = parsed;
      saveLocalModState(parsed);
    }
    toast.success(`Mounted ${handle.name}: ${scan.summaryLabel}`);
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
      savedDirHandle = picked.handle;
      dirWritable = picked.writable;
      onChangeInputs(applyLocalFolderScan(inputs, scan));

      const existingStateText = await readTextFromDirectory(picked.handle, "mods/mod_state.toml");
      if (existingStateText) {
        const parsed = parseModStateToml(existingStateText);
        modState = parsed;
        saveLocalModState(parsed);
      }
      toast.success(`Mounted ${picked.folderName}: ${scan.summaryLabel}`);
      return;
    }
    folderInputEl?.click();
  }

  async function handleReconnectSavedFolder() {
    if (!savedDirHandle) return;
    reconnectingFolder = true;
    try {
      const perm = await ensureDirectoryPermission(savedDirHandle, "readwrite");
      if (!perm.granted) {
        toast.error("Folder permission was denied");
        return;
      }
      await mountDirectoryHandle(savedDirHandle, perm.writable);
    } finally {
      reconnectingFolder = false;
    }
  }

  async function handleForgetFolder() {
    await clearDirectoryHandle();
    savedDirHandle = null;
    activeDirHandle = null;
    dirWritable = false;
    toast.info("Cleared remembered data folder");
  }

  function handleFallbackFolderChange(ev: Event) {
    const list = (ev.currentTarget as HTMLInputElement).files;
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const scan = scanLocalFolderFiles(files, {
      folderName: "Local Folder",
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    onChangeInputs(applyLocalFolderScan(inputs, scan));
    toast.success(`Mounted ${scan.summaryLabel}`);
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

  function handleDiscFileUpload(ev: Event) {
    const files = (ev.currentTarget as HTMLInputElement).files;
    if (!files || files.length === 0) return;
    onChangeInputs({
      ...inputs,
      disc: attachDiscFiles(Array.from(files)),
    });
    toast.success("Local disc attached (zero-copy File.slice)");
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
      <!-- 1. 1-Click Open / Reconnect Data Folder (IndexedDB FileSystemDirectoryHandle) -->
      <Card.Root>
        <Card.Header class="p-3 pb-2">
          <Card.Title class="flex items-center justify-between gap-1.5 text-xs">
            <span class="flex items-center gap-1.5">
              <FolderOpenIcon class="size-3.5 text-primary" />
              <span>Data Folder (Zero-Copy Local)</span>
            </span>
            {#if activeDirHandle}
              <Badge variant="secondary" class="font-mono text-[10px]">
                {activeDirHandle.name}{dirWritable ? " (RW)" : " (RO)"}
              </Badge>
            {/if}
          </Card.Title>
          <Card.Description class="text-[11px]">
            Auto-detects disc (.cue/.bin), mods (.pk4/.zip), mod_state.toml, saves (.mcr/.srm), and
            local WASM shell.
          </Card.Description>
        </Card.Header>
        <Card.Content class="space-y-2 p-3 pt-0">
          {#if savedDirHandle && !activeDirHandle}
            <Button
              variant="default"
              size="sm"
              class="w-full gap-1.5 text-xs"
              disabled={reconnectingFolder}
              onclick={() => void handleReconnectSavedFolder()}
            >
              <RefreshCwIcon class={`size-3.5 ${reconnectingFolder ? "animate-spin" : ""}`} />
              <span>1-Click Reconnect "{savedDirHandle.name}"</span>
            </Button>
          {/if}
          <div class="flex gap-1.5">
            <Button
              variant={savedDirHandle && !activeDirHandle ? "outline" : "default"}
              size="sm"
              class="flex-1 gap-1.5 text-xs"
              onclick={() => void handlePickFolder()}
            >
              <FolderOpenIcon class="size-3.5" />
              <span>{activeDirHandle ? "Change Data Folder" : "Open Data Folder"}</span>
            </Button>
            {#if savedDirHandle}
              <Button variant="ghost" size="sm" class="px-2 text-xs text-muted-foreground" onclick={() => void handleForgetFolder()}>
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
            <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] hover:bg-accent">
              <span>Attach local .bin / .cue</span>
              <input
                type="file"
                multiple
                accept=".bin,.cue,.iso,.img,.bfs"
                class="hidden"
                onchange={handleDiscFileUpload}
              />
            </label>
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
