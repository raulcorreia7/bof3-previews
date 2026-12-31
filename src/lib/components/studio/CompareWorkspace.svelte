<script lang="ts">
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import FilmIcon from "@lucide/svelte/icons/film";
  import Grid2x2Icon from "@lucide/svelte/icons/grid-2x2";
  import ImageIcon from "@lucide/svelte/icons/image";
  import LayoutGridIcon from "@lucide/svelte/icons/layout-grid";
  import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import type { PreviewTrack, ShortItem } from "$lib/model.ts";
  import {
    buildShareUrl,
    type UrlState,
  } from "$lib/urlState.ts";
  import {
    cleanDisplayTitle,
    getTrackAssets,
    type TrackAssetItem,
  } from "$lib/workbench.ts";
  import LightboxDialog from "./LightboxDialog.svelte";
  import MediaCompareStage, {
    type CompareStageView,
    type StageMediaInfo,
  } from "./MediaCompareStage.svelte";

  interface Props {
    activeTrack: PreviewTrack | null;
    shorts: ShortItem[];
    activeAssetKey: string | null;
    onSelectAssetKey: (key: string) => void;
    stageView: CompareStageView;
    onStageViewChange: (view: CompareStageView) => void;
    onMediaInfo?: (info: StageMediaInfo) => void;
    contactGrid: boolean;
    onToggleContactGrid: () => void;
    onResetFilters: () => void;
    urlState: UrlState;
    onUpdateUrl: (
      updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
      push?: boolean,
    ) => void;
    lightboxOpen?: boolean;
    onLightboxOpenChange?: (open: boolean) => void;
  }

  let {
    activeTrack,
    shorts,
    activeAssetKey,
    onSelectAssetKey,
    stageView,
    onStageViewChange,
    onMediaInfo,
    contactGrid,
    onToggleContactGrid,
    onResetFilters,
    urlState,
    onUpdateUrl,
    lightboxOpen = false,
    onLightboxOpenChange,
  }: Props = $props();

  let gridCols = $state<"2up" | "3up">("2up");
  let activePairIdx = $state(0);

  const prefetched = new Set<string>();
  function prefetchImage(src?: string) {
    if (!src || prefetched.has(src) || typeof Image === "undefined") return;
    prefetched.add(src);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }

  const trackAssets = $derived<TrackAssetItem[]>(
    activeTrack ? getTrackAssets(activeTrack, shorts) : [],
  );

  const activeAssetIndex = $derived.by(() => {
    if (trackAssets.length === 0) return -1;
    if (activeAssetKey) {
      const idx = trackAssets.findIndex((a) => a.key === activeAssetKey);
      if (idx >= 0) return idx;
    }
    return 0;
  });

  const activeAsset = $derived(
    activeAssetIndex >= 0 ? (trackAssets[activeAssetIndex] ?? null) : null,
  );

  // Reset pair index when asset changes
  $effect(() => {
    void activeAsset?.key;
    const pairs = activeAsset?.entry?.pairs ?? [];
    if (urlState.pair && pairs.length > 0) {
      const idx = pairs.findIndex((p) => p.id === urlState.pair);
      activePairIdx = idx >= 0 ? idx : 0;
    } else {
      activePairIdx = 0;
    }
  });

  const activePair = $derived(
    activeAsset?.entry?.pairs[activePairIdx] ?? activeAsset?.entry?.pairs[0] ?? null,
  );

  const activeBeforeVideo = $derived(
    activeAsset?.shortItem?.beforeVideoSrc ?? activeAsset?.entry?.beforeVideoSrc,
  );
  const activeAfterVideo = $derived(
    activeAsset?.shortItem?.afterVideoSrc ?? activeAsset?.entry?.afterVideoSrc,
  );
  const activeClipSrc = $derived(
    activeAsset?.shortItem?.videoSrc ?? activeAsset?.entry?.clipSrc,
  );
  const activePosterSrc = $derived(
    activeAsset?.shortItem?.posterSrc ?? activeAsset?.entry?.posterSrc ?? activeAsset?.thumbSrc,
  );
  const activeBeforeLabel = $derived(
    activeAsset?.shortItem?.beforeLabel ??
      activeAsset?.entry?.beforeLabel ??
      activePair?.beforeLabel ??
      "Before",
  );
  const activeAfterLabel = $derived(
    activeAsset?.shortItem?.afterLabel ??
      activeAsset?.entry?.afterLabel ??
      activePair?.afterLabel ??
      "After",
  );

  function stepAsset(delta: -1 | 1) {
    if (trackAssets.length <= 1) return;
    const nextIdx = (activeAssetIndex + delta + trackAssets.length) % trackAssets.length;
    const next = trackAssets[nextIdx];
    if (next) onSelectAssetKey(next.key);
  }
</script>

<div class="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 sm:p-3">
  {#if !activeTrack || !activeAsset}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border bg-card/60 p-8 text-center">
      <p class="text-sm font-medium text-foreground">No preview track selected</p>
      <p class="max-w-sm text-xs text-muted-foreground">
        Select a track from the Explorer or reset filters to browse captures.
      </p>
      <Button variant="outline" size="sm" onclick={onResetFilters}>Reset filters</Button>
    </div>
  {:else}
    <!-- Track Bar: Contact Sheet toggle, Pair Selector, Prev/Next -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-xs font-semibold text-foreground">
          {cleanDisplayTitle(activeTrack.title)}
        </span>
        {#if activeTrack.pr}
          <Badge variant="secondary" class="shrink-0 font-mono text-[10px]">
            {activeTrack.pr}
          </Badge>
        {/if}
        <span class="font-mono text-[11px] text-muted-foreground">
          {activeAssetIndex + 1} / {trackAssets.length}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        {#if activeAsset.entry && activeAsset.entry.pairs.length > 1 && !contactGrid}
          <ToggleGroup.Root
            type="single"
            value={String(activePairIdx)}
            onValueChange={(v) => {
              if (v !== "") {
                const idx = Number(v);
                activePairIdx = idx;
                const p = activeAsset.entry?.pairs[idx];
                if (p) onUpdateUrl({ pair: p.id });
              }
            }}
            variant="outline"
            size="sm"
          >
            {#each activeAsset.entry.pairs as pair, i (pair.id)}
              <ToggleGroup.Item value={String(i)} class="h-6 px-2 text-[11px]">
                {pair.label}
              </ToggleGroup.Item>
            {/each}
          </ToggleGroup.Root>
        {/if}

        {#if trackAssets.length > 1}
          <Button
            variant={contactGrid ? "secondary" : "outline"}
            size="xs"
            class="h-6.5 gap-1 px-2 text-[11px]"
            onclick={onToggleContactGrid}
          >
            {#if contactGrid}
              <Maximize2Icon class="size-3" />
              <span>Single Stage</span>
            {:else}
              <LayoutGridIcon class="size-3" />
              <span>Contact Sheet</span>
            {/if}
          </Button>
        {/if}

        {#if contactGrid}
          <ToggleGroup.Root
            type="single"
            value={gridCols}
            onValueChange={(v) => {
              if (v === "2up" || v === "3up") gridCols = v;
            }}
            variant="outline"
            size="sm"
          >
            <ToggleGroup.Item value="2up" class="h-6 px-2 text-[11px]">
              <Grid2x2Icon class="size-3" />
              2-up
            </ToggleGroup.Item>
            <ToggleGroup.Item value="3up" class="h-6 px-2 text-[11px]">3-up</ToggleGroup.Item>
          </ToggleGroup.Root>
        {:else if trackAssets.length > 1}
          <div class="flex items-center gap-0.5">
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => stepAsset(-1)}
              aria-label="Previous scene"
            >
              <ChevronLeftIcon class="size-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => stepAsset(1)}
              aria-label="Next scene"
            >
              <ChevronRightIcon class="size-3.5" />
            </Button>
          </div>
        {/if}
      </div>
    </div>

    <!-- Main Stage or Contact Sheet Grid -->
    {#if contactGrid}
      <div
        class={`studio-scroll grid flex-1 auto-rows-max content-start gap-3 overflow-y-auto pr-1 ${
          gridCols === "3up" ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3" : "grid-cols-1 md:grid-cols-2"
        }`}
      >
        {#each trackAssets as item (item.key)}
          <Card.Root
            class={`gap-0 overflow-hidden py-0 transition-colors ${
              item.key === activeAsset.key ? "ring-2 ring-primary" : "hover:border-primary/50"
            }`}
          >
            <button
              type="button"
              onclick={() => {
                onSelectAssetKey(item.key);
                onToggleContactGrid();
              }}
              ondblclick={() => {
                onSelectAssetKey(item.key);
                onLightboxOpenChange?.(true);
              }}
              class="block w-full text-left"
            >
              <div class="relative aspect-video w-full overflow-hidden bg-canvas">
                {#if item.thumbSrc}
                  <img
                    src={item.thumbSrc}
                    alt={item.title}
                    loading="lazy"
                    class="size-full object-contain"
                  />
                {/if}
                <Badge
                  variant="secondary"
                  class="absolute top-2 right-2 gap-1 bg-black/75 font-mono text-[10px] text-white"
                >
                  {#if item.isMotion}
                    <FilmIcon class="size-2.5" />
                    <span>{item.isPairedMotion ? "A/B Clip" : "Clip"}</span>
                  {:else}
                    <ImageIcon class="size-2.5" />
                    <span>Still</span>
                  {/if}
                </Badge>
              </div>
              <Card.Content class="p-2.5">
                <div class="truncate text-xs font-medium text-foreground">{item.title}</div>
                {#if item.summary}
                  <div class="truncate text-[11px] text-muted-foreground">{item.summary}</div>
                {/if}
              </Card.Content>
            </button>
          </Card.Root>
        {/each}
      </div>
    {:else}
      <MediaCompareStage
        title={activeAsset.title}
        subtitle={activeAsset.summary}
        beforeSrc={activePair?.beforeSrc}
        afterSrc={activePair?.afterSrc}
        beforeLabel={activeBeforeLabel}
        afterLabel={activeAfterLabel}
        clipSrc={activeClipSrc}
        posterSrc={activePosterSrc}
        beforeVideoSrc={activeBeforeVideo}
        afterVideoSrc={activeAfterVideo}
        zoom={activeAsset.entry?.zoom}
        hasAudio={activeAsset.hasAudio}
        audioNote={activeAsset.audioNote}
        resolution={activeAsset.resolution}
        duration={activeAsset.duration}
        view={stageView}
        onViewChange={onStageViewChange}
        split={urlState.split}
        onSplitChange={(s) => onUpdateUrl({ split: s })}
        pixel={urlState.pixel}
        onPixelChange={(px) => onUpdateUrl({ pixel: px })}
        initialTime={urlState.t}
        onExpand={() => onLightboxOpenChange?.(true)}
        onCopyTimeUrl={(sec) =>
          buildShareUrl(window.location.href, {
            ...urlState,
            t: Math.round(sec * 10) / 10,
          })}
        {onMediaInfo}
      />
    {/if}

    <!-- Bottom Filmstrip Dock -->
    {#if trackAssets.length > 1 && !contactGrid}
      <div class="filmstrip-scroll flex shrink-0 items-center gap-2 overflow-x-auto rounded-lg border bg-card/85 p-1.5">
        {#each trackAssets as item (item.key)}
          <button
            type="button"
            onclick={() => onSelectAssetKey(item.key)}
            ondblclick={() => {
              onSelectAssetKey(item.key);
              onLightboxOpenChange?.(true);
            }}
            onmouseenter={() => {
              prefetchImage(item.entry?.pairs[0]?.beforeSrc);
              prefetchImage(item.entry?.pairs[0]?.afterSrc);
            }}
            class={`group flex w-36 shrink-0 flex-col overflow-hidden rounded-md border text-left transition-all ${
              item.key === activeAsset.key
                ? "border-primary bg-primary/10 ring-1 ring-primary"
                : "border-border bg-background/70 hover:border-primary/50"
            }`}
          >
            <div class="relative aspect-video w-full overflow-hidden bg-canvas">
              {#if item.thumbSrc}
                <img
                  src={item.thumbSrc}
                  alt={item.title}
                  loading="lazy"
                  class="size-full object-cover"
                />
              {/if}
              {#if item.isMotion}
                <span class="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[9px] text-white">
                  {item.isPairedMotion ? "A/B" : "MP4"}
                </span>
              {/if}
            </div>
            <div class="truncate px-1.5 py-1 text-[11px] font-medium text-foreground">
              {item.title}
            </div>
          </button>
        {/each}
      </div>
    {/if}

    <!-- Fullscreen Lightbox -->
    <LightboxDialog
      open={lightboxOpen}
      onOpenChange={(o) => onLightboxOpenChange?.(o)}
      title={activeAsset.title}
      subtitle={cleanDisplayTitle(activeTrack.title)}
      beforeSrc={activePair?.beforeSrc}
      afterSrc={activePair?.afterSrc}
      beforeLabel={activeBeforeLabel}
      afterLabel={activeAfterLabel}
      clipSrc={activeClipSrc}
      posterSrc={activePosterSrc}
      beforeVideoSrc={activeBeforeVideo}
      afterVideoSrc={activeAfterVideo}
      zoom={activeAsset.entry?.zoom}
      hasAudio={activeAsset.hasAudio}
      audioNote={activeAsset.audioNote}
      initialView={stageView}
      initialSplit={urlState.split}
      pixel={urlState.pixel}
      onPixelChange={(px) => onUpdateUrl({ pixel: px })}
      initialTime={urlState.t}
    />
  {/if}
</div>
