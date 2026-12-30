import {
  Check,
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
  MessageSquare,
  Play,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Terminal,
  X,
} from "lucide-solid";
import { createSignal, Show } from "solid-js";
import {
  Badge,
  badgeStyles,
  Button,
  buttonStyles,
  Kbd,
  Panel,
  PanelHeader,
  PanelSection,
  SectionLabel,
} from "../ui/index.ts";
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
import { buildCanonicalMediaUrl, buildDiscordSnippet, SITE_BASE_URL } from "./share.ts";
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
  const [copiedKey, setCopiedKey] = createSignal<string | null>(null);
  let copyTimer: number | undefined;

  const triggerCopy = async (key: string, text: string, toastMsg: string) => {
    const ok = await copyToClipboard(text, toastMsg);
    if (!ok) return;
    setCopiedKey(key);
    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1500);
  };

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
    return (
      props.asset?.summary ?? props.track?.summary ?? "Engine-captured before and after preview."
    );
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
    if (props.view === "spells" && props.spell?.gifSrc) return "Looping loop";
    if (props.asset?.isStillPair || props.view === "matrix") return "Still pair";
    return "Still capture";
  };

  const audioLabel = () => {
    if (props.view === "compare" && props.asset?.isMotion && props.asset.hasAudio) {
      return "Engine audio";
    }
    return "Silent capture";
  };

  const mediaTypeBadge = () => {
    if (props.view === "spells")
      return props.spell?.gifSrc ? "Animated Spell Loop" : "Spell Still Pair";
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

  const canDiffMode = () => props.view === "compare" && Boolean(props.asset?.isStillPair);

  const copyDeepLink = () => {
    const url = buildShareUrl(SITE_BASE_URL, {
      ...props.urlState,
      project: props.project,
      view: props.view,
    });
    void triggerCopy("link", url, "Studio link copied");
  };

  const copyDiscord = () => {
    const snippet = buildDiscordSnippet(
      {
        title: heading(),
        pr: props.view === "spells" ? "#282" : props.track?.pr,
        domain: domainLabel(),
        trackId: props.track?.id,
        pairLabel: props.comparePairLabel,
        cli: props.repro?.cli,
        urlState: {
          ...props.urlState,
          project: props.project,
          view: props.view,
        },
        mp4Path: afterMp4Src(),
        beforeMp4Path: beforeMp4Src(),
        gifPath: gifSrc(),
        imagePath: afterImgSrc() ?? props.track?.overviewImage,
        beforeImagePath: beforeImgSrc(),
      },
      SITE_BASE_URL,
    );
    void triggerCopy("discord", snippet, "Discord snippet copied");
  };

  return (
    <Panel>
      {/* Inspector Header */}
      <PanelHeader>
        <SectionLabel>Inspector</SectionLabel>
        <Show when={props.onCloseDrawer}>
          {(close) => (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => close()()}
              aria-label="Close Inspector"
            >
              <X class="size-4" />
            </Button>
          )}
        </Show>
      </PanelHeader>

      <div class="toc-scroll min-h-0 flex-1 overflow-y-auto">
        {/* 1. Human Summary / What Changed */}
        <PanelSection class="space-y-1.5">
          <h3 class="text-[13px] leading-snug font-semibold tracking-tight text-ink">
            {heading()}
          </h3>
          <p class="text-xs leading-relaxed text-mute">{summary()}</p>
        </PanelSection>

        {/* 2. Project, Domain & Linked PR / Milestone */}
        <PanelSection class="space-y-2.5">
          <SectionLabel>Project & Provenance</SectionLabel>
          <div class="flex flex-wrap items-center gap-1.5">
            <Badge variant="neutral" size="sm">
              {PROJECT_LABELS[props.project]}
            </Badge>

            <Show
              when={props.view === "compare" && props.track && props.onSelectDomain}
              fallback={
                <Badge variant="subtle" size="sm">
                  {domainLabel()}
                </Badge>
              }
            >
              <button
                type="button"
                onClick={() => {
                  if (props.track) props.onSelectDomain?.(props.track.category);
                }}
                title="Filter Explorer to this domain"
                class={badgeStyles({
                  variant: "neutral",
                  size: "sm",
                  class: "cursor-pointer transition-colors hover:border-accent/65 hover:text-accent",
                })}
              >
                {domainLabel()}
              </button>
            </Show>

            <Badge variant="subtle" size="xs">
              {mediaTypeBadge()}
            </Badge>
          </div>

          {/* Linked PR / Milestone */}
          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={props.view === "spells"}>
              <a
                href="https://github.com/raulcorreia7/bof3-enhanced/pull/282"
                target="_blank"
                rel="noreferrer"
                class={badgeStyles({
                  variant: "pr",
                  size: "sm",
                  class: "hover:border-accent hover:no-underline",
                })}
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
                      <Badge variant="neutral" size="sm">
                        <Tag class="size-3 text-amber-300" />
                        <span>{ms().label}</span>
                      </Badge>
                    }
                  >
                    {(prNum) => (
                      <>
                        <button
                          type="button"
                          onClick={() => props.onSelectPr?.(prNum())}
                          title={`Group Explorer by PR #${prNum()}`}
                          class={badgeStyles({
                            variant: "pr",
                            size: "sm",
                            class: "cursor-pointer hover:border-accent",
                          })}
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
                              class={buttonStyles({ variant: "subtle", size: "xs" })}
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
                      <Badge variant="mono" size="xs">
                        <Tag class="size-2.5 text-amber-300" />
                        <span>{rel()}</span>
                      </Badge>
                    )}
                  </Show>
                </>
              )}
            </Show>

            <Show when={props.asset?.relatedMatrix && props.onOpenLinkedMatrix}>
              <Button
                variant="subtle"
                size="xs"
                class="text-accent"
                onClick={() => props.onOpenLinkedMatrix?.(props.asset!.relatedMatrix!)}
              >
                <Grid3x3 class="size-3" />
                <span>Linked Matrix</span>
              </Button>
            </Show>

            <Show when={props.track?.overviewImage}>
              {(ov) => (
                <a
                  href={ov()}
                  target="_blank"
                  rel="noreferrer"
                  class={buttonStyles({ variant: "subtle", size: "xs" })}
                >
                  <ExternalLink class="size-3" />
                  <span>Overview Sheet</span>
                </a>
              )}
            </Show>
          </div>
        </PanelSection>

        {/* 3. Media Telemetry / Details Card */}
        <PanelSection class="space-y-2">
          <SectionLabel>Media Details</SectionLabel>
          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-lg border border-line-subtle bg-bg/70 px-2.5 py-2 text-xs">
            <dt class="text-mute">Resolution</dt>
            <dd class="text-right font-mono text-[11px] font-medium text-ink tabular-nums">
              {resolutionLabel()}
            </dd>

            <dt class="text-mute">Aspect</dt>
            <dd class="text-right font-mono text-[11px] font-medium text-ink tabular-nums">
              {aspectRatioLabel()}
            </dd>

            <dt class="text-mute">Duration</dt>
            <dd class="text-right font-mono text-[11px] font-medium text-ink tabular-nums">
              {durationLabel()}
            </dd>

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
                  <dd class="text-right font-mono text-[11px] font-medium text-accent">
                    {preset()}
                  </dd>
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
        </PanelSection>

        {/* 4. Quick Actions & 1-Click Share / Repro */}
        <PanelSection class="space-y-2.5">
          <SectionLabel>Quick Actions</SectionLabel>

          <Show when={canCompareModes()}>
            <div class="grid grid-cols-2 gap-1" role="group" aria-label="Quick compare mode">
              <Button
                variant="subtle"
                size="xs"
                class="h-7 justify-start"
                aria-pressed={props.stageView === "wipe"}
                onClick={() => props.onStageViewChange?.("wipe")}
              >
                <SlidersHorizontal class="size-3.5" />
                <span>Wipe</span>
              </Button>
              <Button
                variant="subtle"
                size="xs"
                class="h-7 justify-start"
                aria-pressed={props.stageView === "side"}
                onClick={() => props.onStageViewChange?.("side")}
              >
                <Columns2 class="size-3.5" />
                <span>Side-by-Side</span>
              </Button>
              <Button
                variant="subtle"
                size="xs"
                class="h-7 justify-start"
                aria-pressed={props.stageView === "blink"}
                onClick={() => props.onStageViewChange?.("blink")}
              >
                <FlipHorizontal2 class="size-3.5" />
                <span>Blink</span>
              </Button>
              <Show when={canDiffMode()}>
                <Button
                  variant="subtle"
                  size="xs"
                  class="h-7 justify-start"
                  aria-pressed={props.stageView === "diff"}
                  onClick={() => props.onStageViewChange?.("diff")}
                >
                  <Diff class="size-3.5" />
                  <span>Diff</span>
                </Button>
              </Show>
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <Show when={props.onRenderLive}>
              {(renderLive) => (
                <Button
                  variant={props.liveMode ? "danger" : "emerald"}
                  size="sm"
                  fullWidth
                  class="justify-start"
                  aria-pressed={Boolean(props.liveMode)}
                  onClick={() => renderLive()()}
                >
                  <Play class="size-3.5 shrink-0 fill-current" />
                  <span>{props.liveMode ? "Stop & Unload" : "Play Live"}</span>
                </Button>
              )}
            </Show>

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              class="justify-start border-accent/45 text-accent"
              onClick={props.onOpenLightbox}
            >
              <Maximize2 class="size-3.5 shrink-0" />
              <span>Fullscreen Lightbox</span>
            </Button>

            {/* Primary 1-click Copy Actions: Copy Link | Copy Discord | Copy Repro */}
            <div class="grid grid-cols-2 gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                class="justify-start"
                active={copiedKey() === "link"}
                onClick={copyDeepLink}
              >
                <Show
                  when={copiedKey() === "link"}
                  fallback={<Link2 class="size-3.5 shrink-0 text-accent" />}
                >
                  <Check class="size-3.5 shrink-0 text-emerald-400" />
                </Show>
                <span class="truncate">
                  {copiedKey() === "link" ? "Copied" : "Copy Link"}
                </span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                class="justify-start"
                active={copiedKey() === "discord"}
                onClick={copyDiscord}
              >
                <Show
                  when={copiedKey() === "discord"}
                  fallback={<MessageSquare class="size-3.5 shrink-0 text-indigo-300" />}
                >
                  <Check class="size-3.5 shrink-0 text-emerald-400" />
                </Show>
                <span class="truncate">
                  {copiedKey() === "discord" ? "Copied" : "Copy Discord"}
                </span>
              </Button>
            </div>

            <Show when={props.repro}>
              {(repro) => (
                <div class="grid grid-cols-2 gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    class="justify-start"
                    active={copiedKey() === "repro"}
                    onClick={() =>
                      void triggerCopy("repro", repro().cli, "Repro CLI command copied")
                    }
                    title="Copy launch CLI command"
                  >
                    <Show
                      when={copiedKey() === "repro"}
                      fallback={<Terminal class="size-3.5 shrink-0 text-emerald-400" />}
                    >
                      <Check class="size-3.5 shrink-0 text-emerald-400" />
                    </Show>
                    <span class="truncate">
                      {copiedKey() === "repro" ? "Copied" : "Copy Repro"}
                    </span>
                  </Button>
                  <RunInGamePopover snippet={repro()} buttonLabel="Run in Game" fullWidth />
                </div>
              )}
            </Show>

            <Show when={afterMp4Src()}>
              {(mp4) => (
                <Button
                  variant="subtle"
                  size="sm"
                  fullWidth
                  class="justify-start text-ink"
                  active={copiedKey() === "mp4"}
                  onClick={() =>
                    void triggerCopy(
                      "mp4",
                      buildCanonicalMediaUrl(mp4()),
                      "Video URL (.mp4) copied for Discord",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "mp4"}
                    fallback={<Film class="size-3.5 shrink-0 text-accent" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "mp4"
                      ? "Video URL Copied"
                      : beforeMp4Src()
                        ? "Copy After Video (.mp4)"
                        : "Copy Video URL (.mp4)"}
                  </span>
                </Button>
              )}
            </Show>

            <Show when={beforeMp4Src()}>
              {(mp4) => (
                <Button
                  variant="subtle"
                  size="sm"
                  fullWidth
                  class="justify-start"
                  active={copiedKey() === "before-mp4"}
                  onClick={() =>
                    void triggerCopy(
                      "before-mp4",
                      buildCanonicalMediaUrl(mp4()),
                      "Before Video URL (.mp4) copied",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "before-mp4"}
                    fallback={<Film class="size-3.5 shrink-0 text-mute" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "before-mp4"
                      ? "Before Video Copied"
                      : "Copy Before Video (.mp4)"}
                  </span>
                </Button>
              )}
            </Show>

            <Show when={gifSrc()}>
              {(loop) => {
                const isWebp = () => /\.webp$/i.test(loop());
                return (
                  <Button
                    variant="subtle"
                    size="sm"
                    fullWidth
                    class="justify-start text-ink"
                    active={copiedKey() === "loop"}
                    onClick={() =>
                      void triggerCopy(
                        "loop",
                        buildCanonicalMediaUrl(loop()),
                        isWebp() ? "Loop URL (.webp) copied" : "GIF URL (.gif) copied",
                      )
                    }
                  >
                    <Show
                      when={copiedKey() === "loop"}
                      fallback={<Sparkles class="size-3.5 shrink-0 text-amber-400" />}
                    >
                      <Check class="size-3.5 shrink-0 text-emerald-400" />
                    </Show>
                    <span class="truncate">
                      {copiedKey() === "loop"
                        ? "Loop URL Copied"
                        : isWebp()
                          ? "Copy Animated Loop (.webp)"
                          : "Copy GIF URL (.gif)"}
                    </span>
                  </Button>
                );
              }}
            </Show>

            <Show when={afterImgSrc()}>
              {(img) => (
                <Button
                  variant="subtle"
                  size="sm"
                  fullWidth
                  class="justify-start text-ink"
                  active={copiedKey() === "img"}
                  onClick={() =>
                    void triggerCopy(
                      "img",
                      buildCanonicalMediaUrl(img()),
                      "Image URL (.webp) copied",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "img"}
                    fallback={<ImageIcon class="size-3.5 shrink-0 text-emerald-400" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "img"
                      ? "Image URL Copied"
                      : beforeImgSrc()
                        ? "Copy After Image (.webp)"
                        : "Copy Image URL (.webp)"}
                  </span>
                </Button>
              )}
            </Show>
          </div>
        </PanelSection>

        {/* Keyboard Cheat-Sheet */}
        <PanelSection class="hidden space-y-2 lg:block">
          <SectionLabel>Shortcuts</SectionLabel>
          <div class="grid grid-cols-2 gap-1.5 text-[11px] text-mute">
            <span class="flex items-center gap-1.5">
              <Kbd>[</Kbd> Explorer
            </span>
            <span class="flex items-center gap-1.5">
              <Kbd>]</Kbd> Inspector
            </span>
            <span class="flex items-center gap-1.5">
              <Kbd>F</Kbd> Focus
            </span>
            <span class="flex items-center gap-1.5">
              <Kbd>Ctrl+K</Kbd> Jump
            </span>
            <span class="flex items-center gap-1.5">
              <Kbd>Space</Kbd>/<Kbd>J</Kbd> Blink
            </span>
            <span class="flex items-center gap-1.5">
              <Kbd class="font-sans">←</Kbd>/<Kbd class="font-sans">→</Kbd> Scenes
            </span>
          </div>
        </PanelSection>
      </div>
    </Panel>
  );
}
