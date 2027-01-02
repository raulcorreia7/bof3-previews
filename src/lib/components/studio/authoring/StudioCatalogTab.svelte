<script lang="ts">
  import { untrack } from "svelte";
  import SearchIcon from "@lucide/svelte/icons/search";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { formatBytesCompact } from "$lib/studio/streamHost.ts";
  import type { StudioApiClient, StudioAssetSummary } from "$lib/studio/discovery.ts";

  interface Props {
    client: StudioApiClient;
    connected: boolean;
    filter?: string;
  }

  let { client, connected, filter = "" }: Props = $props();

  let query = $state(untrack(() => filter));
  let assets = $state<StudioAssetSummary[]>([]);
  let hexPreview = $state<{ path: string; magic?: string; hex_dump?: string } | null>(null);

  let searchId = 0;
  let inspectionId = 0;

  async function loadAssets() {
    const id = ++searchId;
    ++inspectionId;
    assets = [];
    hexPreview = null;
    if (!connected) return;
    const res = await client.listAssets(query.trim() || undefined);
    if (id === searchId) assets = res?.assets ?? [];
  }

  async function inspectHex(path: string) {
    const id = ++inspectionId;
    hexPreview = null;
    const res = await client.getAssetHex(path, 256);
    if (id === inspectionId && res) {
      hexPreview = {
        path,
        magic: typeof res.magic === "string" ? res.magic : undefined,
        hex_dump: typeof res.hex_dump === "string" ? res.hex_dump : undefined,
      };
    }
  }

  $effect(() => {
    void loadAssets();
  });
</script>

<div class="mx-auto max-w-5xl space-y-3 text-xs">
  <div class="flex gap-1.5">
    <Input
      bind:value={query}
      placeholder="Filter workspace assets by path..."
      class="h-8 text-xs"
      onkeydown={(e: KeyboardEvent) => {
        if (e.key === "Enter") void loadAssets();
      }}
    />
    <Button variant="secondary" size="sm" class="gap-1" disabled={!connected} onclick={loadAssets}>
      <SearchIcon class="size-3.5" />
      <span>Search</span>
    </Button>
  </div>

  {#if !connected}
    <p class="text-muted-foreground">Connect a Rust Studio Server to browse workspace assets.</p>
  {:else if assets.length === 0}
    <p class="text-muted-foreground">No matching assets in workspace.</p>
  {:else}
    <div class="grid gap-3 lg:grid-cols-2">
      <div class="max-h-[480px] divide-y overflow-y-auto rounded-md border bg-card/50">
        {#each assets as asset (asset.path ?? asset.id)}
          <button
            type="button"
            class="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-accent"
            onclick={() => void inspectHex(String(asset.path ?? asset.id))}
          >
            <div class="min-w-0">
              <div class="truncate font-mono text-[11px]">{String(asset.path ?? asset.id)}</div>
              <div class="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span>{asset.kind ?? "asset"}</span>
                {#if asset.source_layer}
                  <span>layer: {asset.source_layer}</span>
                {/if}
              </div>
            </div>
            <Badge variant="outline" class="shrink-0 font-mono text-[10px]">
              {formatBytesCompact(Number(asset.bytes ?? asset.size ?? 0))}
            </Badge>
          </button>
        {/each}
      </div>

      <Card.Root>
        <Card.Header class="p-3 pb-2">
          <Card.Title class="text-xs font-semibold">
            {hexPreview ? hexPreview.path : "Hex Inspector"}
          </Card.Title>
          {#if hexPreview?.magic}
            <Card.Description class="font-mono text-[11px]">{hexPreview.magic}</Card.Description>
          {/if}
        </Card.Header>
        <Card.Content class="p-3 pt-0">
          {#if hexPreview?.hex_dump}
            <pre class="max-h-[420px] overflow-auto rounded bg-muted/60 p-2 font-mono text-[10px] leading-relaxed">{hexPreview.hex_dump}</pre>
          {:else}
            <p class="text-muted-foreground">Select an asset to inspect its first 256 bytes.</p>
          {/if}
        </Card.Content>
      </Card.Root>
    </div>
  {/if}
</div>
