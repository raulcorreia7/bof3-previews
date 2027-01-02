<script lang="ts">
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { EditorWorkspaceClient } from "$lib/studio/workspaces/editorClient.ts";
  import type { ModCatalogPack } from "$lib/studio/workspaces/schema.ts";
  import { formatBytesCompact } from "$lib/studio/streamHost.ts";
  import type { StudioApiClient } from "$lib/studio/discovery.ts";
  import type { StudioInputsState } from "$lib/studio/types.ts";

  interface Props {
    client: StudioApiClient;
    serverBaseUrl: string;
    inputs: StudioInputsState;
    connected: boolean;
  }

  let { client, serverBaseUrl, inputs, connected }: Props = $props();

  const editor = $derived(new EditorWorkspaceClient({ baseUrl: serverBaseUrl }));

  let renderToml = $state("");
  let substitutions = $state<Array<{ id?: string; kind?: string; path?: string; replaces?: string }>>([]);
  let catalogPacks = $state<ModCatalogPack[]>([]);
  let modStatusMsg = $state("");
  let loading = $state(false);

  const serverMods = $derived(
    inputs.studioServer.kind === "connected" ? (inputs.studioServer.serverMods ?? []) : [],
  );

  async function refresh() {
    if (!connected) return;
    const owner = editor;
    loading = true;
    try {
      const [ro, subs, cat] = await Promise.all([
        client.getRenderOverrides(),
        client.getSubstitutions(),
        editor.getModCatalog(),
      ]);
      if (owner !== editor) return;
      renderToml = typeof ro?.toml === "string" ? ro.toml : "";
      substitutions = Array.isArray(subs?.entries)
        ? (subs.entries as Array<{ id?: string; kind?: string; path?: string; replaces?: string }>)
        : [];
      catalogPacks = cat?.packs ?? [];
    } finally {
      if (owner === editor) loading = false;
    }
  }

  async function togglePack(pack: ModCatalogPack) {
    if (!connected || loading) return;
    const owner = editor;
    loading = true;
    const enabled = !pack.enabled;
    const res = await owner.installMod({ id: pack.id, enabled });
    if (owner !== editor) return;
    modStatusMsg = res?.ok
      ? `${pack.id}: ${enabled ? "enabled" : "disabled"}`
      : "Could not update pack (read-only or auth required)";
    await refresh();
  }

  $effect(() => {
    catalogPacks = [];
    substitutions = [];
    renderToml = "";
    modStatusMsg = "";
    loading = false;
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
          Schema 1 replacement registry for ZIP packs.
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
          Schema-1 Mod Store ({catalogPacks.length || serverMods.length + inputs.mods.length})
        </Card.Title>
        <Card.Description class="text-[11px]">
          Manage ZIP packs and their load order in Studio.
        </Card.Description>
      </Card.Header>
      <Card.Content class="space-y-1.5 p-3 pt-0">
        {#if catalogPacks.length > 0}
          {#each catalogPacks as pack (pack.id)}
            <div class="flex items-center justify-between gap-2 rounded border bg-background/60 px-2 py-1.5">
              <div class="min-w-0">
                <div class="truncate font-mono text-[11px] font-medium">{pack.name || pack.id}</div>
                {#if pack.description}
                  <div class="truncate text-[10px] text-muted-foreground">{pack.description}</div>
                {/if}
              </div>
              <div class="flex items-center gap-1.5">
                <Badge variant="outline" class="font-mono text-[10px]">{pack.category || "mod"}</Badge>
                <Button
                  variant={pack.enabled ? "default" : "outline"}
                  size="xs"
                  disabled={!connected || loading}
                  onclick={() => void togglePack(pack)}
                >
                  {pack.enabled ? "Enabled" : "Enable"}
                </Button>
              </div>
            </div>
          {/each}
          {#if modStatusMsg}
            <p class="font-mono text-[10px] text-muted-foreground">{modStatusMsg}</p>
          {/if}
        {:else if serverMods.length === 0 && inputs.mods.length === 0}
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
