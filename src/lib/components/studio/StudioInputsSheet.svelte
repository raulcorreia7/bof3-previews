<script lang="ts">
  import DiscIcon from "@lucide/svelte/icons/disc";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import PlayIcon from "@lucide/svelte/icons/play";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import ServerIcon from "@lucide/svelte/icons/server";
  import Trash2Icon from "@lucide/svelte/icons/trash-2";
  import { toast } from "svelte-sonner";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Separator } from "$lib/components/ui/separator/index.js";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import {
    applyLocalFolderScan,
    attachDiscFiles,
    autoWireStudioServer,
    discoverStudioServer,
    EMPTY_INPUTS_STATE,
    formatBytesCompact,
    formatStreamTelemetry,
    hasLiveEngineReady,
    isValidDiscUrl,
    isValidRuntimeUrl,
    labelFromUrl,
    makeLocalInputFile,
    parseSourcesToml,
    scanLocalFolderFiles,
    STUDIO_SERVER_PRESETS,
    type StreamTelemetry,
    type StudioInputsState,
    tryShowDirectoryPicker,
  } from "$lib/studioInputs.ts";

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

  const liveReady = $derived(hasLiveEngineReady(inputs));

  async function handleProbeServer(targetUrl: string) {
    probing = true;
    try {
      const result = await discoverStudioServer(targetUrl, { autoDetected: false });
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

  async function handlePickFolder() {
    const picked = await tryShowDirectoryPicker();
    if (picked.supported) {
      if (picked.cancelled) return;
      const scan = scanLocalFolderFiles(picked.files, {
        folderName: picked.folderName,
        createObjectUrl: (src) =>
          src instanceof Blob ? URL.createObjectURL(src) : undefined,
      });
      onChangeInputs(applyLocalFolderScan(inputs, scan));
      toast.success(`Mounted ${scan.summaryLabel}`);
      return;
    }
    folderInputEl?.click();
  }

  function handleFallbackFolderChange(ev: Event) {
    const list = (ev.currentTarget as HTMLInputElement).files;
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const scan = scanLocalFolderFiles(files, {
      folderName: "Local Folder",
      createObjectUrl: (src) =>
        src instanceof Blob ? URL.createObjectURL(src) : undefined,
    });
    onChangeInputs(applyLocalFolderScan(inputs, scan));
    toast.success(`Mounted ${scan.summaryLabel}`);
  }

  function attachEngineUrl() {
    const trimmed = customEngineUrl.trim();
    if (!isValidRuntimeUrl(trimmed)) {
      toast.error("Enter a valid https://, localhost, or LAN/Tailscale engine URL");
      return;
    }
    onChangeInputs({
      ...inputs,
      engine: { kind: "url", url: trimmed, label: labelFromUrl(trimmed) },
    });
    customEngineUrl = "";
    toast.success("Engine runtime URL attached");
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
        ? "Reverted to Studio Server latest WASM"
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
        let next = { ...inputs };
        if (parsed.engineUrl) {
          next.engine = {
            kind: "url",
            url: parsed.engineUrl,
            label: labelFromUrl(parsed.engineUrl),
          };
        }
        if (parsed.discUrl) {
          next.disc = {
            kind: "url",
            url: parsed.discUrl,
            manifestType: "sources.toml",
            totalBytes: parsed.totalBytes ?? 0,
            label: labelFromUrl(parsed.discUrl),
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
        Attach a local game folder or connect a local Studio Server to run scenes live in-browser.
        Zero bytes are uploaded; local files stream via zero-copy File.slice().
      </Sheet.Description>
    </Sheet.Header>

    <div class="mt-4 space-y-4 text-xs">
      <!-- 1-Click Local Game Folder -->
      <Card.Root>
        <Card.Header class="p-3 pb-2">
          <Card.Title class="flex items-center gap-1.5 text-xs">
            <FolderOpenIcon class="size-3.5 text-primary" />
            <span>1-Click Local Game Folder</span>
          </Card.Title>
          <Card.Description class="text-[11px]">
            Auto-detects disc (.cue/.bin), mods (.pk4/.zip), saves (.mcr/.srm), and local WASM shell.
          </Card.Description>
        </Card.Header>
        <Card.Content class="p-3 pt-0">
          <Button variant="default" size="sm" class="w-full gap-1.5 text-xs" onclick={handlePickFolder}>
            <FolderOpenIcon class="size-3.5" />
            <span>Select Local Game Folder</span>
          </Button>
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

      <!-- Studio Server Discovery -->
      <div class="space-y-2">
        <Label class="flex items-center gap-1.5 text-xs font-semibold">
          <ServerIcon class="size-3.5 text-primary" />
          <span>Studio Server (/api/v1/*)</span>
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
          >
            <RefreshCwIcon class={`size-3.5 ${probing ? "animate-spin" : ""}`} />
          </Button>
        </div>
        {#if inputs.studioServer.kind === "connected"}
          <div class="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
            Connected: {inputs.studioServer.label}
            {#if inputs.studioServer.discSerial}
              ({inputs.studioServer.discSerial})
            {/if}
          </div>
        {/if}
      </div>

      <Separator />

      <!-- Engine Runtime & Disc Endpoints -->
      <div class="space-y-2.5">
        <div class="space-y-1">
          <Label class="text-xs font-semibold">WASM Engine Runtime URL</Label>
          <div class="flex gap-1.5">
            <Input
              bind:value={customEngineUrl}
              placeholder="http://127.0.0.1:8080/runtime/index.html"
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

        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <Label class="text-xs font-semibold">Mod Packs ({inputs.mods.length})</Label>
            <label class="cursor-pointer text-[11px] text-primary hover:underline">
              + Add .pk4 / .zip
              <input
                type="file"
                multiple
                accept=".pk4,.zip"
                class="hidden"
                onchange={handleModsUpload}
              />
            </label>
          </div>
          {#if inputs.mods.length > 0}
            <div class="space-y-1">
              {#each inputs.mods as mod (mod.id)}
                <div class="flex items-center justify-between rounded border bg-background/60 px-2 py-1 font-mono text-[11px]">
                  <span class="truncate">{mod.name}</span>
                  <span class="shrink-0 text-muted-foreground">{formatBytesCompact(mod.size)}</span>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <Separator />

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
