<script lang="ts">
  import { presets } from "$lib/studio/shortcuts.ts";
  import { Button } from "$lib/components/ui/button/index.js";
  import { StudioApiClient, type StudioCapabilities } from "$lib/studio/discovery.ts";
  import type { StudioInputsState } from "$lib/studio/types.ts";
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

  const tools = {
    engine: "Field & scripts",
    catalog: "Asset catalog",
    sprites: presets.sprites.label,
    data: presets.data.label,
    audio: presets.audio.label,
    mods: "Rendering & mods",
    scaling: "Encounter scaling",
    pipeline: presets.pipeline.label,
    "local-disc": "Local disc",
    overview: "Overview & layers",
  };
  type StudioAuthoringTab = keyof typeof tools;

  interface Props {
    inputs: StudioInputsState;
    tracks: import("$lib/model.ts").PreviewTrack[];
    draft: import("$lib/studio/workspaces/editorClient.ts").StudioDraft;
    editorPanel: import("$lib/studio/types.ts").EditorPanel;
    suggestedArea?: number;
    activeTab: string | null;
    onSelectTab: (tab: StudioAuthoringTab) => void;
    onOpenInputs: () => void;
  }

  let { inputs, tracks, draft = $bindable(), editorPanel = $bindable(), suggestedArea, activeTab, onSelectTab, onOpenInputs }: Props = $props();

  const offline: StudioCapabilities = {
    available: false,
    schema: 1,
    studio: false,
    workspaces: [],
    discAttached: false,
    staticUi: false,
  };
  let capabilities = $state(offline);

  let pipelineIndex = $state<PipelineIndex | null>(null);

  const availableTools = $derived((Object.keys(tools) as StudioAuthoringTab[])
    .filter(tab => tab !== "pipeline" || pipelineIndex !== null || activeTab === "pipeline"));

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
    capabilities = offline;
    if (inputs.studioServer.kind !== "connected") return;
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

  const currentTab = $derived(
    availableTools.find(tab => tab === activeTab) ?? (capabilities.available ? "overview" : "local-disc"),
  );
</script>

{#snippet workspaces()}
  <select aria-label="Studio workspace" value={currentTab} class="min-h-8 rounded border bg-background px-2 font-medium max-sm:min-h-11 max-sm:w-[8.75rem]"
    onchange={event => onSelectTab(event.currentTarget.value as StudioAuthoringTab)}>
    {#each availableTools as tab}
      <option value={tab}>{tools[tab]}</option>
    {/each}
  </select>
  {#if !capabilities.available}
    <Button variant="outline" size="sm" onclick={onOpenInputs}>Connect server</Button>
  {/if}
{/snippet}

<div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
  {#if currentTab !== "engine"}
    <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs">
      {@render workspaces()}
    </div>
  {/if}
  <div class="studio-scroll min-h-0 flex-1 overflow-y-auto p-3">
    {#if currentTab === "overview"}
      <StudioOverviewTab {client} connected={capabilities.available} {onOpenInputs} />
    {:else if currentTab === "sprites" || currentTab === "audio" || currentTab === "data"}
      {#key currentTab}
        <StudioCatalogTab {client} connected={capabilities.available} filter={presets[currentTab].filter} />
      {/key}
    {:else if currentTab === "catalog"}
      <StudioCatalogTab {client} connected={capabilities.available} />
    {:else if currentTab === "engine"}
      <StudioEngineWsTab {workspaces} {tracks} bind:draft bind:panel={editorPanel} {suggestedArea} {client} {serverBaseUrl} {capabilities} />
    {:else if currentTab === "scaling"}
      <StudioScalingTab {client} connected={capabilities.available} />
    {:else if currentTab === "mods"}
      <StudioRenderModsTab {client} {serverBaseUrl} {inputs} connected={capabilities.available} />
    {:else if currentTab === "pipeline" && pipelineIndex !== null}
      <StudioPipelineReviewTab {serverBaseUrl} initialIndex={pipelineIndex} />
    {:else if currentTab === "pipeline"}
      <p>Pipeline review requires a Studio server with a pipeline index.</p>
    {:else}
      <StudioLocalDiscTab />
    {/if}
  </div>
</div>
