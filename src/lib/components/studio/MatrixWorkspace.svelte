<script lang="ts">
  import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
  import LayoutGridIcon from "@lucide/svelte/icons/layout-grid";
  import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Select from "$lib/components/ui/select/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import type { MatrixDataset, MatrixScene } from "$lib/model.ts";
  import type { MatrixLayout, UrlState } from "$lib/urlState.ts";
  import LightboxDialog from "./LightboxDialog.svelte";
  import MediaCompareStage, {
    type CompareStageView,
    type StageMediaInfo,
  } from "./MediaCompareStage.svelte";

  interface Props {
    dataset: MatrixDataset | null;
    scene: MatrixScene | null;
    permA: string;
    permB: string;
    scale: string;
    layout: MatrixLayout;
    multiPerms: string[];
    urlState: UrlState;
    onSelectPermA: (id: string) => void;
    onSelectPermB: (id: string) => void;
    onSwapPerms: () => void;
    onSelectScale: (scale: string) => void;
    onSelectLayout: (layout: MatrixLayout) => void;
    onToggleMultiPerm: (id: string) => void;
    onUpdateUrl: (
      updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
      push?: boolean,
    ) => void;
    onMediaInfo?: (info: StageMediaInfo) => void;
    lightboxOpen?: boolean;
    onLightboxOpenChange?: (open: boolean) => void;
  }

  let {
    dataset,
    scene,
    permA,
    permB,
    scale,
    layout,
    multiPerms,
    urlState,
    onSelectPermA,
    onSelectPermB,
    onSwapPerms,
    onSelectScale,
    onSelectLayout,
    onToggleMultiPerm,
    onUpdateUrl,
    onMediaInfo,
    lightboxOpen = false,
    onLightboxOpenChange,
  }: Props = $props();

  let stageView = $state<CompareStageView>("wipe");

  const isAspectRatio = $derived(dataset?.compareKind === "aspect-ratio");

  // Default aspect-ratio matrix to side-by-side so frames never stretch
  $effect(() => {
    if (isAspectRatio && stageView === "wipe") {
      stageView = "side";
    }
  });

  const scaleMap = $derived(scene?.scales[scale] ?? Object.values(scene?.scales ?? {})[0] ?? {});
  const beforeSrc = $derived(scaleMap[permA]);
  const afterSrc = $derived(scaleMap[permB]);
  const beforeLabel = $derived(
    dataset?.permutations.find((p) => p.id === permA)?.label ?? permA,
  );
  const afterLabel = $derived(
    dataset?.permutations.find((p) => p.id === permB)?.label ?? permB,
  );

  const activeMulti = $derived(
    multiPerms.length > 0 ? multiPerms : (dataset?.defaultMulti ?? []),
  );
</script>

<div class="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 sm:p-3">
  {#if !dataset || !scene}
    <div class="flex flex-1 items-center justify-center rounded-xl border bg-card/60 p-8 text-xs text-muted-foreground">
      Loading comparison matrix...
    </div>
  {:else}
    <!-- Matrix Control Bar -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/85 px-3 py-2">
      <div class="flex flex-wrap items-center gap-2">
        <ToggleGroup.Root
          type="single"
          value={layout}
          onValueChange={(v) => {
            if (v === "slider" || v === "grid") onSelectLayout(v);
          }}
          variant="outline"
          size="sm"
        >
          <ToggleGroup.Item value="slider" class="h-7 gap-1 px-2 text-xs">
            <SlidersHorizontalIcon class="size-3.5" />
            <span>Compare</span>
          </ToggleGroup.Item>
          <ToggleGroup.Item value="grid" class="h-7 gap-1 px-2 text-xs">
            <LayoutGridIcon class="size-3.5" />
            <span>Multi-Grid</span>
          </ToggleGroup.Item>
        </ToggleGroup.Root>

        {#if layout === "slider"}
          <div class="flex items-center gap-1.5">
            <Select.Root
              type="single"
              value={permA}
              onValueChange={(v) => {
                if (v) onSelectPermA(v);
              }}
            >
              <Select.Trigger class="h-7 min-w-28 bg-background text-xs">
                <span class="truncate">{beforeLabel}</span>
              </Select.Trigger>
              <Select.Content>
                {#each dataset.permutations as perm (perm.id)}
                  <Select.Item value={perm.id} label={perm.label} class="text-xs">
                    {perm.label}
                  </Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>

            <Button
              variant="ghost"
              size="icon-xs"
              onclick={onSwapPerms}
              aria-label="Swap A and B"
              title="Swap A / B"
            >
              <ArrowLeftRightIcon class="size-3.5" />
            </Button>

            <Select.Root
              type="single"
              value={permB}
              onValueChange={(v) => {
                if (v) onSelectPermB(v);
              }}
            >
              <Select.Trigger class="h-7 min-w-28 bg-background text-xs">
                <span class="truncate">{afterLabel}</span>
              </Select.Trigger>
              <Select.Content>
                {#each dataset.permutations as perm (perm.id)}
                  <Select.Item value={perm.id} label={perm.label} class="text-xs">
                    {perm.label}
                  </Select.Item>
                {/each}
              </Select.Content>
            </Select.Root>
          </div>
        {:else}
          <div class="flex flex-wrap items-center gap-1">
            {#each dataset.permutations as perm (perm.id)}
              <Button
                variant={activeMulti.includes(perm.id) ? "secondary" : "outline"}
                size="xs"
                class="h-6.5 text-[11px]"
                onclick={() => onToggleMultiPerm(perm.id)}
              >
                {perm.label}
              </Button>
            {/each}
          </div>
        {/if}
      </div>

      {#if dataset.scales.length > 1}
        <ToggleGroup.Root
          type="single"
          value={scale}
          onValueChange={(v) => {
            if (v) onSelectScale(v);
          }}
          variant="outline"
          size="sm"
        >
          {#each dataset.scales as sc (sc)}
            <ToggleGroup.Item value={sc} class="h-7 px-2 font-mono text-xs">
              {sc}
            </ToggleGroup.Item>
          {/each}
        </ToggleGroup.Root>
      {/if}
    </div>

    {#if layout === "grid"}
      <div class="studio-scroll grid flex-1 auto-rows-max content-start grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2">
        {#each activeMulti as permId (permId)}
          {#if scaleMap[permId]}
            <Card.Root class="gap-0 overflow-hidden py-0">
              <div class="relative flex items-center justify-center bg-canvas p-2">
                <img
                  crossorigin="anonymous"
                  src={scaleMap[permId]}
                  alt={`${scene.label} (${dataset.permutations.find((p) => p.id === permId)?.label ?? permId})`}
                  class={`max-h-[42vh] w-auto max-w-full object-contain ${
                    urlState.pixel ? "pixel-crisp" : ""
                  }`}
                />
                <Badge variant="secondary" class="absolute top-2 left-2 font-mono text-[10px]">
                  {dataset.permutations.find((p) => p.id === permId)?.label ?? permId}
                </Badge>
              </div>
            </Card.Root>
          {/if}
        {/each}
      </div>
    {:else}
      <MediaCompareStage
        title={scene.label}
        subtitle={scene.subtitle ?? dataset.title}
        {beforeSrc}
        {afterSrc}
        {beforeLabel}
        {afterLabel}
        view={stageView}
        onViewChange={(v) => (stageView = v)}
        split={urlState.split}
        onSplitChange={(s) => onUpdateUrl({ split: s })}
        pixel={urlState.pixel}
        onPixelChange={(px) => onUpdateUrl({ pixel: px })}
        aspectRatioSafe={isAspectRatio}
        onExpand={() => onLightboxOpenChange?.(true)}
        {onMediaInfo}
      />
    {/if}

    <LightboxDialog
      open={lightboxOpen}
      onOpenChange={(o) => onLightboxOpenChange?.(o)}
      title={scene.label}
      subtitle={`${dataset.title} (${beforeLabel} vs ${afterLabel})`}
      {beforeSrc}
      {afterSrc}
      {beforeLabel}
      {afterLabel}
      initialView={stageView}
      initialSplit={urlState.split}
      pixel={urlState.pixel}
      onPixelChange={(px) => onUpdateUrl({ pixel: px })}
    />
  {/if}
</div>
