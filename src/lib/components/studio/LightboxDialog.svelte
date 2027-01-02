<script lang="ts">
  import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import ZoomInIcon from "@lucide/svelte/icons/zoom-in";
  import ZoomOutIcon from "@lucide/svelte/icons/zoom-out";
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Toggle } from "$lib/components/ui/toggle/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import type { FadeAlgorithm } from "$lib/urlState.ts";
  import type { ZoomSpec } from "$lib/model.ts";
  import { isVideoUrl } from "$lib/workbench.ts";
  import MediaCompareStage, { type CompareStageView } from "./MediaCompareStage.svelte";

  interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    subtitle?: string;
    beforeSrc?: string;
    afterSrc?: string;
    vanillaSrc?: string;
    beforeLabel?: string;
    afterLabel?: string;
    vanillaLabel?: string;
    clipSrc?: string;
    posterSrc?: string;
    vanillaPosterSrc?: string;
    beforeVideoSrc?: string;
    afterVideoSrc?: string;
    vanillaVideoSrc?: string;
    loopImageSrc?: string;
    zoom?: ZoomSpec;
    vanillaCrop?: ZoomSpec;
    hasAudio?: boolean;
    audioNote?: string;
    initialView?: CompareStageView;
    fadeAlgo?: FadeAlgorithm;
    fadePos?: number;
    onFadeChange?: (patch: { fadeAlgo?: FadeAlgorithm; fadePos?: number }) => void;
    initialSplit?: number;
    pixel?: boolean;
    onPixelChange?: (px: boolean) => void;
    initialTime?: number | null;
  }

  let {
    open,
    onOpenChange,
    title,
    subtitle,
    beforeSrc,
    afterSrc,
    vanillaSrc,
    beforeLabel = "Before",
    afterLabel = "After",
    vanillaLabel,
    clipSrc,
    posterSrc,
    vanillaPosterSrc,
    beforeVideoSrc,
    afterVideoSrc,
    vanillaVideoSrc,
    loopImageSrc,
    zoom,
    vanillaCrop,
    hasAudio = false,
    audioNote,
    initialView = "wipe",
    fadeAlgo,
    fadePos,
    onFadeChange,
    initialSplit = 50,
    pixel = false,
    onPixelChange,
    initialTime = null,
  }: Props = $props();

  const isVideo = $derived(Boolean((beforeVideoSrc && afterVideoSrc) || isVideoUrl(clipSrc)));
  let stageView = $state<CompareStageView>(untrack(() => initialView));
  let split = $state(untrack(() => initialSplit));
  let panzoomMode = $state(false);
  let zoomScale = $state(1);

  let panAEl = $state<HTMLDivElement | null>(null);
  let panBEl = $state<HTMLDivElement | null>(null);
  let pzA: PanzoomObject | null = null;
  let pzB: PanzoomObject | null = null;
  let syncingPan = false;

  $effect(() => {
    if (open) {
      stageView = initialView;
      split = initialSplit;
      panzoomMode = false;
      zoomScale = 1;
    }
  });

  // Wire synced dual-pane @panzoom/panzoom when panzoomMode is enabled on stills
  $effect(() => {
    if (!open || !panzoomMode || isVideo || !panAEl) return;
    const elA = panAEl;
    const elB = panBEl;

    pzA = Panzoom(elA, { maxScale: 12, minScale: 0.5, step: 0.35 });
    const onWheelA = (e: WheelEvent) => {
      e.preventDefault();
      pzA?.zoomWithWheel(e);
    };
    const onChangeA = () => {
      if (!pzA) return;
      zoomScale = Number(pzA.getScale().toFixed(2));
      if (syncingPan || !pzB) return;
      syncingPan = true;
      const pan = pzA.getPan();
      pzB.zoom(pzA.getScale(), { animate: false });
      pzB.pan(pan.x, pan.y, { animate: false });
      syncingPan = false;
    };
    elA.parentElement?.addEventListener("wheel", onWheelA, { passive: false });
    elA.addEventListener("panzoomchange", onChangeA);

    let onWheelB: ((e: WheelEvent) => void) | null = null;
    let onChangeB: (() => void) | null = null;
    if (elB) {
      pzB = Panzoom(elB, { maxScale: 12, minScale: 0.5, step: 0.35 });
      onWheelB = (e: WheelEvent) => {
        e.preventDefault();
        pzB?.zoomWithWheel(e);
      };
      onChangeB = () => {
        if (!pzB || syncingPan || !pzA) return;
        syncingPan = true;
        const pan = pzB.getPan();
        zoomScale = Number(pzB.getScale().toFixed(2));
        pzA.zoom(pzB.getScale(), { animate: false });
        pzA.pan(pan.x, pan.y, { animate: false });
        syncingPan = false;
      };
      elB.parentElement?.addEventListener("wheel", onWheelB, { passive: false });
      elB.addEventListener("panzoomchange", onChangeB);
    }

    return () => {
      elA.parentElement?.removeEventListener("wheel", onWheelA);
      elA.removeEventListener("panzoomchange", onChangeA);
      pzA?.destroy();
      pzA = null;
      if (elB && onWheelB && onChangeB) {
        elB.parentElement?.removeEventListener("wheel", onWheelB);
        elB.removeEventListener("panzoomchange", onChangeB);
      }
      pzB?.destroy();
      pzB = null;
    };
  });
</script>

<Dialog.Root {open} {onOpenChange}>
  <Dialog.Content
    class="flex h-[94vh] max-h-[94vh] w-[96vw] max-w-[96vw] flex-col gap-2 overflow-hidden p-3 sm:max-w-[96vw]"
  >
    <Dialog.Header class="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pr-8">
      <div class="min-w-0">
        <Dialog.Title class="truncate text-sm font-semibold">{title}</Dialog.Title>
        {#if subtitle}
          <Dialog.Description class="truncate text-xs">{subtitle}</Dialog.Description>
        {/if}
      </div>

      {#if !isVideo && beforeSrc && afterSrc}
        <div class="flex items-center gap-1.5">
          <ToggleGroup.Root
            type="single"
            value={panzoomMode ? "panzoom" : "compare"}
            onValueChange={(v) => {
              if (v === "panzoom") panzoomMode = true;
              else if (v === "compare") panzoomMode = false;
            }}
            variant="outline"
            size="sm"
          >
            <ToggleGroup.Item value="compare" class="h-6.5 px-2 text-xs">Compare</ToggleGroup.Item>
            <ToggleGroup.Item value="panzoom" class="h-6.5 px-2 text-xs">Synced Pan/Zoom</ToggleGroup.Item>
          </ToggleGroup.Root>

          {#if panzoomMode}
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => pzA?.zoomOut()}
              aria-label="Zoom out"
            >
              <ZoomOutIcon class="size-3.5" />
            </Button>
            <span class="min-w-11 text-center font-mono text-xs">{Math.round(zoomScale * 100)}%</span>
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => pzA?.zoomIn()}
              aria-label="Zoom in"
            >
              <ZoomInIcon class="size-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon-xs"
              onclick={() => {
                pzA?.reset();
                pzB?.reset();
              }}
              aria-label="Reset zoom"
            >
              <RotateCcwIcon class="size-3.5" />
            </Button>
          {/if}

          {#if onPixelChange}
            <Toggle
              size="sm"
              variant="outline"
              pressed={pixel}
              onPressedChange={onPixelChange}
              class="h-6.5 px-2 font-mono text-xs"
            >
              1:1
            </Toggle>
          {/if}
        </div>
      {/if}
    </Dialog.Header>

    <div class="flex min-h-0 flex-1 flex-col">
      {#if panzoomMode && !isVideo && beforeSrc && afterSrc}
        <div class="grid min-h-0 flex-1 grid-cols-1 gap-2 md:grid-cols-2">
          <div class="relative flex min-h-0 items-center justify-center overflow-hidden rounded-lg border bg-canvas">
            <div bind:this={panAEl} class="cursor-grab active:cursor-grabbing">
              <img
                crossorigin="anonymous"
                src={beforeSrc}
                alt={`${title} ${beforeLabel}`}
                draggable="false"
                class={`max-h-[78vh] w-auto object-contain ${pixel ? "pixel-crisp" : ""}`}
              />
            </div>
            <span class="pointer-events-none absolute top-2.5 left-2.5 rounded bg-black/75 px-2 py-0.5 font-mono text-xs text-white">
              {beforeLabel}
            </span>
          </div>

          <div class="relative flex min-h-0 items-center justify-center overflow-hidden rounded-lg border bg-canvas">
            <div bind:this={panBEl} class="cursor-grab active:cursor-grabbing">
              <img
                crossorigin="anonymous"
                src={afterSrc}
                alt={`${title} ${afterLabel}`}
                draggable="false"
                class={`max-h-[78vh] w-auto object-contain ${pixel ? "pixel-crisp" : ""}`}
              />
            </div>
            <span class="pointer-events-none absolute top-2.5 right-2.5 rounded bg-primary/90 px-2 py-0.5 font-mono text-xs font-semibold text-primary-foreground">
              {afterLabel}
            </span>
          </div>
        </div>
      {:else}
        <MediaCompareStage
          {title}
          {subtitle}
          {beforeSrc}
          {afterSrc}
          {vanillaSrc}
          {beforeLabel}
          {afterLabel}
          {vanillaLabel}
          {clipSrc}
          {posterSrc}
          {vanillaPosterSrc}
          {beforeVideoSrc}
          {afterVideoSrc}
          {vanillaVideoSrc}
          {loopImageSrc}
          {zoom}
          {vanillaCrop}
          {hasAudio}
          {audioNote}
          view={stageView}
          {fadeAlgo}
          {fadePos}
          {onFadeChange}
          onViewChange={(v) => (stageView = v)}
          {split}
          onSplitChange={(s) => (split = s)}
          {pixel}
          {onPixelChange}
          {initialTime}
          hideHeader={true}
        />
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
