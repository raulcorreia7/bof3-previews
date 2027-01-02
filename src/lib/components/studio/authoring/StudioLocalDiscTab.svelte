<script lang="ts">
  import { MOD_ARCHIVE_ACCEPT } from "$lib/studio/types.ts";
  import DiscIcon from "@lucide/svelte/icons/disc";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import PackageIcon from "@lucide/svelte/icons/package";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import type { LocalFileInspectionResult } from "$lib/studio/discWorker.ts";
  import { downloadCookedOutput, WasmCookClient } from "$lib/studio/workspaces/wasmCookClient.ts";
  import { formatBytesCompact } from "$lib/studio/streamHost.ts";

  let results = $state<LocalFileInspectionResult[]>([]);
  let inspecting = $state(false);
  let errorMsg = $state<string | null>(null);
  let worker: Worker | null = null;

  const cooker = new WasmCookClient();
  let cookModId = $state("bof3.browser_balance");
  let cookModName = $state("Browser Cooked Balance Pack");
  let cookTable = $state("items");
  let cookRowId = $state(0);
  let cookField = $state("price");
  let cookValue = $state(25);
  let cookStatus = $state("");

  function ensureWorker(): Worker {
    if (!worker) {
      worker = new Worker(new URL("../../../studio/discWorker.ts", import.meta.url), {
        type: "module",
      });
    }
    return worker;
  }

  $effect(() => {
    return () => {
      worker?.terminate();
      worker = null;
    };
  });

  async function inspectFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    inspecting = true;
    errorMsg = null;
    const w = ensureWorker();
    const next: LocalFileInspectionResult[] = [];

    for (const file of Array.from(fileList)) {
      const id = `${file.name}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const outcome = await new Promise<{ ok: boolean; result?: LocalFileInspectionResult; error?: string }>((resolve) => {
        const onMsg = (ev: MessageEvent<{ id: string; ok: boolean; result?: LocalFileInspectionResult; error?: string }>) => {
          if (ev.data.id !== id) return;
          w.removeEventListener("message", onMsg);
          resolve(ev.data);
        };
        w.addEventListener("message", onMsg);
        w.postMessage({ id, file });
      });
      if (outcome.ok && outcome.result) {
        next.push(outcome.result);
      } else if (outcome.error) {
        errorMsg = outcome.error;
      }
    }

    results = [...next, ...results].slice(0, 24);
    inspecting = false;
  }

  function handleCookGameData() {
    try {
      const output = cooker.cookGameDataZip({
        id: cookModId.trim(),
        name: cookModName.trim(),
        changes: [
          {
            table: cookTable,
            id: Number(cookRowId),
            fields: { [cookField.trim()]: Number(cookValue) },
          },
        ],
      });
      downloadCookedOutput(output);
      cookStatus = `Cooked ${output.filename} (${output.bytes.byteLength} B, ${output.backend})`;
    } catch (err) {
      cookStatus = err instanceof Error ? err.message : String(err);
    }
  }

  function handleCookPaletteSample() {
    try {
      const words = Array.from({ length: 16 }, (_, i) => (i === 0 ? 0 : (i * 2) | ((i * 2) << 5) | ((31 - i) << 10)));
      const output = cooker.cookPaletteClutZip({
        id: "ryu_slot0",
        name: "Ryu Custom CLUT",
        words,
        overrides: { "1": [255, 64, 32] },
      });
      downloadCookedOutput(output);
      cookStatus = `Cooked ${output.filename} (${output.bytes.byteLength} B, ${output.backend})`;
    } catch (err) {
      cookStatus = err instanceof Error ? err.message : String(err);
    }
  }
</script>

<div class="mx-auto max-w-4xl space-y-3 text-xs">
  <Card.Root>
    <Card.Header class="p-3 pb-2">
      <Card.Title class="flex items-center gap-1.5 text-xs font-semibold">
        <DiscIcon class="size-4 text-primary" />
        <span>Zero-Upload Local Disc & Archive Inspector (Web Worker)</span>
      </Card.Title>
      <Card.Description class="text-[11px]">
        Inspect local .bin, .iso, .emi, .zip, or .vab files entirely inside your browser via
        File.slice(). Works offline on static hosts with zero server uploads.
      </Card.Description>
    </Card.Header>
    <Card.Content class="space-y-3 p-3 pt-0">
      <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-secondary/50 px-3 py-1.5 text-xs font-medium hover:bg-accent">
        <span>{inspecting ? "Inspecting..." : "Select Local Files (.bin, .emi, .zip, .vab)"}</span>
        <input
          type="file"
          multiple
          accept={`.bin,.iso,.img,.emi,${MOD_ARCHIVE_ACCEPT},.vab,.sep,.png`}
          class="hidden"
          onchange={(e) => void inspectFiles((e.currentTarget as HTMLInputElement).files)}
        />
      </label>

      {#if errorMsg}
        <p class="text-destructive">{errorMsg}</p>
      {/if}

      {#if results.length > 0}
        <div class="divide-y rounded-md border">
          {#each results as item (item.name + item.size)}
            <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div class="min-w-0">
                <div class="truncate font-mono text-[11px] font-medium">{item.name}</div>
                <div class="text-[11px] text-muted-foreground">{item.summary}</div>
              </div>
              <div class="flex items-center gap-1.5">
                <Badge variant="secondary" class="text-[10px]">{item.container}</Badge>
                <Badge variant="outline" class="font-mono text-[10px]">
                  {formatBytesCompact(item.size)}
                </Badge>
                {#if item.sha256Prefix}
                  <Badge variant="outline" class="font-mono text-[10px]">
                    sha256:{item.sha256Prefix}
                  </Badge>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header class="p-3 pb-2">
      <Card.Title class="flex items-center gap-1.5 text-xs font-semibold">
        <PackageIcon class="size-4 text-primary" />
        <span>Local Browser Modpack Cooker (WASM / Zero Python)</span>
      </Card.Title>
      <Card.Description class="text-[11px]">
        Build ZIP archives for game data patches and PS1 BGR555 palettes in your browser.
      </Card.Description>
    </Card.Header>
    <Card.Content class="space-y-2.5 p-3 pt-0">
      <div class="grid gap-2 sm:grid-cols-2">
        <Input bind:value={cookModId} placeholder="Mod ID (e.g. bof3.balance)" class="h-7 font-mono text-[11px]" />
        <Input bind:value={cookModName} placeholder="Mod Name" class="h-7 text-[11px]" />
      </div>
      <div class="grid gap-2 sm:grid-cols-4">
        <Input bind:value={cookTable} placeholder="Table (items, weapons...)" class="h-7 font-mono text-[11px]" />
        <Input type="number" bind:value={cookRowId} placeholder="Row ID" class="h-7 font-mono text-[11px]" />
        <Input bind:value={cookField} placeholder="Field (price, power...)" class="h-7 font-mono text-[11px]" />
        <Input type="number" bind:value={cookValue} placeholder="Value" class="h-7 font-mono text-[11px]" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="xs" class="gap-1" onclick={handleCookGameData}>
          <DownloadIcon class="size-3" />
          <span>Cook Game Data .zip</span>
        </Button>
        <Button variant="outline" size="xs" class="gap-1" onclick={handleCookPaletteSample}>
          <DownloadIcon class="size-3" />
          <span>Cook Sample CLUT .zip</span>
        </Button>
        {#if cookStatus}
          <span class="font-mono text-[10px] text-muted-foreground">{cookStatus}</span>
        {/if}
      </div>
    </Card.Content>
  </Card.Root>
</div>
