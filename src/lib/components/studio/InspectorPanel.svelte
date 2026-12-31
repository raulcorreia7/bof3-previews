<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import Grid3x3Icon from "@lucide/svelte/icons/grid-3x3";
  import ImageIcon from "@lucide/svelte/icons/image";
  import Link2Icon from "@lucide/svelte/icons/link-2";
  import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
  import MessageSquareIcon from "@lucide/svelte/icons/message-square";
  import PlayIcon from "@lucide/svelte/icons/play";
  import TagIcon from "@lucide/svelte/icons/tag";
  import TerminalIcon from "@lucide/svelte/icons/terminal";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { copyToClipboard } from "$lib/clipboard.ts";
  import { copyActiveSplitImage, downloadActiveSplitImage } from "$lib/exportComposite.ts";
  import {
    getProjectLabel,
    type MatrixDataset,
    type MatrixScene,
    type PreviewCategory,
    type PreviewTrack,
    type ProjectId,
    type ShortItem,
    type SpellItem,
  } from "$lib/model.ts";
  import type { ReproSnippet } from "$lib/repro.ts";
  import { buildCanonicalMediaUrl, buildDiscordSnippet, SITE_BASE_URL } from "$lib/share.ts";
  import { type AppView, buildCanonicalShareUrl, type UrlState } from "$lib/urlState.ts";
  import {
    cleanDisplayTitle,
    deriveTrackMilestone,
    formatAspectRatio,
    formatDuration,
    parseResolution,
    type TrackAssetItem,
  } from "$lib/workbench.ts";
  import type { StageMediaInfo } from "./MediaCompareStage.svelte";

  interface Props {
    project: ProjectId;
    view: AppView;
    urlState: UrlState;
    track?: PreviewTrack | null;
    trackShorts?: ShortItem[];
    asset?: TrackAssetItem | null;
    dataset?: MatrixDataset | null;
    matrixScene?: MatrixScene | null;
    comparePairLabel?: string;
    matrixAfterSrc?: string;
    spell?: SpellItem | null;
    mediaInfo?: StageMediaInfo | null;
    repro?: ReproSnippet | null;
    liveMode?: boolean;
    onRenderLive?: () => void;
    onOpenLightbox: () => void;
    onSelectDomain?: (cat: PreviewCategory) => void;
    onSelectPr?: (prNum: string) => void;
    onOpenLinkedMatrix?: (rel: NonNullable<ShortItem["relatedMatrix"]>) => void;
  }

  let {
    project,
    view,
    urlState,
    track = null,
    trackShorts = [],
    asset = null,
    dataset = null,
    matrixScene = null,
    comparePairLabel,
    matrixAfterSrc,
    spell = null,
    mediaInfo = null,
    repro = null,
    liveMode = false,
    onRenderLive,
    onOpenLightbox,
    onSelectDomain,
    onSelectPr,
    onOpenLinkedMatrix,
  }: Props = $props();

  let copiedKey = $state<string | null>(null);
  let copyTimer: number | undefined;
  let RunInGameComp = $state<typeof import("./RunInGamePopover.svelte").default | null>(null);
  let activeRepro = $state<ReproSnippet | null>(null);
  let openRunInGameOnLoad = $state(false);
  let runInGameImport: Promise<typeof import("./RunInGamePopover.svelte")> | null = null;
  let reproModImport: Promise<typeof import("$lib/repro.ts")> | null = null;

  // Warm module chunks on hover/focus without swapping DOM or unmounting the focused button
  function preloadRunInGame() {
    runInGameImport ??= import("./RunInGamePopover.svelte");
    if (!repro) reproModImport ??= import("$lib/repro.ts");
  }

  async function computeActiveRepro() {
    if (repro) {
      activeRepro = repro;
      return;
    }
    const reproMod = await (reproModImport ??= import("$lib/repro.ts"));
    if (view === "spells" && spell) activeRepro = reproMod.buildSpellRepro(spell, project);
    else if (view === "matrix" && dataset && matrixScene) {
      activeRepro = reproMod.buildMatrixRepro(
        dataset,
        matrixScene,
        urlState.b ?? dataset.defaultB,
        urlState.scale ?? dataset.scales[0] ?? "1x",
      );
    } else if (track) {
      activeRepro = reproMod.buildTrackRepro(track, asset?.entry);
    }
  }

  async function activateRunInGame() {
    openRunInGameOnLoad = true;
    preloadRunInGame();
    const [mod] = await Promise.all([runInGameImport!, computeActiveRepro()]);
    RunInGameComp = mod.default;
  }

  $effect(() => {
    void track?.id;
    void asset?.key;
    void matrixScene?.id;
    void spell?.id;
    if (repro) {
      activeRepro = repro;
    } else if (RunInGameComp) {
      void computeActiveRepro();
    } else {
      activeRepro = null;
    }
  });

  async function handleCopySplit() {
    await copyActiveSplitImage();
  }

  async function handleDownloadSplit() {
    await downloadActiveSplitImage();
  }

  async function triggerCopy(key: string, text: string, msg: string) {
    const ok = await copyToClipboard(text, msg);
    if (!ok) return;
    copiedKey = key;
    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      if (copiedKey === key) copiedKey = null;
    }, 1500);
  }

  const milestone = $derived(track ? deriveTrackMilestone(track, trackShorts) : null);

  const heading = $derived.by(() => {
    if (view === "spells" && spell) return spell.name;
    if (view === "matrix" && dataset) return matrixScene?.label ?? dataset.title;
    if (asset) return asset.title;
    if (track) return cleanDisplayTitle(track.title);
    return getProjectLabel(project);
  });

  const resolvedDims = $derived.by(() => {
    if (mediaInfo?.width && mediaInfo?.height) {
      return { width: mediaInfo.width, height: mediaInfo.height };
    }
    return parseResolution(mediaInfo?.resolution ?? asset?.resolution);
  });

  const aspectText = $derived(
    resolvedDims ? formatAspectRatio(resolvedDims.width, resolvedDims.height) : null,
  );

  const directMediaPath = $derived.by(() => {
    if (view === "spells" && spell) return spell.mp4Src ?? spell.gifSrc ?? spell.afterSrc;
    if (view === "matrix") return matrixAfterSrc;
    if (asset) {
      return (
        asset.shortItem?.afterVideoSrc ??
        asset.entry?.afterVideoSrc ??
        asset.shortItem?.videoSrc ??
        asset.entry?.clipSrc ??
        asset.entry?.pairs[0]?.afterSrc ??
        asset.thumbSrc
      );
    }
    return undefined;
  });

  const entryMetrics = $derived(view === "compare" ? (asset?.entry?.metrics ?? []) : []);
  const entrySettings = $derived(view === "compare" ? (asset?.entry?.settings ?? []) : []);
</script>

<aside class="studio-scroll flex h-full min-h-0 flex-col gap-3 overflow-y-auto bg-card p-3 text-xs">
  <!-- Header & Badges -->
  <div class="space-y-1.5">
    <div class="flex items-start justify-between gap-2">
      <h2 class="text-[13px] font-semibold leading-snug text-foreground">{heading}</h2>
      <Button
        variant="ghost"
        size="icon-xs"
        onclick={onOpenLightbox}
        title="Inspect fullscreen"
        aria-label="Inspect fullscreen"
      >
        <Maximize2Icon class="size-3.5" />
      </Button>
    </div>

    <div class="flex flex-wrap items-center gap-1">
      <Badge variant="outline" class="text-[10px]">{getProjectLabel(project)}</Badge>
      {#if track && view === "compare"}
        <button
          type="button"
          onclick={() => onSelectDomain?.(track.category)}
          class="cursor-pointer"
        >
          <Badge variant="secondary" class="text-[10px] hover:bg-accent">
            {track.category}
          </Badge>
        </button>
      {/if}
      {#if view === "compare" && milestone?.release}
        <Badge variant="secondary" class="gap-1 font-mono text-[10px]">
          <TagIcon class="size-2.5" />
          {milestone.release}
        </Badge>
      {/if}
      {#if view === "compare" && milestone?.isPr && milestone.prNum}
        <div class="inline-flex items-center gap-0.5">
          <button
            type="button"
            onclick={() => onSelectPr?.(milestone.prNum!)}
            class="cursor-pointer"
            title="Filter Explorer to this PR"
          >
            <Badge variant="default" class="gap-1 font-mono text-[10px]">
              <GitPullRequestIcon class="size-2.5" />
              {milestone.label}
            </Badge>
          </button>
          {#if milestone.prUrl}
            <a
              href={milestone.prUrl}
              target="_blank"
              rel="noreferrer"
              class="rounded p-0.5 text-muted-foreground hover:text-primary"
              title={`Open ${milestone.label} on GitHub`}
              aria-label={`Open ${milestone.label} on GitHub`}
            >
              <ExternalLinkIcon class="size-3" />
            </a>
          {/if}
        </div>
      {/if}
    </div>

    {#if track?.summary && view === "compare"}
      <p class="leading-relaxed text-muted-foreground">{track.summary}</p>
    {:else if dataset?.summary && view === "matrix"}
      <p class="leading-relaxed text-muted-foreground">{dataset.summary}</p>
    {:else if spell && view === "spells"}
      <p class="leading-relaxed text-muted-foreground">{spell.finding}</p>
    {/if}
  </div>

  <div class="h-px bg-border"></div>

  <!-- Media Telemetry -->
  <div class="space-y-1.5">
    <div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
      Telemetry
    </div>
    <div class="grid grid-cols-2 gap-1.5">
      {#if resolvedDims}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Resolution</div>
          <div class="font-mono text-[11px] font-medium text-foreground">
            {resolvedDims.width}x{resolvedDims.height}
          </div>
        </div>
      {/if}
      {#if aspectText}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Aspect</div>
          <div class="font-mono text-[11px] font-medium text-foreground">{aspectText}</div>
        </div>
      {/if}
      {#if mediaInfo?.duration}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Duration</div>
          <div class="font-mono text-[11px] font-medium text-foreground">
            {formatDuration(mediaInfo.duration)}
          </div>
        </div>
      {/if}
      {#if mediaInfo?.isMotion}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Audio</div>
          <div class="truncate font-mono text-[11px] font-medium text-foreground">
            {mediaInfo.hasAudio ? "Engine AAC" : "Silent"}
          </div>
        </div>
      {/if}
      {#if comparePairLabel}
        <div class="col-span-2 rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Comparison Pair</div>
          <div class="truncate font-medium text-foreground">{comparePairLabel}</div>
        </div>
      {/if}
      {#if view === "spells" && spell}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Element</div>
          <div class="font-mono text-[11px] font-medium text-foreground">{spell.element}</div>
        </div>
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Family</div>
          <div class="truncate font-mono text-[11px] font-medium text-foreground">{spell.family}</div>
        </div>
        {#if spell.vblank !== undefined}
          <div class="rounded-md border bg-background/60 px-2 py-1.5">
            <div class="text-[10px] text-muted-foreground">VBlank</div>
            <div class="font-mono text-[11px] font-medium text-foreground">
              {spell.vblank.toLocaleString("en-US")}
            </div>
          </div>
        {/if}
        {#if spell.changedPx !== undefined}
          <div class="rounded-md border bg-background/60 px-2 py-1.5">
            <div class="text-[10px] text-muted-foreground">Changed px</div>
            <div class="font-mono text-[11px] font-medium text-foreground">
              {spell.changedPx.toLocaleString("en-US")}
            </div>
          </div>
        {/if}
      {/if}
      {#if view === "matrix" && dataset}
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Dataset</div>
          <div class="truncate font-mono text-[11px] font-medium text-foreground">{dataset.id}</div>
        </div>
        <div class="rounded-md border bg-background/60 px-2 py-1.5">
          <div class="text-[10px] text-muted-foreground">Scale</div>
          <div class="font-mono text-[11px] font-medium text-foreground">
            {urlState.scale ?? dataset.scales[0] ?? "1x"}
          </div>
        </div>
      {/if}
      {#if mediaInfo?.isPairedVideo}
        <div class="col-span-2 rounded-md border border-primary/30 bg-primary/10 px-2 py-1.5 text-[11px] text-primary">
          Lockstep dual-stream A/B sync active
        </div>
      {/if}
    </div>
  </div>

  <!-- Manifest Metrics & Settings -->
  {#if entryMetrics.length > 0}
    <div class="h-px bg-border"></div>
    <div class="space-y-1.5">
      <div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        QA Metrics
      </div>
      <dl class="space-y-1">
        {#each entryMetrics as m (m.key)}
          <div class="flex items-baseline justify-between gap-2 rounded bg-background/50 px-2 py-1">
            <dt class="truncate text-[11px] text-muted-foreground">{m.label}</dt>
            <dd class="shrink-0 font-mono text-[11px] font-medium text-foreground">{m.value}</dd>
          </div>
        {/each}
      </dl>
    </div>
  {/if}

  {#if entrySettings.length > 0}
    <div class="h-px bg-border"></div>
    <div class="space-y-1.5">
      <div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        Capture Settings
      </div>
      <dl class="space-y-1">
        {#each entrySettings as s (s.key)}
          <div class="flex items-baseline justify-between gap-2 rounded bg-background/50 px-2 py-1">
            <dt class="truncate text-[11px] text-muted-foreground">{s.label}</dt>
            <dd class="shrink-0 font-mono text-[11px] text-foreground">{s.value}</dd>
          </div>
        {/each}
      </dl>
    </div>
  {/if}

  <!-- Repro & Actions -->
  <div class="h-px bg-border"></div>
  <div class="space-y-1.5">
    <div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
      Actions
    </div>

    {#if RunInGameComp && activeRepro}
      <RunInGameComp repro={activeRepro} {onRenderLive} initialOpen={openRunInGameOnLoad} />
    {:else if track || matrixScene || spell}
      <Button
        variant="outline"
        size="sm"
        class="h-7.5 w-full justify-center gap-1.5 text-xs"
        onpointerenter={preloadRunInGame}
        onfocus={preloadRunInGame}
        onclick={() => void activateRunInGame()}
      >
        <TerminalIcon class="size-3.5" />
        <span>Run in Game</span>
      </Button>
    {/if}

    {#if track?.discussion}
      <Button
        variant="outline"
        size="sm"
        class="h-7.5 w-full gap-1.5 text-xs"
        href={track.discussion}
        target="_blank"
        rel="noreferrer"
      >
        <MessageSquareIcon class="size-3.5" />
        <span>Discuss this preview</span>
      </Button>
    {/if}

    {#if onRenderLive}
      <Button
        variant={liveMode ? "secondary" : "default"}
        size="sm"
        class="h-7.5 w-full gap-1.5 text-xs"
        onclick={onRenderLive}
      >
        <PlayIcon class="size-3.5" />
        <span>{liveMode ? "Back to Captured Media" : "Play Live in Engine"}</span>
      </Button>
    {/if}

    {#if asset?.shortItem?.relatedMatrix && onOpenLinkedMatrix}
      <Button
        variant="outline"
        size="sm"
        class="h-7.5 w-full gap-1.5 text-xs"
        onclick={() => onOpenLinkedMatrix(asset.shortItem!.relatedMatrix!)}
      >
        <Grid3x3Icon class="size-3.5" />
        <span>Open Linked Matrix</span>
      </Button>
    {/if}

    <div class="grid grid-cols-2 gap-1.5">
      <Button
        variant="outline"
        size="xs"
        class="h-7 gap-1 text-[11px]"
        onclick={() =>
          triggerCopy(
            "link",
            buildCanonicalShareUrl(SITE_BASE_URL, {
              ...urlState,
              track: track?.id ?? urlState.track,
            }),
            "Preview link copied",
          )}
      >
        {#if copiedKey === "link"}
          <CheckIcon class="size-3 text-emerald-400" />
        {:else}
          <Link2Icon class="size-3" />
        {/if}
        <span>Copy Link</span>
      </Button>

      <Button
        variant="outline"
        size="xs"
        class="h-7 gap-1 text-[11px]"
        onclick={() =>
          triggerCopy(
            "discord",
            buildDiscordSnippet(
              {
                title: heading,
                pr: track?.pr,
                trackId: track?.id,
                mp4Path: directMediaPath?.endsWith(".mp4") ? directMediaPath : undefined,
                imagePath: directMediaPath,
                urlState,
              },
              SITE_BASE_URL,
            ),
            "Discord snippet copied",
          )}
      >
        {#if copiedKey === "discord"}
          <CheckIcon class="size-3 text-emerald-400" />
        {:else}
          <MessageSquareIcon class="size-3" />
        {/if}
        <span>Discord</span>
      </Button>
    </div>

    <div class="grid grid-cols-2 gap-1.5">
      <Button
        variant="outline"
        size="xs"
        class="h-7 gap-1 text-[11px]"
        onclick={() => void handleCopySplit()}
        title="Copy current Wipe/Side-by-side frame as PNG for Discord"
      >
        <ImageIcon class="size-3" />
        <span>Copy Split</span>
      </Button>
      <Button
        variant="outline"
        size="xs"
        class="h-7 gap-1 text-[11px]"
        onclick={() => void handleDownloadSplit()}
        title="Download current Wipe/Side-by-side frame as PNG"
      >
        <DownloadIcon class="size-3" />
        <span>Save PNG</span>
      </Button>
    </div>

    {#if directMediaPath}
      <Button
        variant="ghost"
        size="xs"
        class="h-7 w-full justify-start gap-1.5 font-mono text-[11px] text-muted-foreground"
        onclick={() =>
          triggerCopy(
            "direct",
            buildCanonicalMediaUrl(directMediaPath),
            "Direct media URL copied",
          )}
      >
        {#if copiedKey === "direct"}
          <CheckIcon class="size-3 text-emerald-400" />
        {:else}
          <Link2Icon class="size-3" />
        {/if}
        <span class="truncate">Copy direct media URL</span>
      </Button>
    {/if}
  </div>

  <!-- Keyboard shortcuts reference -->
  <div class="h-px bg-border"></div>
  <div class="space-y-1 text-[11px] text-muted-foreground">
    <div class="font-semibold tracking-wide uppercase">Shortcuts</div>
    <div class="grid grid-cols-2 gap-x-2 gap-y-1">
      <span class="flex items-center justify-between"><span>Jump</span><Kbd>Ctrl K</Kbd></span>
      <span class="flex items-center justify-between"><span>Focus</span><Kbd>F</Kbd></span>
      <span class="flex items-center justify-between"><span>Explorer</span><Kbd>[</Kbd></span>
      <span class="flex items-center justify-between"><span>Inspector</span><Kbd>]</Kbd></span>
      <span class="flex items-center justify-between"><span>Blink A/B</span><Kbd>T</Kbd></span>
      <span class="flex items-center justify-between"><span>Pixel 1:1</span><Kbd>P</Kbd></span>
      <span class="flex items-center justify-between"><span>Play/Pause</span><Kbd>Space</Kbd></span>
      <span class="flex items-center justify-between"><span>Frame</span><Kbd>, .</Kbd></span>
    </div>
  </div>
</aside>
