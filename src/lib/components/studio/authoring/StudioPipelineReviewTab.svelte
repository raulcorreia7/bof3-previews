<script lang="ts">
  import { editKeys } from "$lib/studio/shortcuts.ts";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import SaveIcon from "@lucide/svelte/icons/save";
  import SearchIcon from "@lucide/svelte/icons/search";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import {
    extractTierAndRelPath,
    PipelineReviewClient,
    type PipelineAssetDetail,
    type PipelineAssetFile,
    type PipelineAudioPeaks,
    type PipelineIndex,
  } from "$lib/studio/workspaces/pipelineClient.ts";

  interface Props {
    serverBaseUrl: string;
    initialIndex: PipelineIndex;
  }

  let { serverBaseUrl, initialIndex }: Props = $props();

  const client = $derived(new PipelineReviewClient({ baseUrl: serverBaseUrl }));

  let index = $state<PipelineIndex | null>(null);
  let query = $state("");
  let groupFilter = $state("all");
  let selectedId = $state<string | null>(null);
  let detail = $state<PipelineAssetDetail | null>(null);
  let loadingDetail = $state(false);
  let peaksByRole = $state<Record<string, PipelineAudioPeaks>>({});
  let overrideText = $state("{}");
  let statusMsg = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);
  let busy = $state(false);

  const activeIndex = $derived(index ?? initialIndex);

  const groups = $derived.by(() => {
    const set = new Set<string>();
    for (const a of activeIndex.assets) {
      if (a.group) set.add(a.group);
    }
    return ["all", ...Array.from(set).sort()];
  });

  const filteredAssets = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    return activeIndex.assets.filter((a) => {
      if (groupFilter !== "all" && a.group !== groupFilter) return false;
      if (!needle) return true;
      return (
        a.title.toLowerCase().includes(needle) ||
        a.id.toLowerCase().includes(needle) ||
        a.category.toLowerCase().includes(needle) ||
        a.kind.toLowerCase().includes(needle)
      );
    });
  });

  const visibleAssets = $derived(filteredAssets.slice(0, 200));

  const resolvedFiles = $derived.by(() =>
    (detail?.files ?? []).map((file) => ({
      file,
      resolvedUrl: client.fileUrl(file.url),
      peaks: peaksByRole[file.role] ?? null,
    })),
  );

  function isImage(file: PipelineAssetFile): boolean {
    return /\.(png|webp|jpe?g|avif)$/i.test(file.name);
  }

  function isVideo(file: PipelineAssetFile): boolean {
    return /\.(mp4|webm)$/i.test(file.name);
  }

  function isAudio(file: PipelineAssetFile): boolean {
    return /\.(wav|ogg|flac|mp3)$/i.test(file.name);
  }

  function formatBytes(n: number): string {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
  }

  function waveformPath(peaks: PipelineAudioPeaks): string {
    const count = Math.min(peaks.min.length, peaks.max.length);
    if (count === 0) return "";
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const x = (i / Math.max(1, count - 1)) * 400;
      const yTop = (1 - Math.max(-1, Math.min(1, peaks.max[i] ?? 0))) * 24;
      const yBot = (1 - Math.max(-1, Math.min(1, peaks.min[i] ?? 0))) * 24;
      parts.push(`M${x.toFixed(1)},${yTop.toFixed(1)}L${x.toFixed(1)},${Math.max(yTop + 0.8, yBot).toFixed(1)}`);
    }
    return parts.join(" ");
  }

  async function selectAsset(id: string): Promise<void> {
    selectedId = id;
    loadingDetail = true;
    errorMsg = null;
    statusMsg = null;
    peaksByRole = {};
    const fetched = await client.getAsset(id);
    if (selectedId !== id) return;
    loadingDetail = false;
    detail = fetched;
    overrideText = JSON.stringify(fetched?.override ?? {}, null, 2);

    if (fetched) {
      for (const file of fetched.files) {
        if (!isAudio(file)) continue;
        const loc = extractTierAndRelPath(file.url);
        if (!loc) continue;
        const peaks = await client.getAudioPeaks(loc.tier, loc.relPath, 240);
        if (selectedId === id && peaks) {
          peaksByRole = { ...peaksByRole, [file.role]: peaks };
        }
      }
    }
  }

  async function refreshIndex(): Promise<void> {
    busy = true;
    errorMsg = null;
    const next = await client.probeIndex();
    busy = false;
    if (next) {
      index = next;
      statusMsg = `Refreshed ${next.assets.length} pipeline assets.`;
    } else {
      errorMsg = "Pipeline index endpoint did not respond.";
    }
  }

  async function handleSaveOverride(): Promise<void> {
    if (!selectedId) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(overrideText);
    } catch (err) {
      errorMsg = `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      errorMsg = "Override payload must be a JSON object.";
      return;
    }
    busy = true;
    errorMsg = null;
    statusMsg = null;
    const res = await client.saveOverride(selectedId, parsed as Record<string, unknown>);
    busy = false;
    if (!res.ok) {
      errorMsg =
        res.status === 403
          ? "Server is in read-only mode (HTTP 403)."
          : `Save failed: ${res.error}`;
      return;
    }
    statusMsg = "Saved asset override.";
    await selectAsset(selectedId);
  }

  async function handleRevertOverride(): Promise<void> {
    if (!selectedId) return;
    busy = true;
    errorMsg = null;
    statusMsg = null;
    const res = await client.revertOverride(selectedId);
    busy = false;
    if (!res.ok) {
      errorMsg =
        res.status === 403
          ? "Server is in read-only mode (HTTP 403)."
          : `Revert failed: ${res.error}`;
      return;
    }
    statusMsg = res.data.reverted ? "Reverted asset override." : "No active override to revert.";
    await selectAsset(selectedId);
  }
</script>

<div class="flex flex-col gap-3">
  <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card/60 px-3 py-2 text-xs">
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="font-medium">Asset Pipeline Review</span>
      <Badge variant="secondary" class="font-mono text-[10px]">
        T1 {activeIndex.summary.t1}
      </Badge>
      <Badge variant="secondary" class="font-mono text-[10px]">
        T2 {activeIndex.summary.t2}
      </Badge>
      <Badge variant="secondary" class="font-mono text-[10px]">
        T3 {activeIndex.summary.t3}
      </Badge>
      <Badge variant="outline" class="font-mono text-[10px]">
        T4 Packs {activeIndex.summary.t4.packs}
      </Badge>
      <Badge variant="outline" class="font-mono text-[10px]">
        {activeIndex.assets.length} assets
      </Badge>
    </div>
    <Button variant="outline" size="xs" class="gap-1" disabled={busy} onclick={refreshIndex}>
      <RefreshCwIcon class="size-3" />
      <span>Refresh Index</span>
    </Button>
  </div>

  <div class="grid min-h-[420px] grid-cols-1 gap-3 lg:grid-cols-[320px_1fr]">
    <div class="flex flex-col gap-2 rounded-md border bg-card/50 p-2.5">
      <div class="flex items-center gap-1.5">
        <div class="relative flex-1">
          <SearchIcon class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            bind:value={query}
            placeholder="Filter assets by id, title, kind..."
            class="h-7 w-full rounded border bg-background pr-2 pl-7 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <select
          bind:value={groupFilter}
          aria-label="Filter by group"
          class="h-7 rounded border bg-background px-1.5 text-xs"
        >
          {#each groups as g (g)}
            <option value={g}>{g}</option>
          {/each}
        </select>
      </div>

      <div class="text-[11px] text-muted-foreground">
        Showing {visibleAssets.length} of {filteredAssets.length} matching assets
      </div>

      <div class="studio-scroll flex max-h-[480px] flex-col gap-1 overflow-y-auto pr-1">
        {#each visibleAssets as asset (asset.id)}
          <button
            type="button"
            onclick={() => selectAsset(asset.id)}
            class="flex flex-col rounded border px-2 py-1.5 text-left text-xs transition-colors {selectedId === asset.id
              ? 'border-primary bg-primary/10'
              : 'border-transparent hover:border-border hover:bg-muted/50'}"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="truncate font-medium">{asset.title || asset.id}</span>
              <Badge variant="outline" class="shrink-0 font-mono text-[9px]">{asset.kind}</Badge>
            </div>
            <span class="truncate font-mono text-[10px] text-muted-foreground">
              {asset.group} / {asset.category}
            </span>
          </button>
        {/each}
        {#if visibleAssets.length === 0}
          <div class="py-6 text-center text-xs text-muted-foreground">
            No pipeline assets match the current filter.
          </div>
        {/if}
      </div>
    </div>

    <div class="flex flex-col gap-3 rounded-md border bg-card/50 p-3 text-xs">
      {#if loadingDetail}
        <div class="py-8 text-center text-muted-foreground">Loading asset detail...</div>
      {:else if !detail}
        <div class="py-8 text-center text-muted-foreground">
          Select an asset from the list to inspect tiers, audio peaks, sidecars, and overrides.
        </div>
      {:else}
        <div class="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div>
            <div class="text-sm font-semibold">{detail.item.title || detail.item.id}</div>
            <div class="font-mono text-[11px] text-muted-foreground">{detail.item.id}</div>
          </div>
          <div class="flex items-center gap-1.5">
            <Badge variant="secondary" class="font-mono text-[10px]">{detail.item.group}</Badge>
            <Badge variant="outline" class="font-mono text-[10px]">{detail.item.kind}</Badge>
            {#if detail.override}
              <Badge variant="default" class="font-mono text-[10px]">Override Active</Badge>
            {/if}
          </div>
        </div>

        {#if statusMsg}
          <div class="rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-300">
            {statusMsg}
          </div>
        {/if}
        {#if errorMsg}
          <div class="rounded border border-destructive/50 bg-destructive/10 px-2.5 py-1.5 text-destructive">
            {errorMsg}
          </div>
        {/if}

        {#if resolvedFiles.length > 0}
          <div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {#each resolvedFiles as entry (entry.file.role + ":" + entry.file.rel_path)}
              <div class="flex flex-col gap-1.5 rounded border bg-background/60 p-2">
                <div class="flex items-center justify-between gap-2">
                  <Badge variant="outline" class="font-mono text-[10px]">{entry.file.role}</Badge>
                  <span class="truncate font-mono text-[10px] text-muted-foreground">
                    {entry.file.name} ({formatBytes(entry.file.bytes)})
                  </span>
                </div>
                {#if entry.resolvedUrl && isImage(entry.file)}
                  <img
                    src={entry.resolvedUrl}
                    alt={`${detail.item.title || detail.item.id} (${entry.file.role})`}
                    loading="lazy"
                    class="max-h-56 w-full rounded border bg-black/40 object-contain"
                  />
                {:else if entry.resolvedUrl && isVideo(entry.file)}
                  <video src={entry.resolvedUrl} controls preload="metadata" class="max-h-56 w-full rounded bg-black">
                    <track kind="captions" />
                  </video>
                {:else if entry.resolvedUrl && isAudio(entry.file)}
                  <audio src={entry.resolvedUrl} controls preload="metadata" class="w-full"></audio>
                  {#if entry.peaks}
                    <div class="flex flex-col gap-0.5 rounded border bg-black/30 p-1">
                      <svg viewBox="0 0 400 48" class="h-12 w-full" aria-label="Audio waveform peaks">
                        <path d={waveformPath(entry.peaks)} stroke="currentColor" stroke-width="1" fill="none" class="text-primary" />
                      </svg>
                      <span class="font-mono text-[10px] text-muted-foreground">
                        {entry.peaks.duration_sec.toFixed(2)}s @ {entry.peaks.sample_rate} Hz ({entry.peaks.buckets} buckets)
                      </span>
                    </div>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
        {/if}

        <div class="flex flex-col gap-1.5 border-t pt-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium">Override JSON</span>
            <div class="flex items-center gap-1.5">
              <Button variant="default" size="xs" class="gap-1" disabled={busy} aria-keyshortcuts={editKeys("save")} onclick={handleSaveOverride}>
                <SaveIcon class="size-3" />
                <span>Save Override</span>
              </Button>
              <Button variant="outline" size="xs" class="gap-1" disabled={busy} onclick={handleRevertOverride}>
                <RotateCcwIcon class="size-3" />
                <span>Revert</span>
              </Button>
            </div>
          </div>
          <textarea
            bind:value={overrideText}
            rows={5}
            spellcheck="false"
            class="w-full rounded border bg-background p-2 font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-ring"
          ></textarea>
        </div>

        {#if Object.keys(detail.sidecars).length > 0}
          <details class="rounded border bg-background/40 p-2">
            <summary class="cursor-pointer font-medium">
              Sidecar Metadata ({Object.keys(detail.sidecars).length})
            </summary>
            <pre class="mt-2 max-h-52 overflow-auto font-mono text-[10px] text-muted-foreground">{JSON.stringify(detail.sidecars, null, 2)}</pre>
          </details>
        {/if}
      {/if}
    </div>
  </div>
</div>
