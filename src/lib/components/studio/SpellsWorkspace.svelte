<script lang="ts">
  import AlertTriangleIcon from "@lucide/svelte/icons/alert-triangle";
  import CheckCircle2Icon from "@lucide/svelte/icons/check-circle-2";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import FilmIcon from "@lucide/svelte/icons/film";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import type { SpellItem, SpellsManifest } from "$lib/model.ts";
  import type { UrlState } from "$lib/urlState.ts";
  import LightboxDialog from "./LightboxDialog.svelte";
  import MediaCompareStage, {
    type CompareStageView,
    type StageMediaInfo,
  } from "./MediaCompareStage.svelte";

  interface Props {
    manifest: SpellsManifest | null;
    spell: SpellItem | null;
    urlState: UrlState;
    onUpdateUrl: (
      updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
      push?: boolean,
    ) => void;
    onOpenLinkedTrack?: (trackId: string, entryId?: string) => void;
    onMediaInfo?: (info: StageMediaInfo) => void;
    lightboxOpen?: boolean;
    onLightboxOpenChange?: (open: boolean) => void;
  }

  let {
    manifest,
    spell,
    urlState,
    onUpdateUrl,
    onOpenLinkedTrack,
    onMediaInfo,
    lightboxOpen = false,
    onLightboxOpenChange,
  }: Props = $props();

  let stageView = $state<CompareStageView>("wipe");
  let showMotion = $state(true);

  const hasPairedVideo = $derived(Boolean(spell?.beforeVideoSrc && spell?.afterVideoSrc));
  const hasMotionVideo = $derived(Boolean(hasPairedVideo || spell?.mp4Src));

  $effect(() => {
    void spell?.id;
    const paired = Boolean(spell?.beforeVideoSrc && spell?.afterVideoSrc);
    showMotion = Boolean(paired || spell?.mp4Src);
    if (paired) {
      if (!["wipe", "side", "blink", "before", "after"].includes(stageView)) {
        stageView = "wipe";
      }
    } else if (stageView === "loop" && !spell?.gifSrc) {
      stageView = "wipe";
    }
  });

  const checklistRows = $derived(
    spell
      ? [
          { key: "shadows", label: "Shadows preserved", ok: spell.checklist.shadowsPreserved },
          { key: "anchor", label: "Grounded anchor", ok: spell.checklist.groundedAnchor },
          { key: "stray", label: "No stray pixels", ok: spell.checklist.noStrayPixels },
          { key: "parity", label: "Vanilla parity", ok: spell.checklist.vanillaParity },
        ]
      : [],
  );
</script>

<div class="studio-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-2.5 sm:p-3">
  {#if !manifest || !spell}
    <div class="flex flex-1 items-center justify-center rounded-xl border bg-card/60 p-8 text-xs text-muted-foreground">
      Loading spell audit catalog...
    </div>
  {:else}
    <!-- Spell Header Bar -->
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/85 px-3 py-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <SparklesIcon class="size-4 text-muted-foreground" />
        <span class="text-xs font-semibold text-foreground">
          {#if spell.abilityId !== null}
            <span class="mr-1 font-mono text-muted-foreground">
              {String(spell.abilityId).padStart(3, "0")}
            </span>
          {/if}
          {spell.name}
        </span>
        <Badge variant="outline" class="text-[10px]">{spell.element}</Badge>
        <Badge variant="secondary" class="text-[10px]">{spell.family}</Badge>
        <Badge
          variant={spell.status === "Fixed" ? "default" : "secondary"}
          class="text-[10px]"
        >
          {spell.status}
        </Badge>
        {#if spell.vblank !== undefined}
          <span class="font-mono text-[10px] text-muted-foreground">
            vblank {spell.vblank.toLocaleString("en-US")}
          </span>
        {/if}
      </div>

      <div class="flex items-center gap-1.5">
        {#if hasMotionVideo}
          <Button
            variant={showMotion ? "secondary" : "outline"}
            size="xs"
            data-testid="spell-media-toggle"
            class="h-6.5 gap-1 text-[11px]"
            onclick={() => (showMotion = !showMotion)}
          >
            <FilmIcon class="size-3" />
            <span>{showMotion ? "Peak Still" : "Video"}</span>
          </Button>
        {:else if spell.gifSrc}
          <Button
            variant={stageView === "loop" ? "secondary" : "outline"}
            size="xs"
            data-testid="spell-media-toggle"
            class="h-6.5 gap-1 text-[11px]"
            onclick={() => (stageView = stageView === "loop" ? "wipe" : "loop")}
          >
            <FilmIcon class="size-3" />
            <span>{stageView === "loop" ? "Peak Still" : "Animated Loop"}</span>
          </Button>
        {/if}
        {#if spell.trackId && onOpenLinkedTrack}
          <Button
            variant="outline"
            size="xs"
            class="h-6.5 gap-1 text-[11px]"
            onclick={() => onOpenLinkedTrack(spell.trackId!, spell.entryId)}
          >
            <ExternalLinkIcon class="size-3" />
            <span>View Track</span>
          </Button>
        {/if}
      </div>
    </div>

    <!-- Main Stage -->
    <MediaCompareStage
      title={spell.name}
      subtitle={`${spell.element} / ${spell.family}`}
      beforeSrc={showMotion ? undefined : spell.beforeSrc}
      afterSrc={showMotion ? undefined : spell.afterSrc}
      vanillaSrc={showMotion ? undefined : spell.vanillaSrc}
      beforeLabel={spell.beforeLabel ?? "Vanilla"}
      afterLabel={spell.afterLabel ?? "Modern VFX"}
      vanillaLabel={spell.vanillaLabel}
      beforeVideoSrc={showMotion ? spell.beforeVideoSrc : undefined}
      afterVideoSrc={showMotion ? spell.afterVideoSrc : undefined}
      vanillaVideoSrc={showMotion ? spell.vanillaVideoSrc : undefined}
      clipSrc={showMotion && !hasPairedVideo ? spell.mp4Src : undefined}
      posterSrc={spell.afterSrc}
      vanillaPosterSrc={spell.vanillaPosterSrc}
      vanillaCrop={showMotion ? undefined : spell.vanillaCrop}
      loopImageSrc={showMotion ? undefined : spell.gifSrc}
      hasAudio={showMotion ? spell.hasAudio : false}
      audioNote={showMotion ? spell.audioNote : undefined}
      view={showMotion ? (hasPairedVideo ? stageView : "after") : stageView}
      onViewChange={(v) => {
        stageView = v;
      }}
      split={urlState.split}
      onSplitChange={(s) => onUpdateUrl({ split: s })}
      pixel={urlState.pixel}
      onPixelChange={(px) => onUpdateUrl({ pixel: px })}
      onExpand={() => onLightboxOpenChange?.(true)}
      {onMediaInfo}
    />

    <!-- QA Audit Checklist & Honest Finding -->
    <div class="grid shrink-0 grid-cols-1 gap-2 lg:grid-cols-12">
      <div class="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card/80 p-2.5 lg:col-span-5">
        {#each checklistRows as row (row.key)}
          <div class="inline-flex items-center gap-1.5 rounded-md border bg-background/60 px-2 py-1 text-[11px]">
            {#if row.ok}
              <CheckCircle2Icon class="size-3.5 text-muted-foreground" />
            {:else}
              <AlertTriangleIcon class="size-3.5 text-muted-foreground" />
            {/if}
            <span>{row.label}</span>
          </div>
        {/each}
      </div>

      <Alert.Root class="py-2.5 lg:col-span-7">
        <Alert.Title class="text-xs font-semibold">Empirical Audit Finding</Alert.Title>
        <Alert.Description class="text-xs text-muted-foreground">
          {spell.finding}
        </Alert.Description>
      </Alert.Root>
    </div>

    <LightboxDialog
      open={lightboxOpen}
      onOpenChange={(o) => onLightboxOpenChange?.(o)}
      title={spell.name}
      subtitle={`${spell.element} / ${spell.family}`}
      beforeSrc={showMotion ? undefined : spell.beforeSrc}
      afterSrc={showMotion ? undefined : spell.afterSrc}
      vanillaSrc={showMotion ? undefined : spell.vanillaSrc}
      beforeLabel={spell.beforeLabel ?? "Vanilla"}
      afterLabel={spell.afterLabel ?? "Modern VFX"}
      vanillaLabel={spell.vanillaLabel}
      beforeVideoSrc={showMotion ? spell.beforeVideoSrc : undefined}
      afterVideoSrc={showMotion ? spell.afterVideoSrc : undefined}
      vanillaVideoSrc={showMotion ? spell.vanillaVideoSrc : undefined}
      clipSrc={showMotion && !hasPairedVideo ? spell.mp4Src : undefined}
      posterSrc={spell.afterSrc}
      vanillaPosterSrc={spell.vanillaPosterSrc}
      vanillaCrop={showMotion ? undefined : spell.vanillaCrop}
      loopImageSrc={showMotion ? undefined : spell.gifSrc}
      hasAudio={showMotion ? spell.hasAudio : false}
      audioNote={showMotion ? spell.audioNote : undefined}
      initialView={showMotion ? (hasPairedVideo ? stageView : "after") : stageView}
      initialSplit={urlState.split}
      pixel={urlState.pixel}
      onPixelChange={(px) => onUpdateUrl({ pixel: px })}
    />
  {/if}
</div>
