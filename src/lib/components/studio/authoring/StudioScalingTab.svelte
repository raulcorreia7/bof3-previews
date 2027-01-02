<script lang="ts">
  import PlayIcon from "@lucide/svelte/icons/play";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import type { StudioApiClient } from "$lib/studio/discovery.ts";

  interface Props {
    client: StudioApiClient;
    connected: boolean;
  }

  let { client, connected }: Props = $props();

  let formula = $state("overdrive");
  let tier = $state(4);
  let overdriveBoost = $state(true);
  let running = $state(false);
  let report = $state<Record<string, unknown> | null>(null);

  async function runSimulation() {
    if (!connected) return;
    running = true;
    try {
      report = await client.simulateScaling({
        formula,
        dragon_trials_tier: Number(tier) || 1,
        overdrive_boost: overdriveBoost,
      });
    } finally {
      running = false;
    }
  }

  $effect(() => {
    void connected;
    if (connected && !report) void runSimulation();
  });
</script>

<div class="mx-auto max-w-4xl space-y-3 text-xs">
  <Card.Root>
    <Card.Header class="p-3 pb-2">
      <Card.Title class="text-xs font-semibold">Enemy & Boss Scaling Curve Simulator</Card.Title>
      <Card.Description class="text-[11px]">
        Executes the Rust scaling engine at POST /api/v1/studio/scaling/simulate.
      </Card.Description>
    </Card.Header>
    <Card.Content class="space-y-3 p-3 pt-0">
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="space-y-1">
          <Label class="text-[11px]">Formula</Label>
          <select
            bind:value={formula}
            class="h-8 w-full rounded-md border bg-background px-2 text-xs"
          >
            <option value="retail">Retail</option>
            <option value="balanced">Balanced</option>
            <option value="overdrive">Overdrive</option>
          </select>
        </div>
        <div class="space-y-1">
          <Label class="text-[11px]">Dragon Trials Tier</Label>
          <Input type="number" min="1" max="10" bind:value={tier} class="h-8 text-xs" />
        </div>
        <div class="flex items-end gap-2">
          <label class="flex items-center gap-1.5 pb-1.5">
            <input type="checkbox" bind:checked={overdriveBoost} />
            <span>Overdrive Boost</span>
          </label>
          <Button
            size="sm"
            class="ml-auto gap-1"
            disabled={!connected || running}
            onclick={() => void runSimulation()}
          >
            <PlayIcon class="size-3" />
            <span>Simulate</span>
          </Button>
        </div>
      </div>

      {#if report}
        <div class="space-y-2">
          <div class="flex flex-wrap gap-1.5">
            {#if typeof report.formula_name === "string"}
              <Badge variant="secondary">{report.formula_name}</Badge>
            {/if}
            {#if Array.isArray(report.curves)}
              <Badge variant="outline">{report.curves.length} curves</Badge>
            {/if}
          </div>
          <pre class="max-h-[360px] overflow-auto rounded bg-muted/60 p-2 font-mono text-[10px]">{JSON.stringify(report, null, 2)}</pre>
        </div>
      {:else if !connected}
        <p class="text-muted-foreground">Connect a Rust Studio Server to run live scaling simulations.</p>
      {/if}
    </Card.Content>
  </Card.Root>
</div>
