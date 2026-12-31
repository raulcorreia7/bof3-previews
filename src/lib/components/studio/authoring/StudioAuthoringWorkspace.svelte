<script lang="ts">
  import CpuIcon from "@lucide/svelte/icons/cpu";
  import DatabaseIcon from "@lucide/svelte/icons/database";
  import DiscIcon from "@lucide/svelte/icons/disc";
  import FileSearchIcon from "@lucide/svelte/icons/file-search";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import LayersIcon from "@lucide/svelte/icons/layers";
  import PackageIcon from "@lucide/svelte/icons/package";
  import TrendingUpIcon from "@lucide/svelte/icons/trending-up";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import {
    StudioApiClient,
    type StudioCapabilities,
    type StudioInputsState,
  } from "$lib/studioInputs.ts";
  import {
    hasPipelineCapability,
    PipelineReviewClient,
    type PipelineIndex,
  } from "$lib/studio/workspaces/pipelineClient.ts";
  import StudioCatalogTab from "./StudioCatalogTab.svelte";
  import StudioEngineWsTab from "./StudioEngineWsTab.svelte";
  import StudioLocalDiscTab from "./StudioLocalDiscTab.svelte";
  import StudioOverviewTab from "./StudioOverviewTab.svelte";
  import StudioPipelineReviewTab from "./StudioPipelineReviewTab.svelte";
  import StudioRenderModsTab from "./StudioRenderModsTab.svelte";
  import StudioScalingTab from "./StudioScalingTab.svelte";

  export type StudioAuthoringTab =
    | "overview"
    | "catalog"
    | "engine"
    | "scaling"
    | "mods"
    | "pipeline"
    | "local-disc";

  interface Props {
    inputs: StudioInputsState;
    activeTab: string | null;
    onSelectTab: (tab: StudioAuthoringTab) => void;
    onOpenInputs: () => void;
  }

  let { inputs, activeTab, onSelectTab, onOpenInputs }: Props = $props();

  let capabilities = $state<StudioCapabilities>({
    available: false,
    schema: 1,
    studio: false,
    workspaces: [],
    discAttached: false,
    staticUi: false,
  });

  let pipelineIndex = $state<PipelineIndex | null>(null);

  const VALID_TABS: readonly StudioAuthoringTab[] = [
    "overview",
    "catalog",
    "engine",
    "scaling",
    "mods",
    "pipeline",
    "local-disc",
  ];

  const serverBaseUrl = $derived(
    inputs.studioServer.kind === "connected" ? inputs.studioServer.url : "",
  );
  const client = $derived(new StudioApiClient({ baseUrl: serverBaseUrl }));
  const pipelineClient = $derived(new PipelineReviewClient({ baseUrl: serverBaseUrl }));

  $effect(() => {
    const api = client;
    const pipelineApi = pipelineClient;
    let cancelled = false;
    pipelineIndex = null;
    void api.probeCapabilities().then((caps) => {
      if (cancelled) return;
      capabilities = caps;
      if (hasPipelineCapability(caps.workspaces)) {
        void pipelineApi.probeIndex().then((idx) => {
          if (!cancelled) pipelineIndex = idx;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  });

  const currentTab = $derived.by<StudioAuthoringTab>(() => {
    if (activeTab === "pipeline" && pipelineIndex !== null) {
      return "pipeline";
    }
    if (
      activeTab &&
      activeTab !== "pipeline" &&
      (VALID_TABS as readonly string[]).includes(activeTab)
    ) {
      return activeTab as StudioAuthoringTab;
    }
    return capabilities.available ? "overview" : "local-disc";
  });
</script>

<div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
  <div class="flex flex-wrap items-center justify-between gap-2 border-b bg-card/85 px-3 py-2 text-xs">
    <div class="flex flex-wrap items-center gap-1.5">
      <Button
        variant={currentTab === "overview" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("overview")}
      >
        <LayersIcon class="size-3.5" />
        <span>Overview & Layers</span>
      </Button>
      <Button
        variant={currentTab === "catalog" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("catalog")}
      >
        <DatabaseIcon class="size-3.5" />
        <span>Catalog</span>
      </Button>
      <Button
        variant={currentTab === "engine" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("engine")}
      >
        <CpuIcon class="size-3.5" />
        <span>Live Engine WS</span>
      </Button>
      <Button
        variant={currentTab === "scaling" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("scaling")}
      >
        <TrendingUpIcon class="size-3.5" />
        <span>Scaling Sim</span>
      </Button>
      <Button
        variant={currentTab === "mods" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("mods")}
      >
        <PackageIcon class="size-3.5" />
        <span>Render & Mods</span>
      </Button>
      {#if pipelineIndex !== null}
        <Button
          variant={currentTab === "pipeline" ? "secondary" : "ghost"}
          size="xs"
          class="gap-1"
          onclick={() => onSelectTab("pipeline")}
        >
          <FileSearchIcon class="size-3.5" />
          <span>Pipeline Review</span>
        </Button>
      {/if}
      <Button
        variant={currentTab === "local-disc" ? "secondary" : "ghost"}
        size="xs"
        class="gap-1"
        onclick={() => onSelectTab("local-disc")}
      >
        <DiscIcon class="size-3.5" />
        <span>Local Disc</span>
      </Button>
    </div>

    <div class="flex items-center gap-2">
      {#if capabilities.available}
        <Badge variant="default" class="font-mono text-[10px]">
          Rust Studio API ({capabilities.engineBackend ?? "ready"})
        </Badge>
      {:else}
        <Badge variant="outline" class="font-mono text-[10px]">
          Static / Offline Mode
        </Badge>
        <Button variant="outline" size="xs" class="gap-1" onclick={onOpenInputs}>
          <HardDriveIcon class="size-3" />
          <span>Connect Server</span>
        </Button>
      {/if}
    </div>
  </div>

  <div class="studio-scroll min-h-0 flex-1 overflow-y-auto p-3">
    {#if currentTab === "overview"}
      <StudioOverviewTab {client} connected={capabilities.available} {onOpenInputs} />
    {:else if currentTab === "catalog"}
      <StudioCatalogTab {client} connected={capabilities.available} />
    {:else if currentTab === "engine"}
      <StudioEngineWsTab {client} {serverBaseUrl} connected={capabilities.available} />
    {:else if currentTab === "scaling"}
      <StudioScalingTab {client} connected={capabilities.available} />
    {:else if currentTab === "mods"}
      <StudioRenderModsTab {client} {serverBaseUrl} {inputs} connected={capabilities.available} />
    {:else if currentTab === "pipeline" && pipelineIndex !== null}
      <StudioPipelineReviewTab {serverBaseUrl} initialIndex={pipelineIndex} />
    {:else}
      <StudioLocalDiscTab />
    {/if}
  </div>
</div>
