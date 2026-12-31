<script lang="ts">
  import DiscIcon from "@lucide/svelte/icons/disc";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import type { LocalFileInspectionResult } from "$lib/studio/discWorker.ts";
  import { formatBytesCompact } from "$lib/studioInputs.ts";

  let results = $state<LocalFileInspectionResult[]>([]);
  let inspecting = $state(false);
  let errorMsg = $state<string | null>(null);
  let worker: Worker | null = null;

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
</script>

<div class="mx-auto max-w-4xl space-y-3 text-xs">
  <Card.Root>
    <Card.Header class="p-3 pb-2">
      <Card.Title class="flex items-center gap-1.5 text-xs font-semibold">
        <DiscIcon class="size-4 text-primary" />
        <span>Zero-Upload Local Disc & Archive Inspector (Web Worker)</span>
      </Card.Title>
      <Card.Description class="text-[11px]">
        Inspect local .bin, .iso, .emi, .pk4, .zip, or .vab files entirely inside your browser via
        File.slice(). Works offline on static hosts with zero server uploads.
      </Card.Description>
    </Card.Header>
    <Card.Content class="space-y-3 p-3 pt-0">
      <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-secondary/50 px-3 py-1.5 text-xs font-medium hover:bg-accent">
        <span>{inspecting ? "Inspecting..." : "Select Local Files (.bin, .emi, .pk4, .vab)"}</span>
        <input
          type="file"
          multiple
          accept=".bin,.iso,.img,.emi,.pk4,.zip,.vab,.sep,.png"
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
</div>
