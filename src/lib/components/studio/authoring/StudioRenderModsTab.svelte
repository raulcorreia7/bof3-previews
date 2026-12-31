<script lang="ts">
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import {
    formatBytesCompact,
    type StudioApiClient,
    type StudioInputsState,
  } from "$lib/studioInputs.ts";

  interface Props {
    client: StudioApiClient;
    inputs: StudioInputsState;
    connected: boolean;
  }

  let { client, inputs, connected }: Props = $props();

  let renderToml = $state("");
  let substitutions = $state<Array<{ id?: string; kind?: string; path?: string; replaces?: string }>>([]);
  let loading = $state(false);

  const serverMods = $derived(
    inputs.studioServer.kind === "connected" ? (inputs.studioServer.serverMods ?? []) : [],
  );

  async function refresh() {
    if (!connected) return;
    loading = true;
    try {
      const [ro, subs] = await Promise.all([
        client.getRenderOverrides(),
        client.getSubstitutions(),
      ]);
      renderToml = typeof ro?.toml === "string" ? ro.toml : "";
      substitutions = Array.isArray(subs?.entries)
        ? (subs.entries as Array<{ id?: string; kind?: string; path?: string; replaces?: string }>)
        : [];
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void connected;
    void client;
    if (connected) void refresh();
  });
</script>

<div class="mx-auto grid max-w-5xl gap-3 text-xs lg:grid-cols-2">
  <Card.Root>
    <Card.Header class="flex flex-row items-center justify-between p-3 pb-2">
      <div>
        <Card.Title class="text-xs font-semibold">Render Overrides (render.toml)</Card.Title>
        <Card.Description class="text-[11px]">
          Atmosphere, lighting, and material overrides from the active layer stack.
        </Card.Description>
      </div>
      <Button variant="ghost" size="xs" disabled={!connected || loading} onclick={() => void refresh()}>
        <RefreshCwIcon class={`size-3.5 ${loading ? "animate-spin" : ""}`} />
      </Button>
    </Card.Header>
    <Card.Content class="p-3 pt-0">
      {#if renderToml}
        <pre class="max-h-[340px] overflow-auto rounded bg-muted/60 p-2 font-mono text-[10px]">{renderToml}</pre>
      {:else}
        <p class="text-muted-foreground">
          {connected ? "Default render profile active." : "Connect a Rust Studio Server to inspect render.toml."}
        </p>
      {/if}
    </Card.Content>
  </Card.Root>

  <div class="space-y-3">
    <Card.Root>
      <Card.Header class="p-3 pb-2">
        <Card.Title class="text-xs font-semibold">
          Modern Substitutions ({substitutions.length})
        </Card.Title>
        <Card.Description class="text-[11px]">
          Schema-1 / .pk4 v2 replacement registry.
        </Card.Description>
      </Card.Header>
      <Card.Content class="p-3 pt-0">
        {#if substitutions.length === 0}
          <p class="text-muted-foreground">No active substitutions registered.</p>
        {:else}
          <div class="divide-y rounded border">
            {#each substitutions as entry (entry.id ?? entry.path)}
              <div class="flex items-center justify-between px-2 py-1.5 font-mono text-[11px]">
                <span class="truncate">{entry.id ?? entry.path}</span>
                <Badge variant="outline" class="text-[10px]">{entry.kind ?? "asset"}</Badge>
              </div>
            {/each}
          </div>
        {/if}
      </Card.Content>
    </Card.Root>

    <Card.Root>
      <Card.Header class="p-3 pb-2">
        <Card.Title class="text-xs font-semibold">
          Mod Store & Attached Packs ({serverMods.length + inputs.mods.length})
        </Card.Title>
        <Card.Description class="text-[11px]">
          Compatible with schema-1 catalog.toml / .pk4 / .zip mod packs.
        </Card.Description>
      </Card.Header>
      <Card.Content class="space-y-1.5 p-3 pt-0">
        {#if serverMods.length === 0 && inputs.mods.length === 0}
          <p class="text-muted-foreground">No server or local mod packs attached.</p>
        {:else}
          {#each serverMods as mod (mod.id)}
            <div class="flex items-center justify-between rounded border bg-background/60 px-2 py-1 font-mono text-[11px]">
              <span class="truncate">{mod.name}</span>
              <Badge variant="secondary" class="text-[10px]">server</Badge>
            </div>
          {/each}
          {#each inputs.mods as mod (mod.id)}
            <div class="flex items-center justify-between rounded border bg-background/60 px-2 py-1 font-mono text-[11px]">
              <span class="truncate">{mod.name}</span>
              <span class="text-muted-foreground">{formatBytesCompact(mod.size)}</span>
            </div>
          {/each}
        {/if}
      </Card.Content>
    </Card.Root>
  </div>
</div>
