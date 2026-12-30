import {
  Columns2,
  Diff,
  ExternalLink,
  Film,
  FlipHorizontal2,
  GitPullRequest,
  Grid3x3,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Play,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from "lucide-solid";
import { Show } from "solid-js";
import type { CompareStageView, StageMediaInfo } from "./CompareStage.tsx";
import {
  type MatrixDataset,
  type MatrixScene,
  type PreviewCategory,
  type PreviewTrack,
  PROJECT_LABELS,
  type ProjectId,
  type ShortItem,
  type SpellItem,
} from "./model.ts";
import type { ReproSnippet } from "./repro.ts";
import { RunInGamePopover } from "./RunInGamePopover.tsx";
import { buildCanonicalMediaUrl, SITE_BASE_URL } from "./share.ts";
import { copyToClipboard } from "./toast.tsx";
import { type AppView, buildShareUrl, type UrlState } from "./urlState.ts";
import {
  cleanDisplayTitle,
  deriveTrackMilestone,
  formatAspectRatio,
  formatDuration,
  parseResolution,
  type TrackAssetItem,
} from "./workbench.ts";

export interface StudioInspectorProps {
  project: ProjectId;
  view: AppView;
  urlState: UrlState;
  // Compare context
  track?: PreviewTrack | null;
  trackShorts?: ShortItem[];
  asset?: TrackAssetItem | null;
  stageView?: CompareStageView;
  onStageViewChange?: (view: CompareStageView) => void;
  // Matrix context
  dataset?: MatrixDataset | null;
  matrixScene?: MatrixScene | null;
  comparePairLabel?: string;
  matrixAfterSrc?: string;
  matrixBeforeSrc?: string;
  // Spell context
  spell?: SpellItem | null;
  // Live measured media info from viewport
  mediaInfo?: StageMediaInfo | null;
  // Repro + actions
  repro?: ReproSnippet | null;
  liveMode?: boolean;
  onRenderLive?: () => void;
  onOpenLightbox: () => void;
  onSelectDomain?: (cat: PreviewCategory) => void;
  onSelectPr?: (prNum: string) => void;
  onOpenLinkedMatrix?: (rel: NonNullable<ShortItem["relatedMatrix"]>) => void;
  onCloseDrawer?: () => void;
}

export function StudioInspector(props: StudioInspectorProps) {
  const milestone = () =>
    props.track ? deriveTrackMilestone(props.track, props.trackShorts ?? []) : null;

  const heading = () => {
    if (props.view === "spells" && props.spell) return props.spell.name;
    if (props.view === "matrix" && props.dataset) {
      return props.matrixScene?.label ?? props.dataset.title;
    }
    if (props.asset) return props.asset.title;
    if (props.track) return cleanDisplayTitle(props.track.title);
    return PROJECT_LABELS[props.project];
  };

  const summary = () => {
    if (props.view === "spells" && props.spell) return props.spell.finding;
    if (props.view === "matrix" && props.dataset) return props.dataset.summary;
    return props.asset?.summary ?? props.track?.summary ?? "Engine-captured before and after preview.";
  };

  const domainLabel = () => {
    if (props.view === "spells") return "Spells & VFX";
    if (props.view === "matrix") return "Compare Matrix";
    return props.track?.category ?? "Visual Previews";
  };

  const resolvedDims = () => {
    if (props.mediaInfo && props.mediaInfo.width > 0 && props.mediaInfo.height > 0) {
      return { width: props.mediaInfo.width, height: props.mediaInfo.height };
    }
    return parseResolution(props.asset?.resolution);
  };

  const resolutionLabel = () => {
    const d = resolvedDims();
    if (d) return `${d.width} x ${d.height}`;
    return props.asset?.resolution ?? "Auto";
  };

  const aspectRatioLabel = () => {
    const d = resolvedDims();
    if (d) return formatAspectRatio(d.width, d.height);
    return "1:1 native";
  };

  const durationLabel = () => {
    const dur = props.mediaInfo?.duration ?? props.asset?.duration;
    if (dur && dur > 0) return formatDuration(dur);
    if (props.view === "spells" && props.spell?.gifSrc) return "Looping GIF";
    if (props.asset?.isStillPair || props.view === "matrix") return "Still pair";
    return "Still capture";
  };

  const audioLabel = () => {
    if (props.view === "compare" && props.asset?.isMotion && props.asset.hasAudio) {
      return "Engine audio";
    }
    return "Silent visual capture";
  };

  const mediaTypeBadge = () => {
    if (props.view === "spells") return props.spell?.gifSrc ? "Animated Spell Loop" : "Spell Still Pair";
    if (props.view === "matrix") {
      return props.dataset?.compareKind === "aspect-ratio" ? "Aspect Matrix" : "Compare Matrix";
    }
    if (props.asset?.isPairedMotion) return "Paired Motion Video";
    if (props.asset?.isMotion) return "Live Motion Clip";
    if (props.asset?.isStillPair) return "Before / After Stills";
    return "Comparison Board";
  };

  // Direct Discord-playable canonical URLs
  const afterMp4Src = () => {
    if (props.view === "spells") return props.spell?.mp4Src;
    if (props.view !== "compare" || !props.asset) return undefined;
    if (props.asset.kind === "short" && props.asset.shortItem) {
      return props.asset.shortItem.afterVideoSrc ?? props.asset.shortItem.videoSrc;
    }
    const e = props.asset.entry;
    if (!e) return undefined;
    if (e.afterVideoSrc) return e.afterVideoSrc;
    return e.clipSrc && /\.(mp4|webm|ogg)$/i.test(e.clipSrc) ? e.clipSrc : undefined;
  };

  const beforeMp4Src = () => {
    if (props.view !== "compare" || !props.asset) return undefined;
    if (props.asset.kind === "short") return props.asset.shortItem?.beforeVideoSrc;
    return props.asset.entry?.beforeVideoSrc;
  };

  const gifSrc = () => {
    if (props.view === "spells") return props.spell?.gifSrc;
    if (props.view !== "compare" || !props.asset) return undefined;
    return props.asset.shortItem?.gifSrc ?? props.asset.entry?.gifSrc;
  };

  const afterImgSrc = () => {
    if (props.view === "spells") return props.spell?.afterSrc;
    if (props.view === "matrix") return props.matrixAfterSrc;
    if (props.view !== "compare" || !props.asset?.entry) return undefined;
    const e = props.asset.entry;
    if (e.pairs[0]?.afterSrc) return e.pairs[0].afterSrc;
    if (e.clipSrc && !/\.(mp4|webm|ogg|gif)$/i.test(e.clipSrc)) return e.clipSrc;
    return undefined;
  };

  const beforeImgSrc = () => {
    if (props.view === "spells") return props.spell?.beforeSrc;
    if (props.view === "matrix") return props.matrixBeforeSrc;
    return props.asset?.entry?.pairs[0]?.beforeSrc;
  };

  const canCompareModes = () =>
    props.view === "compare" &&
    Boolean(props.onStageViewChange) &&
    Boolean(props.asset?.isPairedMotion || props.asset?.isStillPair);

  const canDiffMode = () =>
    props.view === "compare" && Boolean(props.asset?.isStillPair);

  const copyDeepLink = () => {
    const url = buildShareUrl(SITE_BASE_URL, {
      ...props.urlState,
      project: props.project,
      view: props.view,
    });
    void copyToClipboard(url, "Studio link copied");
  };

  return (
    <div class="flex h-full min-h-0 flex-col bg-panel text-ink">
      {/* Inspector Header */}
      <div class="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <span class="text-[11px] font-semibold tracking-wider text-mute uppercase">Inspector</span>
        <Show when={props.onCloseDrawer}>
          {(close) => (
            <button
              type="button"
              class="btn-icon px-1.5"
              onClick={() => close()()}
              aria-label="Close Inspector"
            >
              <X class="size-4" />
            </button>
          )}
        </Show>
      </div>

      <div class="toc-scroll min-h-0 flex-1 overflow-y-auto">
        {/* 1. Human Summary / What Changed */}
        <section class="studio-section space-y-1.5">
          <h3 class="text-sm leading-snug font-semibold text-ink">{heading()}</h3>
          <p class="text-xs leading-relaxed text-mute">{summary()}</p>
        </section>

        {/* 2. Project, Domain & Linked PR / Milestone */}
        <section class="studio-section space-y-2">
          <div class="text-[10px] font-semibold tracking-wider text-mute uppercase">
            Project & Links
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-medium text-ink">
              {PROJECT_LABELS[props.project]}
            </span>

            <Show
              when={props.view === "compare" && props.track && props.onSelectDomain}
              fallback={
                <span class="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] text-mute">
                  {domainLabel()}
                </span>
              }
            >
              <button
                type="button"
                onClick={() => {
                  if (props.track) props.onSelectDomain?.(props.track.category);
                }}
                title="Filter Explorer to this domain"
                class="cursor-pointer rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] text-ink transition-colors hover:border-accent/65 hover:text-accent"
              >
                {domainLabel()}
              </button>
            </Show>

            <span class="rounded-md border border-line/70 bg-track/70 px-2 py-0.5 text-[10px] font-medium text-mute">
              {mediaTypeBadge()}
            </span>
          </div>

          {/* Linked PR / Milestone */}
          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={props.view === "spells"}>
              <a
                href="https://github.com/raulcorreia7/bof3-enhanced/pull/282"
                target="_blank"
                rel="noreferrer"
                class="pr-badge gap-1 hover:border-accent hover:no-underline"
              >
                <GitPullRequest class="size-3" />
                <span>PR #282</span>
                <ExternalLink class="size-2.5" />
              </a>
            </Show>

            <Show when={props.view === "compare" && milestone()}>
              {(ms) => (
                <>
                  <Show
                    when={ms().isPr && ms().prNum}
                    fallback={
                      <span class="inline-flex items-center gap-1 rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-medium text-ink">
                        <Tag class="size-3 text-amber-300" />
                        <span>{ms().label}</span>
                      </span>
                    }
                  >
                    {(prNum) => (
                      <>
                        <button
                          type="button"
                          onClick={() => props.onSelectPr?.(prNum())}
                          title={`Group Explorer by PR #${prNum()}`}
                          class="pr-badge cursor-pointer gap-1 hover:border-accent"
                        >
                          <GitPullRequest class="size-3" />
                          <span>PR {ms().label}</span>
                        </button>
                        <Show when={ms().prUrl}>
                          {(url) => (
                            <a
                              href={url()}
                              target="_blank"
                              rel="noreferrer"
                              title={`Open PR ${ms().label} on GitHub`}
                              class="btn-icon px-1.5 py-0.5 text-[11px]"
                            >
                              <span>GitHub</span>
                              <ExternalLink class="size-3" />
                            </a>
                          )}
                        </Show>
                      </>
                    )}
                  </Show>
                  <Show when={ms().isPr && ms().release}>
                    {(rel) => (
                      <span class="inline-flex items-center gap-1 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] text-mute">
                        <Tag class="size-2.5 text-amber-300" />
                        <span>{rel()}</span>
                      </span>
                    )}
                  </Show>
                </>
              )}
            </Show>

            <Show when={props.asset?.relatedMatrix && props.onOpenLinkedMatrix}>
              <button
                type="button"
                onClick={() => props.onOpenLinkedMatrix?.(props.asset!.relatedMatrix!)}
                class="btn-icon px-2 py-0.5 text-[11px] text-accent"
              >
                <Grid3x3 class="size-3" />
                <span>Linked Matrix</span>
              </button>
            </Show>

            <Show when={props.track?.overviewImage}>
              {(ov) => (
                <a
                  href={ov()}
                  target="_blank"
                  rel="noreferrer"
                  class="btn-icon px-2 py-0.5 text-[11px]"
                >
                  <ExternalLink class="size-3" />
                  <span>Overview Sheet</span>
                </a>
              )}
            </Show>
          </div>
        </section>

        {/* 3. Media Details */}
        <section class="studio-section space-y-2">
          <div class="text-[10px] font-semibold tracking-wider text-mute uppercase">
            Media Details
          </div>
          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
            <dt class="text-mute">Resolution</dt>
            <dd class="text-right font-medium text-ink tabular-nums">{resolutionLabel()}</dd>

            <dt class="text-mute">Aspect</dt>
            <dd class="text-right font-medium text-ink tabular-nums">{aspectRatioLabel()}</dd>

            <dt class="text-mute">Duration</dt>
            <dd class="text-right font-medium text-ink tabular-nums">{durationLabel()}</dd>

            <dt class="text-mute">Audio</dt>
            <dd class="text-right font-medium text-ink">{audioLabel()}</dd>

            <Show when={props.comparePairLabel}>
              {(pair) => (
                <>
                  <dt class="text-mute">Compare</dt>
                  <dd class="truncate text-right font-medium text-ink">{pair()}</dd>
                </>
              )}
            </Show>

            <Show when={props.asset?.entry?.preset}>
              {(preset) => (
                <>
                  <dt class="text-mute">Preset</dt>
                  <dd class="text-right font-medium text-ink">{preset()}</dd>
                </>
              )}
            </Show>

            <Show when={props.view === "spells" && props.spell}>
              {(sp) => (
                <>
                  <dt class="text-mute">Status</dt>
                  <dd class="text-right font-medium text-ink">{sp().status}</dd>
                  <dt class="text-mute">Element</dt>
                  <dd class="text-right font-medium text-ink">{sp().element}</dd>
                </>
              )}
            </Show>
          </dl>
        </section>

        {/* 4. Quick Actions */}
        <section class="studio-section space-y-2.5">
          <div class="text-[10px] font-semibold tracking-wider text-mute uppercase">
            Quick Actions
          </div>

          <Show when={canCompareModes()}>
            <div class="grid grid-cols-2 gap-1" role="group" aria-label="Quick compare mode">
              <button
                type="button"
                class="btn-icon justify-start text-xs"
                aria-pressed={props.stageView === "wipe"}
                onClick={() => props.onStageViewChange?.("wipe")}
              >
                <SlidersHorizontal class="size-3.5" />
                <span>Wipe</span>
              </button>
              <button
                type="button"
                class="btn-icon justify-start text-xs"
                aria-pressed={props.stageView === "side"}
                onClick={() => props.onStageViewChange?.("side")}
              >
                <Columns2 class="size-3.5" />
                <span>Side-by-Side</span>
              </button>
              <button
                type="button"
                class="btn-icon justify-start text-xs"
                aria-pressed={props.stageView === "blink"}
                onClick={() => props.onStageViewChange?.("blink")}
              >
                <FlipHorizontal2 class="size-3.5" />
                <span>Blink</span>
              </button>
              <Show when={canDiffMode()}>
                <button
                  type="button"
                  class="btn-icon justify-start text-xs"
                  aria-pressed={props.stageView === "diff"}
                  onClick={() => props.onStageViewChange?.("diff")}
                >
                  <Diff class="size-3.5" />
                  <span>Diff</span>
                </button>
              </Show>
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <Show when={props.onRenderLive}>
              {(renderLive) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  classList={{
                    "border-rose-500/45 bg-rose-500/12 text-rose-300": Boolean(props.liveMode),
                    "border-emerald-500/45 bg-emerald-500/12 text-emerald-300": !props.liveMode,
                  }}
                  aria-pressed={Boolean(props.liveMode)}
                  onClick={() => renderLive()()}
                >
                  <Play class="size-3.5 shrink-0 fill-current" />
                  <span>{props.liveMode ? "Stop & Unload" : "Play Live"}</span>
                </button>
              )}
            </Show>

            <button
              type="button"
              class="btn w-full justify-start border-accent/45 text-xs text-accent"
              onClick={props.onOpenLightbox}
            >
              <Maximize2 class="size-3.5 shrink-0" />
              <span>Fullscreen Lightbox</span>
            </button>

            <button
              type="button"
              class="btn w-full justify-start text-xs"
              onClick={copyDeepLink}
            >
              <Link2 class="size-3.5 shrink-0 text-accent" />
              <span>Copy Studio Link</span>
            </button>

            <Show when={afterMp4Src()}>
              {(mp4) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(mp4()),
                      "Video URL (.mp4) copied for Discord",
                    )
                  }
                >
                  <Film class="size-3.5 shrink-0 text-accent" />
                  <span class="truncate">
                    {beforeMp4Src()
                      ? "Copy After Video (.mp4, Discord)"
                      : "Copy Video URL (.mp4, Discord)"}
                  </span>
                </button>
              )}
            </Show>

            <Show when={beforeMp4Src()}>
              {(mp4) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(mp4()),
                      "Before Video URL (.mp4) copied",
                    )
                  }
                >
                  <Film class="size-3.5 shrink-0 text-mute" />
                  <span class="truncate">Copy Before Video (.mp4)</span>
                </button>
              )}
            </Show>

            <Show when={gifSrc()}>
              {(loop) => {
                const isWebp = () => /\.webp$/i.test(loop());
                return (
                  <button
                    type="button"
                    class="btn w-full justify-start text-xs"
                    onClick={() =>
                      void copyToClipboard(
                        buildCanonicalMediaUrl(loop()),
                        isWebp() ? "Loop URL (.webp) copied" : "GIF URL (.gif) copied",
                      )
                    }
                  >
                    <Sparkles class="size-3.5 shrink-0 text-amber-400" />
                    <span class="truncate">
                      {isWebp() ? "Copy Animated Loop (.webp)" : "Copy GIF URL (.gif)"}
                    </span>
                  </button>
                );
              }}
            </Show>

            <Show when={afterImgSrc()}>
              {(img) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(img()),
                      "Image URL (.webp) copied",
                    )
                  }
                >
                  <ImageIcon class="size-3.5 shrink-0 text-emerald-400" />
                  <span class="truncate">
                    {beforeImgSrc() ? "Copy After Image (.webp)" : "Copy Image URL (.webp)"}
                  </span>
                </button>
              )}
            </Show>

            <Show when={props.repro}>
              {(repro) => (
                <div class="pt-0.5">
                  <RunInGamePopover snippet={repro()} buttonLabel="Run in Game" />
                </div>
              )}
            </Show>
          </div>
        </section>

        {/* Keyboard Cheat-Sheet (subtle Studio touch) */}
        <section class="studio-section hidden space-y-1.5 lg:block">
          <div class="text-[10px] font-semibold tracking-wider text-mute uppercase">Shortcuts</div>
          <div class="grid grid-cols-2 gap-1 text-[11px] text-mute">
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">[</kbd> Explorer
            </span>
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">]</kbd> Inspector
            </span>
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">F</kbd> Focus
            </span>
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">Ctrl+K</kbd> Jump
            </span>
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">Space</kbd>/<kbd class="kbd">J</kbd> Blink
            </span>
            <span class="flex items-center gap-1.5">
              <kbd class="kbd">←</kbd>/<kbd class="kbd">→</kbd> Scenes
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
