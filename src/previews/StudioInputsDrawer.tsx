import { Dialog } from "@kobalte/core/dialog";
import {
  CheckCircle2,
  Cpu,
  Disc3,
  FolderArchive,
  FolderOpen,
  HardDrive,
  Link2,
  Save,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-solid";
import { createSignal, For, Show } from "solid-js";
import { Badge, Button, buttonStyles, PanelSection, SectionLabel } from "../ui/index.ts";
import {
  applyLocalFolderScan,
  attachDiscFiles,
  autoWireStudioServer,
  discoverStudioServer,
  formatBytesCompact,
  formatStreamTelemetry,
  isValidDiscUrl,
  isValidRuntimeUrl,
  labelFromUrl,
  type LocalFolderScanResult,
  makeLocalInputFile,
  parseSourcesToml,
  scanLocalFolderFiles,
  STUDIO_SERVER_PRESETS,
  type StreamTelemetry,
  type StudioInputsState,
  tryShowDirectoryPicker,
} from "./studioInputs.ts";
import { showToast } from "./toast.tsx";

export interface StudioInputsDrawerProps {
  open: boolean;
  state: StudioInputsState;
  telemetry: StreamTelemetry;
  onClose: () => void;
  onUpdateState: (updater: (prev: StudioInputsState) => StudioInputsState) => void;
  onResetAll: () => void;
}

export function StudioInputsDrawer(props: StudioInputsDrawerProps) {
  const [serverUrlDraft, setServerUrlDraft] = createSignal(
    props.state.studioServer.kind === "connected" ? props.state.studioServer.url : "",
  );
  const [probingServer, setProbingServer] = createSignal(false);
  const [scanningFolder, setScanningFolder] = createSignal(false);
  const [folderSummary, setFolderSummary] = createSignal<LocalFolderScanResult | null>(null);
  const [engineUrlDraft, setEngineUrlDraft] = createSignal(
    props.state.engine.kind === "url" ? props.state.engine.url : "",
  );
  const [discUrlDraft, setDiscUrlDraft] = createSignal(
    props.state.disc.kind === "url" ? props.state.disc.url : "",
  );
  const [urlError, setUrlError] = createSignal<string | null>(null);

  let folderFallbackRef: HTMLInputElement | undefined;
  let engineFileRef: HTMLInputElement | undefined;
  let discFileRef: HTMLInputElement | undefined;
  let sourcesTomlRef: HTMLInputElement | undefined;
  let modsFileRef: HTMLInputElement | undefined;
  let savesFileRef: HTMLInputElement | undefined;

  const connectStudioServer = async (overrideUrl?: string) => {
    const val = (overrideUrl !== undefined ? overrideUrl : serverUrlDraft()).trim();
    if (overrideUrl !== undefined) setServerUrlDraft(val);
    if (val && !isValidRuntimeUrl(val)) {
      setUrlError("Studio Server URL must be https:// or a local/LAN/Tailscale http:// URL.");
      return;
    }
    setUrlError(null);
    setProbingServer(true);
    try {
      const detected = await discoverStudioServer(val, { autoDetected: false });
      if (detected.kind === "connected") {
        props.onUpdateState((prev) => autoWireStudioServer(prev, detected));
        if (detected.engineUrl) setEngineUrlDraft(detected.engineUrl);
        if (detected.discUrl) setDiscUrlDraft(detected.discUrl);
        showToast(`Connected to ${detected.label}`);
      } else {
        setUrlError(
          `No bof3-studio-server responded at ${val ? `${val.replace(/\/+$/, "")}/api/v1/health` : "/api/v1/health"}. Using local File.slice() fallback.`,
        );
      }
    } finally {
      setProbingServer(false);
    }
  };

  const applyScannedFiles = (files: File[], folderName?: string) => {
    const scan = scanLocalFolderFiles(files, {
      folderName,
      createObjectUrl: (src) => (src instanceof Blob ? URL.createObjectURL(src) : undefined),
    });
    setFolderSummary(scan);
    const totalFound =
      scan.counts.disc + scan.counts.mods + scan.counts.saves + scan.counts.engine;
    if (totalFound === 0) {
      setUrlError("No .bin/.iso/.cue disc, .pk4/.zip mods, .mcr/.srm saves, or WASM shell found in folder.");
      return;
    }
    setUrlError(null);
    props.onUpdateState((prev) => applyLocalFolderScan(prev, scan));
    showToast(`Folder wired: ${scan.summaryLabel}`);
  };

  const handlePickLocalFolder = async () => {
    setUrlError(null);
    setScanningFolder(true);
    try {
      const result = await tryShowDirectoryPicker();
      if (!result.supported) {
        // Firefox / Safari / plain HTTP LAN fallback
        folderFallbackRef?.click();
        return;
      }
      if (result.cancelled) return;
      applyScannedFiles(result.files, result.folderName);
    } finally {
      setScanningFolder(false);
    }
  };

  const handleFolderFallbackChange = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const rel = (files[0] as File & { webkitRelativePath?: string })?.webkitRelativePath;
    const folderName = rel ? rel.split("/")[0] : undefined;
    applyScannedFiles(files, folderName);
  };

  const applyEngineUrl = () => {
    const val = engineUrlDraft().trim();
    if (!val) {
      props.onUpdateState((prev) => ({ ...prev, engine: { kind: "none" } }));
      setUrlError(null);
      return;
    }
    if (!isValidRuntimeUrl(val)) {
      setUrlError("Use an https:// URL or a local/LAN/Tailscale http:// URL.");
      return;
    }
    setUrlError(null);
    props.onUpdateState((prev) => ({
      ...prev,
      engine: { kind: "url", url: val, label: labelFromUrl(val) },
    }));
    showToast("Engine runtime URL attached");
  };

  const applyDiscUrl = () => {
    const val = discUrlDraft().trim();
    if (!val) {
      props.onUpdateState((prev) => ({ ...prev, disc: { kind: "none" } }));
      setUrlError(null);
      return;
    }
    if (!isValidDiscUrl(val)) {
      setUrlError("Disc Range URL must be https:// or a local/LAN/Tailscale http:// URL.");
      return;
    }
    setUrlError(null);
    const isToml = /\.toml($|\?)/i.test(val);
    props.onUpdateState((prev) => ({
      ...prev,
      disc: {
        kind: "url",
        url: val,
        manifestType: isToml ? "sources.toml" : "range",
        totalBytes: 0,
        label: labelFromUrl(val),
      },
    }));
    showToast(isToml ? "sources.toml manifest attached" : "HTTP Range disc URL attached");
  };

  const handleEngineFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).map((f) => makeLocalInputFile(f, f.type));
    const htmlEntry = Array.from(fileList).find((f) => /\.html?$/i.test(f.name));
    const entryUrl = htmlEntry ? URL.createObjectURL(htmlEntry) : undefined;
    props.onUpdateState((prev) => ({
      ...prev,
      engine: {
        kind: "local",
        files,
        entryUrl,
        label: htmlEntry?.name ?? `${files.length} runtime file${files.length === 1 ? "" : "s"}`,
      },
    }));
    showToast(`Attached ${files.length} local engine file${files.length === 1 ? "" : "s"}`);
  };

  const handleDiscFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const disc = attachDiscFiles(Array.from(fileList));
    props.onUpdateState((prev) => ({ ...prev, disc }));
    showToast("Disc attached via zero-copy File.slice() streaming");
  };

  const handleSourcesTomlFile = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSourcesToml(text);
    if (!parsed.discUrl && !parsed.engineUrl) {
      setUrlError("No valid disc_url or engine_url found in sources.toml.");
      return;
    }
    setUrlError(null);
    props.onUpdateState((prev) => ({
      ...prev,
      engine: parsed.engineUrl
        ? { kind: "url", url: parsed.engineUrl, label: labelFromUrl(parsed.engineUrl) }
        : prev.engine,
      disc: parsed.discUrl
        ? {
            kind: "url",
            url: parsed.discUrl,
            manifestType: "sources.toml",
            totalBytes: parsed.totalBytes ?? 0,
            label: `${file.name} (${labelFromUrl(parsed.discUrl)})`,
          }
        : prev.disc,
    }));
    if (parsed.engineUrl) setEngineUrlDraft(parsed.engineUrl);
    if (parsed.discUrl) setDiscUrlDraft(parsed.discUrl);
    showToast(`Loaded ${file.name}`);
  };

  const handleModFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const nextMods = Array.from(fileList).map((f) => makeLocalInputFile(f, f.type));
    props.onUpdateState((prev) => ({ ...prev, mods: [...prev.mods, ...nextMods] }));
    showToast(`Added ${nextMods.length} mod/asset pack${nextMods.length === 1 ? "" : "s"}`);
  };

  const handleSaveFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const nextSaves = Array.from(fileList).map((f) => makeLocalInputFile(f, f.type));
    props.onUpdateState((prev) => ({ ...prev, saves: [...prev.saves, ...nextSaves] }));
    showToast(`Added ${nextSaves.length} save file${nextSaves.length === 1 ? "" : "s"}`);
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/72 backdrop-blur-xs" />
        <Dialog.Content
          aria-label="Studio Inputs workspace"
          class="fixed top-0 right-0 bottom-0 z-50 flex w-[min(94vw,30rem)] max-w-full flex-col border-l border-line-strong bg-panel text-ink shadow-2xl outline-none"
        >
          {/* Drawer Header */}
          <div class="flex shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-4 py-3">
            <div class="min-w-0">
              <Dialog.Title class="flex items-center gap-2 text-sm font-semibold tracking-tight text-ink">
                <HardDrive class="size-4 text-accent" />
                <span>Studio Inputs & Live Runtime</span>
              </Dialog.Title>
              <Dialog.Description class="mt-0.5 text-[11px] text-mute">
                Connect a Studio Server or pick a local game folder in 1 click.
              </Dialog.Description>
            </div>
            <Dialog.CloseButton
              class={buttonStyles({ variant: "ghost", size: "icon" })}
              aria-label="Close Studio Inputs"
            >
              <X class="size-4" />
            </Dialog.CloseButton>
          </div>

          <div class="toc-scroll min-h-0 flex-1 overflow-y-auto">
            {/* Quick 1-Click Setup Strip: Select Local Folder + Connect Server */}
            <PanelSection class="space-y-2.5 bg-bg/45">
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  ref={folderFallbackRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: "" } as Record<string, string>)}
                  class="hidden"
                  onChange={(e) => handleFolderFallbackChange(e.currentTarget.files)}
                />
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  disabled={scanningFolder()}
                  onClick={() => void handlePickLocalFolder()}
                >
                  <FolderOpen class="size-3.5" />
                  <span>{scanningFolder() ? "Scanning..." : "Select Local Folder"}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  disabled={probingServer()}
                  onClick={() => void connectStudioServer()}
                >
                  <Server class="size-3.5 text-accent" />
                  <span>{probingServer() ? "Connecting..." : "Connect Server"}</span>
                </Button>
              </div>

              <Show when={folderSummary()}>
                {(summary) => (
                  <div class="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
                    <span class="flex min-w-0 items-center gap-1.5 truncate">
                      <CheckCircle2 class="size-3.5 shrink-0" />
                      <span class="truncate">
                        {summary().folderName ? `${summary().folderName}: ` : "Folder: "}
                        {summary().summaryLabel}
                      </span>
                    </span>
                  </div>
                )}
              </Show>

              <div class="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/6 p-2.5 text-[11px] leading-relaxed text-mute">
                <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
                <div>
                  <span class="font-medium text-ink">Local only, zero uploads:</span> discs stream
                  on demand via byte-range <code class="text-ink">File.slice()</code> without copying
                  650 MB into RAM.
                </div>
              </div>

              <Show when={urlError()}>
                {(err) => (
                  <p class="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
                    {err()}
                  </p>
                )}
              </Show>
            </PanelSection>

            {/* Live Partial-Stream Telemetry Chip */}
            <PanelSection class="space-y-2">
              <SectionLabel>Live Stream Telemetry</SectionLabel>
              <div class="rounded-lg border border-line bg-bg px-3 py-2.5 text-xs">
                <div class="flex flex-wrap items-center gap-1.5">
                  <Show when={props.state.studioServer.kind === "connected"}>
                    <Badge variant="success" pill>
                      <Server class="size-3" />
                      <span>Studio Server</span>
                    </Badge>
                  </Show>
                  <Badge
                    variant={props.state.engine.kind !== "none" ? "success" : "subtle"}
                    pill
                  >
                    <Cpu class="size-3" />
                    <span>
                      {props.state.engine.kind !== "none" ? "Engine Ready" : "No Engine"}
                    </span>
                  </Badge>
                  <Badge variant={props.state.disc.kind !== "none" ? "success" : "subtle"} pill>
                    <Disc3 class="size-3" />
                    <span>{props.state.disc.kind !== "none" ? "Disc Ready" : "No Disc"}</span>
                  </Badge>
                  <Show when={props.state.mods.length > 0}>
                    <Badge variant="accent" pill>
                      {props.state.mods.length} Mod{props.state.mods.length === 1 ? "" : "s"}
                    </Badge>
                  </Show>
                  <Show when={props.state.saves.length > 0}>
                    <Badge variant="accent" pill>
                      {props.state.saves.length} Save{props.state.saves.length === 1 ? "" : "s"}
                    </Badge>
                  </Show>
                </div>
                <div class="mt-2 font-mono text-[11px] text-ink tabular-nums">
                  {formatStreamTelemetry(props.telemetry)}
                </div>
              </div>
            </PanelSection>

            {/* 0. Rust Studio Server (bof3-studio-server) Auto-Detect + Quick Presets */}
            <PanelSection class="space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Server class="size-3.5 text-accent" />
                  <span>Studio Server (bof3-studio-server)</span>
                </div>
                <Show when={props.state.studioServer.kind === "connected"}>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setServerUrlDraft("");
                      props.onUpdateState((prev) => ({
                        ...prev,
                        studioServer: { kind: "none" },
                      }));
                    }}
                  >
                    Disconnect
                  </Button>
                </Show>
              </div>
              <p class="text-[11px] leading-relaxed text-mute">
                Auto-wires same-origin <code class="text-ink">/api/v1/*</code> disc & engine
                endpoints when hosted by Studio Server, or connect a local/LAN/Tailscale server.
              </p>

              <Show when={props.state.studioServer.kind !== "connected"}>
                <div class="flex flex-wrap items-center gap-1.5">
                  <For each={STUDIO_SERVER_PRESETS}>
                    {(preset) => (
                      <Button
                        variant="subtle"
                        size="xs"
                        disabled={probingServer()}
                        onClick={() => void connectStudioServer(preset.url)}
                        title={`Connect to ${preset.url}`}
                      >
                        <Server class="size-3 text-accent" />
                        <span>{preset.label}</span>
                        <span class="font-mono text-[10px] text-mute">{preset.hint}</span>
                      </Button>
                    )}
                  </For>
                </div>
              </Show>

              <div class="flex gap-1.5">
                <input
                  type="url"
                  value={serverUrlDraft()}
                  onInput={(e) => setServerUrlDraft(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void connectStudioServer();
                  }}
                  placeholder="Optional: http://192.168.x.x:8765 (blank = same-origin)"
                  aria-label="Rust Studio Server URL"
                  class="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={probingServer()}
                  onClick={() => void connectStudioServer()}
                >
                  {probingServer() ? "Probing..." : "Connect"}
                </Button>
              </div>

              <Show when={props.state.studioServer.kind === "connected"}>
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 px-2.5 py-1.5 text-[11px] text-emerald-300">
                  <span class="flex min-w-0 items-center gap-1.5 truncate">
                    <CheckCircle2 class="size-3.5 shrink-0" />
                    <span class="truncate">
                      {props.state.studioServer.kind === "connected"
                        ? `${props.state.studioServer.label}${props.state.studioServer.autoDetected ? " (auto)" : ""}${props.state.studioServer.discSerial ? ` · ${props.state.studioServer.discSerial}` : ""}`
                        : ""}
                    </span>
                  </span>
                  <Show
                    when={
                      props.state.studioServer.kind === "connected" &&
                      (props.state.studioServer.discBytes ?? 0) > 0
                    }
                  >
                    <span class="shrink-0 font-mono text-[10px] tabular-nums">
                      {formatBytesCompact(
                        props.state.studioServer.kind === "connected"
                          ? (props.state.studioServer.discBytes ?? 0)
                          : 0,
                      )}
                    </span>
                  </Show>
                </div>
              </Show>
            </PanelSection>

            {/* 1. Engine Runtime Input */}
            <PanelSection class="space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Cpu class="size-3.5 text-accent" />
                  <span>1. Engine Runtime (WASM Web Shell)</span>
                </div>
                <Show when={props.state.engine.kind !== "none"}>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setEngineUrlDraft("");
                      props.onUpdateState((prev) => ({ ...prev, engine: { kind: "none" } }));
                    }}
                  >
                    Clear
                  </Button>
                </Show>
              </div>
              <p class="text-[11px] text-mute">
                Point to a bof3-enhanced or OpenBOF3 web shell release, PR build URL, or local dev
                server (e.g. http://127.0.0.1:8080/).
              </p>
              <div class="flex gap-1.5">
                <input
                  type="url"
                  value={engineUrlDraft()}
                  onInput={(e) => setEngineUrlDraft(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyEngineUrl();
                  }}
                  placeholder="https://... or http://127.0.0.1:8080/"
                  aria-label="Engine runtime web shell URL"
                  class="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
                />
                <Button variant="secondary" size="sm" onClick={applyEngineUrl}>
                  <Link2 class="size-3.5" />
                  <span>Attach</span>
                </Button>
              </div>

              <div class="flex items-center justify-between gap-2">
                <input
                  ref={engineFileRef}
                  type="file"
                  multiple
                  accept=".html,.htm,.js,.mjs,.wasm"
                  class="hidden"
                  onChange={(e) => handleEngineFiles(e.currentTarget.files)}
                />
                <Button variant="subtle" size="xs" onClick={() => engineFileRef?.click()}>
                  <Upload class="size-3" />
                  <span>Attach local runtime files (.html / .wasm)</span>
                </Button>
              </div>

              <Show when={props.state.engine.kind !== "none"}>
                <div class="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/8 px-2.5 py-1.5 text-[11px] text-emerald-300">
                  <CheckCircle2 class="size-3.5 shrink-0" />
                  <span class="truncate">
                    Active:{" "}
                    {props.state.engine.kind === "url" || props.state.engine.kind === "local"
                      ? props.state.engine.label
                      : ""}
                  </span>
                </div>
              </Show>
            </PanelSection>

            {/* 2. Disc Input (Zero-Copy Partial Streaming) */}
            <PanelSection class="space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Disc3 class="size-3.5 text-accent" />
                  <span>2. Disc Input (Zero-Copy Streaming)</span>
                </div>
                <Show when={props.state.disc.kind !== "none"}>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setDiscUrlDraft("");
                      props.onUpdateState((prev) => ({ ...prev, disc: { kind: "none" } }));
                    }}
                  >
                    Clear
                  </Button>
                </Show>
              </div>

              <div class="flex flex-wrap gap-1.5">
                <input
                  ref={discFileRef}
                  type="file"
                  multiple
                  accept=".cue,.bin,.iso,.img,.bfs"
                  class="hidden"
                  onChange={(e) => handleDiscFiles(e.currentTarget.files)}
                />
                <Button variant="secondary" size="sm" onClick={() => discFileRef?.click()}>
                  <Disc3 class="size-3.5 text-accent" />
                  <span>Select .cue + .bin / .iso</span>
                </Button>

                <input
                  ref={sourcesTomlRef}
                  type="file"
                  accept=".toml"
                  class="hidden"
                  onChange={(e) => void handleSourcesTomlFile(e.currentTarget.files)}
                />
                <Button variant="subtle" size="sm" onClick={() => sourcesTomlRef?.click()}>
                  <Upload class="size-3.5" />
                  <span>Load sources.toml</span>
                </Button>
              </div>

              <div class="flex gap-1.5">
                <input
                  type="url"
                  value={discUrlDraft()}
                  onInput={(e) => setDiscUrlDraft(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyDiscUrl();
                  }}
                  placeholder="HTTP Range disc URL or sources.toml URL"
                  aria-label="HTTP Range disc URL"
                  class="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
                />
                <Button variant="secondary" size="sm" onClick={applyDiscUrl}>
                  Attach
                </Button>
              </div>

              <Show when={props.state.disc.kind !== "none"}>
                <div class="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 px-2.5 py-1.5 text-[11px] text-emerald-300">
                  <span class="flex min-w-0 items-center gap-1.5 truncate">
                    <CheckCircle2 class="size-3.5 shrink-0" />
                    <span class="truncate">
                      {props.state.disc.kind === "local"
                        ? `${props.state.disc.primaryName} (${props.state.disc.files.length} file${props.state.disc.files.length === 1 ? "" : "s"})`
                        : props.state.disc.kind === "url"
                          ? props.state.disc.label
                          : ""}
                    </span>
                  </span>
                  <Show
                    when={
                      (props.state.disc.kind === "local" || props.state.disc.kind === "url") &&
                      props.state.disc.totalBytes > 0
                    }
                  >
                    <span class="shrink-0 font-mono text-[10px] tabular-nums">
                      {formatBytesCompact(
                        props.state.disc.kind === "local" || props.state.disc.kind === "url"
                          ? props.state.disc.totalBytes
                          : 0,
                      )}
                    </span>
                  </Show>
                </div>
              </Show>
            </PanelSection>

            {/* 3. Assets, Mods & Saves Input */}
            <PanelSection class="space-y-2.5">
              <div class="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <FolderArchive class="size-3.5 text-accent" />
                <span>3. Assets, Mods & Saves (Local Only)</span>
              </div>

              <div class="flex flex-wrap gap-1.5">
                <input
                  ref={modsFileRef}
                  type="file"
                  multiple
                  accept=".pk4,.zip"
                  class="hidden"
                  onChange={(e) => handleModFiles(e.currentTarget.files)}
                />
                <Button variant="secondary" size="sm" onClick={() => modsFileRef?.click()}>
                  <FolderArchive class="size-3.5 text-accent" />
                  <span>Add Mods (.pk4, .zip)</span>
                </Button>

                <input
                  ref={savesFileRef}
                  type="file"
                  multiple
                  accept=".mcr,.mcd,.srm,.bof3save,.sav"
                  class="hidden"
                  onChange={(e) => handleSaveFiles(e.currentTarget.files)}
                />
                <Button variant="secondary" size="sm" onClick={() => savesFileRef?.click()}>
                  <Save class="size-3.5 text-emerald-400" />
                  <span>Add Saves (.mcr, .mcd, .srm)</span>
                </Button>
              </div>

              <Show when={props.state.mods.length > 0}>
                <div class="space-y-1">
                  <SectionLabel>Attached Mods & Packs ({props.state.mods.length})</SectionLabel>
                  <For each={props.state.mods}>
                    {(mod) => (
                      <div class="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">
                        <span class="min-w-0 flex-1 truncate">{mod.name}</span>
                        <span class="shrink-0 font-mono text-[10px] text-mute tabular-nums">
                          {formatBytesCompact(mod.size)}
                        </span>
                        <button
                          type="button"
                          class="cursor-pointer rounded p-0.5 text-mute transition-colors hover:text-rose-300"
                          aria-label={`Remove ${mod.name}`}
                          onClick={() =>
                            props.onUpdateState((prev) => ({
                              ...prev,
                              mods: prev.mods.filter((m) => m.id !== mod.id),
                            }))
                          }
                        >
                          <Trash2 class="size-3.5" />
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              <Show when={props.state.saves.length > 0}>
                <div class="space-y-1">
                  <SectionLabel>Attached Saves ({props.state.saves.length})</SectionLabel>
                  <For each={props.state.saves}>
                    {(save) => (
                      <div class="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">
                        <span class="min-w-0 flex-1 truncate">{save.name}</span>
                        <button
                          type="button"
                          class="cursor-pointer rounded p-0.5 text-mute transition-colors hover:text-rose-300"
                          aria-label={`Remove ${save.name}`}
                          onClick={() =>
                            props.onUpdateState((prev) => ({
                              ...prev,
                              saves: prev.saves.filter((s) => s.id !== save.id),
                            }))
                          }
                        >
                          <Trash2 class="size-3.5" />
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </PanelSection>
          </div>

          {/* Drawer Footer */}
          <div class="flex shrink-0 items-center justify-between gap-2 border-t border-line-subtle bg-bg/75 px-4 py-2.5">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setServerUrlDraft("");
                setEngineUrlDraft("");
                setDiscUrlDraft("");
                setFolderSummary(null);
                props.onResetAll();
                showToast("All Studio inputs cleared");
              }}
            >
              <Trash2 class="size-3.5" />
              <span>Clear All</span>
            </Button>
            <Dialog.CloseButton
              class={buttonStyles({
                variant: "secondary",
                size: "sm",
                class: "border-accent/55 text-accent",
              })}
            >
              Done
            </Dialog.CloseButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
