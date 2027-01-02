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
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import type { PreviewTrack, ShortItem } from "$lib/model.ts";
  import {
    buildCanonicalShareUrl,
    type UrlState,
  } from "$lib/urlState.ts";
  import {
    cleanDisplayTitle,
    getTrackAssets,
    type TrackAssetItem,
  } from "$lib/workbench.ts";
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
    suggestedArea?: number;
    onEdit: () => void;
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
    suggestedArea,
    onEdit,
    lightboxOpen = false,
    onLightboxOpenChange,
  }: Props = $props();

  let gridCols = $state<"2up" | "3up">("2up");
  let activePairIdx = $state(0);
  let filmstripEl = $state<HTMLDivElement | null>(null);
  let LightboxComp = $state<typeof import("./LightboxDialog.svelte").default | null>(null);

  $effect(() => {
    if (!lightboxOpen || LightboxComp) return;
    void import("./LightboxDialog.svelte").then((mod) => {
      LightboxComp = mod.default;
    });
  });

  const prefetched = new Set<string>();
  function prefetchImage(src?: string) {
    if (!src || prefetched.has(src) || typeof Image === "undefined") return;
    prefetched.add(src);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }

  function prefetchAsset(item?: TrackAssetItem) {
    if (!item) return;
    prefetchImage(item.thumbSrc);
    prefetchImage(item.shortItem?.posterSrc ?? item.entry?.posterSrc);
    prefetchImage(item.entry?.pairs[0]?.beforeSrc);
    prefetchImage(item.entry?.pairs[0]?.afterSrc);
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

  // Automatic neighbor prefetch so stepping scenes feels instantaneous
  $effect(() => {
    const idx = activeAssetIndex;
    if (idx < 0 || trackAssets.length <= 1) return;
    prefetchAsset(trackAssets[(idx + 1) % trackAssets.length]);
    prefetchAsset(trackAssets[(idx - 1 + trackAssets.length) % trackAssets.length]);
    if (trackAssets.length > 2) {
      prefetchAsset(trackAssets[(idx + 2) % trackAssets.length]);
    }
  });

  // Smoothly center the active filmstrip thumbnail on selection changes
  $effect(() => {
    void activeAsset?.key;
    const container = filmstripEl;
    if (!container || contactGrid) return;
    const activeEl = container.querySelector<HTMLElement>('[data-active-thumb="true"]');
    if (!activeEl) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const cRect = container.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    const targetLeft =
      container.scrollLeft + (aRect.left - cRect.left) - (cRect.width - aRect.width) / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: reduced ? "auto" : "smooth",
    });
  });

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
  const activeVanillaVideo = $derived(
    activeAsset?.shortItem?.vanillaVideoSrc ?? activeAsset?.entry?.vanillaVideoSrc,
  );
  const activeVanillaPoster = $derived(
    activeAsset?.shortItem?.vanillaPosterSrc ?? activeAsset?.entry?.vanillaPosterSrc,
  );
  const activeVanillaLabel = $derived(
    activeAsset?.shortItem?.vanillaLabel ?? activeAsset?.entry?.vanillaLabel,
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

  function scrollFilmstrip(direction: -1 | 1) {
    if (!filmstripEl) return;
    const delta = Math.max(240, Math.round(filmstripEl.clientWidth * 0.65)) * direction;
    filmstripEl.scrollBy({ left: delta, behavior: "smooth" });
  }

  function onFilmstripWheel(ev: WheelEvent) {
    if (!filmstripEl) return;
    if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
      ev.preventDefault();
      filmstripEl.scrollLeft += ev.deltaY;
    }
  }

  function onFilmstripKeyDown(ev: KeyboardEvent) {
    if (trackAssets.length <= 1) return;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      ev.stopPropagation();
      stepAsset(-1);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      ev.stopPropagation();
      stepAsset(1);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      ev.stopPropagation();
      if (trackAssets[0]) onSelectAssetKey(trackAssets[0].key);
    } else if (ev.key === "End") {
      ev.preventDefault();
      ev.stopPropagation();
      const last = trackAssets[trackAssets.length - 1];
      if (last) onSelectAssetKey(last.key);
    }
  }

  // Gallery keyboard navigation: j/k, PageUp/PageDown, and ArrowLeft/Right when not in wipe mode
  $effect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (trackAssets.length <= 1) return;
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      const inWipe = !contactGrid && (stageView === "wipe" || stageView === "vwipe");
      if (ev.key === "PageUp" || ev.key === "k" || ev.key === "K" || (!inWipe && ev.key === "ArrowLeft")) {
        ev.preventDefault();
        stepAsset(-1);
      } else if (ev.key === "PageDown" || ev.key === "j" || ev.key === "J" || (!inWipe && ev.key === "ArrowRight")) {
        ev.preventDefault();
        stepAsset(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
</script>

<div class="studio-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-2.5 sm:p-3">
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
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-xs font-semibold text-foreground">
          {cleanDisplayTitle(activeTrack.title)}
        </span>
        {#if activeTrack.pr}
          <Badge variant="secondary" class="shrink-0 font-mono text-[10px]">
            {activeTrack.pr}
          </Badge>
        {/if}
        <span class="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
          {activeAssetIndex + 1} / {trackAssets.length}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        {#if suggestedArea !== undefined}
          <Button size="sm" variant="outline" class="max-sm:min-h-11"
            onclick={() => {
              onEdit();
              onUpdateUrl({ view: "studio", tab: "engine", track: activeTrack?.id ?? null, play: false }, true);
            }}>
            Edit area {suggestedArea}
          </Button>
        {/if}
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
              aria-label="Previous scene (K / PageUp)"
              title="Previous scene (K / PageUp)"
            >
              <ChevronLeftIcon class="size-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => stepAsset(1)}
              aria-label="Next scene (J / PageDown)"
              title="Next scene (J / PageDown)"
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
          <div
            class={`overflow-hidden rounded-xl border bg-card transition-colors ${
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
              onmouseenter={() => prefetchAsset(item)}
              class="block w-full cursor-pointer text-left"
            >
              <div class="relative aspect-video w-full overflow-hidden bg-canvas">
                {#if item.thumbSrc}
                  <img
                    src={item.thumbSrc}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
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
              <div class="p-2.5">
                <div class="truncate text-xs font-medium text-foreground">{item.title}</div>
                {#if item.summary}
                  <div class="truncate text-[11px] text-muted-foreground">{item.summary}</div>
                {/if}
              </div>
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <MediaCompareStage
        title={activeAsset.title}
        subtitle={activeAsset.summary}
        beforeSrc={activePair?.beforeSrc}
        afterSrc={activePair?.afterSrc}
        vanillaSrc={activeAsset.entry?.vanillaSrc}
        beforeLabel={activeBeforeLabel}
        afterLabel={activeAfterLabel}
        vanillaLabel={activeVanillaLabel}
        clipSrc={activeClipSrc}
        posterSrc={activePosterSrc}
        vanillaPosterSrc={activeVanillaPoster}
        beforeVideoSrc={activeBeforeVideo}
        afterVideoSrc={activeAfterVideo}
        vanillaVideoSrc={activeVanillaVideo}
        zoom={activeAsset.entry?.zoom}
        vanillaCrop={activeAsset.entry?.vanillaCrop}
        hasAudio={activeAsset.hasAudio}
        audioNote={activeAsset.audioNote}
        resolution={activeAsset.resolution}
        duration={activeAsset.duration}
        view={stageView}
        onViewChange={onStageViewChange}
        fadeAlgo={urlState.fadeAlgo}
        fadePos={urlState.fadePos}
        onFadeChange={onUpdateUrl}
        split={urlState.split}
        onSplitChange={(s) => onUpdateUrl({ split: s })}
        pixel={urlState.pixel}
        onPixelChange={(px) => onUpdateUrl({ pixel: px })}
        initialTime={urlState.t}
        onExpand={() => onLightboxOpenChange?.(true)}
        onCopyTimeUrl={(sec) =>
          buildCanonicalShareUrl(window.location.href, {
            ...urlState,
            track: activeTrack.id,
            t: Math.round(sec * 10) / 10,
          })}
        {onMediaInfo}
      />
    {/if}

    <!-- Smooth Scrolling Bottom Filmstrip Dock with Keyboard Nav & Prefetch -->
    {#if trackAssets.length > 1 && !contactGrid}
      <div class="relative flex shrink-0 items-center gap-1 rounded-lg border bg-card/85 p-1.5">
        <Button
          variant="ghost"
          size="icon-xs"
          class="hidden shrink-0 sm:inline-flex"
          onclick={() => scrollFilmstrip(-1)}
          aria-label="Scroll gallery left"
        >
          <ChevronLeftIcon class="size-3.5" />
        </Button>

        <div
          bind:this={filmstripEl}
          role="listbox"
          tabindex="0"
          aria-label="Track media gallery"
          onwheel={onFilmstripWheel}
          onkeydown={onFilmstripKeyDown}
          class="filmstrip-scroll flex flex-1 snap-x snap-mandatory items-center gap-2 overflow-x-auto scroll-smooth py-0.5 focus:outline-none"
        >
          {#each trackAssets as item (item.key)}
            <button
              type="button"
              role="option"
              aria-selected={item.key === activeAsset.key}
              data-active-thumb={item.key === activeAsset.key ? "true" : "false"}
              onclick={() => onSelectAssetKey(item.key)}
              ondblclick={() => {
                onSelectAssetKey(item.key);
                onLightboxOpenChange?.(true);
              }}
              onmouseenter={() => prefetchAsset(item)}
              onfocus={() => prefetchAsset(item)}
              class={`group flex w-36 shrink-0 snap-center cursor-pointer flex-col overflow-hidden rounded-md border text-left transition-all ${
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
                    decoding="async"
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

        <Button
          variant="ghost"
          size="icon-xs"
          class="hidden shrink-0 sm:inline-flex"
          onclick={() => scrollFilmstrip(1)}
          aria-label="Scroll gallery right"
        >
          <ChevronRightIcon class="size-3.5" />
        </Button>
      </div>
    {/if}

    <!-- Lazy Fullscreen Lightbox (0 bytes on initial boot) -->
    {#if lightboxOpen && LightboxComp}
      <LightboxComp
        open={lightboxOpen}
        onOpenChange={(o) => onLightboxOpenChange?.(o)}
        title={activeAsset.title}
        subtitle={cleanDisplayTitle(activeTrack.title)}
        beforeSrc={activePair?.beforeSrc}
        afterSrc={activePair?.afterSrc}
        vanillaSrc={activeAsset.entry?.vanillaSrc}
        beforeLabel={activeBeforeLabel}
        afterLabel={activeAfterLabel}
        vanillaLabel={activeVanillaLabel}
        clipSrc={activeClipSrc}
        posterSrc={activePosterSrc}
        vanillaPosterSrc={activeVanillaPoster}
        beforeVideoSrc={activeBeforeVideo}
        afterVideoSrc={activeAfterVideo}
        vanillaVideoSrc={activeVanillaVideo}
        zoom={activeAsset.entry?.zoom}
        vanillaCrop={activeAsset.entry?.vanillaCrop}
        hasAudio={activeAsset.hasAudio}
        audioNote={activeAsset.audioNote}
        initialView={stageView}
        fadeAlgo={urlState.fadeAlgo}
        fadePos={urlState.fadePos}
        onFadeChange={onUpdateUrl}
        initialSplit={urlState.split}
        pixel={urlState.pixel}
        onPixelChange={(px) => onUpdateUrl({ pixel: px })}
        initialTime={urlState.t}
      />
    {/if}
  {/if}
</div>
