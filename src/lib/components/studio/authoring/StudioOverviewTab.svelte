<script lang="ts">
  import { editKeys } from "$lib/studio/shortcuts.ts";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import Redo2Icon from "@lucide/svelte/icons/redo-2";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import Undo2Icon from "@lucide/svelte/icons/undo-2";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { formatBytesCompact } from "$lib/studio/streamHost.ts";
  import type {
    StudioApiClient,
    StudioLayerSummary,
    StudioWorkspaceStats,
  } from "$lib/studio/discovery.ts";

  interface Props {
    client: StudioApiClient;
    connected: boolean;
    onOpenInputs: () => void;
  }

  let { client, connected, onOpenInputs }: Props = $props();

  let loading = $state(false);
  let stats = $state<StudioWorkspaceStats | null>(null);
  let mode = $state<string>("standalone");
  let layers = $state<StudioLayerSummary[]>([]);
  let undoLabels = $state<string[]>([]);
  let redoLabels = $state<string[]>([]);
  let newLayerName = $state("");

  async function refresh() {
    if (!connected) return;
    loading = true;
    try {
      const [st, wm, ly, hist] = await Promise.all([
        client.getStats(),
        client.getWorkspaceMode(),
        client.getLayers(),
        client.getHistory(),
      ]);
      stats = st;
      if (wm && typeof wm.mode === "string") mode = wm.mode;
      layers = ly?.stack?.layers ?? ly?.layers ?? [];
      undoLabels = hist?.undo ?? [];
      redoLabels = hist?.redo ?? [];
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void connected;
    void client;
    if (connected) void refresh();
  });

  async function addLayer() {
    const trimmed = newLayerName.trim();
    if (!trimmed) return;
    const id = trimmed.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    await client.mutateLayers({ action: "add", id, name: trimmed });
    newLayerName = "";
    await refresh();
  }

  async function toggleLayer(layer: StudioLayerSummary) {
    await client.mutateLayers({ action: "toggle", id: layer.id, enabled: !layer.enabled });
    await refresh();
  }

  async function handleUndo() {
    await client.undo();
    await refresh();
  }

  async function handleRedo() {
    await client.redo();
    await refresh();
  }
</script>

{#if !connected}
  <Card.Root class="mx-auto max-w-xl">
    <Card.Header>
      <Card.Title class="text-sm">Connect a Rust Studio Server for Workspace Authoring</Card.Title>
      <Card.Description class="text-xs">
        Static preview hosts run in offline mode. Launch the local Rust Studio server to edit
        non-destructive layers, assets, scaling curves, and live engine state, or switch to the
        Local Disc tab for zero-upload client-side inspection.
      </Card.Description>
    </Card.Header>
    <Card.Content>
      <Button size="sm" onclick={onOpenInputs}>Open Studio Inputs</Button>
    </Card.Content>
  </Card.Root>
{:else}
  <div class="mx-auto max-w-5xl space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-semibold">Workspace Overview</h2>
        <Badge variant="secondary" class="font-mono text-[10px]">{mode}</Badge>
      </div>
      <div class="flex items-center gap-1.5">
        <Button variant="outline" size="xs" aria-keyshortcuts={editKeys("undo")} disabled={undoLabels.length === 0} onclick={handleUndo}>
          <Undo2Icon class="size-3.5" />
          <span>Undo ({undoLabels.length})</span>
        </Button>
        <Button variant="outline" size="xs" aria-keyshortcuts={editKeys("redo")} disabled={redoLabels.length === 0} onclick={handleRedo}>
          <Redo2Icon class="size-3.5" />
          <span>Redo ({redoLabels.length})</span>
        </Button>
        <Button variant="ghost" size="xs" disabled={loading} onclick={refresh}>
          <RefreshCwIcon class={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-3">
      <Card.Root>
        <Card.Header class="p-3 pb-1">
          <Card.Description class="text-[11px]">Logical Assets</Card.Description>
          <Card.Title class="font-mono text-lg">{stats?.logical_assets ?? 0}</Card.Title>
        </Card.Header>
      </Card.Root>
      <Card.Root>
        <Card.Header class="p-3 pb-1">
          <Card.Description class="text-[11px]">Unique Deduplicated Blobs</Card.Description>
          <Card.Title class="font-mono text-lg">{stats?.unique_blobs ?? 0}</Card.Title>
        </Card.Header>
      </Card.Root>
      <Card.Root>
        <Card.Header class="p-3 pb-1">
          <Card.Description class="text-[11px]">Saved by SHA-256 Dedup</Card.Description>
          <Card.Title class="font-mono text-lg">
            {formatBytesCompact(Number(stats?.saved_bytes ?? 0))}
          </Card.Title>
        </Card.Header>
      </Card.Root>
    </div>

    <Card.Root>
      <Card.Header class="p-3 pb-2">
        <Card.Title class="text-xs font-semibold">Non-Destructive Layer Stack</Card.Title>
        <Card.Description class="text-[11px]">
          Toggle or create overlay layers without modifying retail disc files.
        </Card.Description>
      </Card.Header>
      <Card.Content class="space-y-2 p-3 pt-0 text-xs">
        <div class="flex gap-1.5">
          <Input
            bind:value={newLayerName}
            placeholder="New layer name (e.g. hd-portraits)"
            class="h-8 text-xs"
          />
          <Button variant="secondary" size="sm" class="gap-1" onclick={addLayer}>
            <PlusIcon class="size-3.5" />
            <span>Add Layer</span>
          </Button>
        </div>

        {#if layers.length === 0}
          <p class="py-2 text-muted-foreground">No custom layers defined yet.</p>
        {:else}
          <div class="divide-y rounded-md border">
            {#each layers as layer (layer.id)}
              <div class="flex items-center justify-between px-2.5 py-1.5">
                <div class="flex items-center gap-2">
                  <span class="font-mono text-[11px] font-medium">{layer.name ?? layer.id}</span>
                  <Badge variant="outline" class="font-mono text-[10px]">{layer.id}</Badge>
                </div>
                <Button
                  variant={layer.enabled ? "default" : "outline"}
                  size="xs"
                  onclick={() => void toggleLayer(layer)}
                >
                  {layer.enabled ? "Enabled" : "Disabled"}
                </Button>
              </div>
            {/each}
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  </div>
{/if}
