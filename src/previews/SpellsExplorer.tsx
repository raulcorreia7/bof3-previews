import { Collapsible } from "@kobalte/core/collapsible";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Columns2,
  Diff,
  Maximize2,
  MoveHorizontal,
  Play,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import type { StageMediaInfo } from "./CompareStage.tsx";
import {
  filterSpells,
  type PreviewEntry,
  type SpellItem,
  type SpellsManifest,
} from "./model.ts";
import { buildSpellRepro } from "./repro.ts";
import { RunInGamePopover } from "./RunInGamePopover.tsx";
import { ShareMenu } from "./ShareMenu.tsx";
import { clampSplit, type ViewMode } from "./urlState.ts";

type SpellViewMode = "gif" | "side" | "slider" | "diff";

const DIFF_GAINS = [1, 4, 8] as const;

export function SpellsExplorer(props: {
  manifest: SpellsManifest;
  selectedSpellId: string | null;
  searchQuery?: string;
  element?: string;
  status?: string;
  onSelectSpell: (spellId: string | null) => void;
  onOpenLightbox: (entry: PreviewEntry, mode: ViewMode) => void;
  onMediaInfo?: (info: StageMediaInfo | null) => void;
  onRenderLive?: () => void;
  onRegisterOpenLightbox?: (fn: () => void) => void;
}) {
  const [inspectMode, setInspectMode] = createSignal<SpellViewMode>("gif");
  const [diffGain, setDiffGain] = createSignal<number>(4);
  const [split, setSplit] = createSignal(50);
  const [dragging, setDragging] = createSignal(false);
  const [pendingOpen, setPendingOpen] = createSignal(false);
  let wipeStageRef: HTMLDivElement | undefined;

  const filtered = createMemo(() =>
    filterSpells(props.manifest.spells, {
      q: props.searchQuery ?? "",
      element: props.element ?? "All",
      status: props.status ?? "All",
    }),
  );

  const activeSpell = createMemo<SpellItem | null>(() => {
    const req = props.selectedSpellId;
    if (req) {
      const exact = props.manifest.spells.find((s) => s.id === req);
      if (exact) return exact;
    }
    return filtered()[0] ?? props.manifest.spells[0] ?? null;
  });

  const stats = createMemo(() => {
    const all = props.manifest.spells;
    return {
      total: all.length,
      verified: all.filter((s) => s.status === "Verified").length,
      fixed: all.filter((s) => s.status === "Fixed").length,
      anomaly: all.filter((s) => s.status === "Anomaly / Needs Review").length,
    };
  });

  const updateSplitFromClientX = (clientX: number) => {
    const el = wipeStageRef;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(clampSplit(Math.round(pct * 10) / 10));
  };

  const onWipePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    setDragging(true);
    updateSplitFromClientX(e.clientX);
  };

  const onWipePointerMove = (e: PointerEvent) => {
    if (dragging()) updateSplitFromClientX(e.clientX);
  };

  const onWipePointerUp = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLDivElement;
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    setDragging(false);
  };

  const toPreviewEntry = (spell: SpellItem): PreviewEntry => ({
    id: spell.entryId ?? spell.id,
    trackId: spell.trackId ?? "spell-vfx",
    title: `${spell.abilityId !== null ? `${String(spell.abilityId).padStart(3, "0")} ` : ""}${spell.name}`,
    category: "Spells & VFX",
    kind: "compare",
    scene: spell.family,
    preset: spell.element,
    settings: [
      ...(spell.abilityId !== null
        ? [{ key: "ability_id", label: "ability id", value: String(spell.abilityId) }]
        : []),
      ...(spell.vblank !== undefined
        ? [{ key: "vblank", label: "vblank", value: String(spell.vblank) }]
        : []),
      { key: "status", label: "status", value: spell.status },
    ],
    metrics: [
      ...(spell.changedPx !== undefined
        ? [
            {
              key: "changed_px",
              label: "changed px",
              value: spell.changedPx.toLocaleString("en-US"),
            },
          ]
        : []),
      {
        key: "shadows",
        label: "shadows",
        value: spell.checklist.shadowsPreserved ? "pass" : "review",
      },
      {
        key: "anchor",
        label: "anchor",
        value: spell.checklist.groundedAnchor ? "pass" : "review",
      },
    ],
    pairs: [
      {
        id: "default",
        label: `${spell.beforeLabel} vs ${spell.afterLabel}`,
        beforeSrc: spell.beforeSrc,
        afterSrc: spell.afterSrc,
        beforeLabel: spell.beforeLabel,
        afterLabel: spell.afterLabel,
      },
    ],
    gifSrc: spell.gifSrc,
    renders: [],
  });

  createEffect(() => {
    const sp = activeSpell();
    if (!sp) return;
    props.onRegisterOpenLightbox?.(() =>
      props.onOpenLightbox(toPreviewEntry(sp), inspectMode() === "diff" ? "diff" : "slider"),
    );
  });

  const reportDims = (img: HTMLImageElement) => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      props.onMediaInfo?.({ width: img.naturalWidth, height: img.naturalHeight });
    }
  };

  const statusBadgeClass = (s: SpellItem["status"]) => {
    if (s === "Verified" || s === "Fixed") {
      return "border-emerald-500/35 bg-emerald-500/12 text-emerald-300";
    }
    return "border-amber-500/45 bg-amber-500/12 text-amber-300";
  };

  return (
    <section
      id="spells-explorer"
      class="flex min-w-0 flex-1 flex-col gap-3 px-3 py-3 sm:px-4"
      aria-label="Spell VFX browser"
    >
      {/* Compact Header & Audit Summary */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 pb-2.5">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <h2 class="flex items-center gap-1.5 text-sm font-bold text-ink sm:text-base">
            <Sparkles class="size-4 text-accent" />
            <span>{props.manifest.title}</span>
          </h2>
          <span class="pr-badge">#282</span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-medium tabular-nums">
          <span class="rounded-md border border-line bg-panel px-2 py-0.5 text-ink">
            {stats().total} Captured
          </span>
          <span class="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
            {stats().verified + stats().fixed} Verified
          </span>
          <span class="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-300">
            {stats().anomaly} Review
          </span>
        </div>
      </div>

      {/* Mobile/Tablet Quick Spell Selector (< 1024px) */}
      <div class="lg:hidden">
        <label class="sr-only" for="mobile-spell-select">
          Select spell
        </label>
        <select
          id="mobile-spell-select"
          value={activeSpell()?.id ?? ""}
          onChange={(e) => props.onSelectSpell(e.currentTarget.value || null)}
          class="w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink"
        >
          <For each={filtered()}>
            {(sp) => (
              <option value={sp.id}>
                {sp.abilityId !== null ? `${String(sp.abilityId).padStart(3, "0")} ` : ""}
                {sp.name} ({sp.element} / {sp.status})
              </option>
            )}
          </For>
        </select>
      </div>

      {/* Selected Spell Cinema Stage */}
      <Show when={activeSpell()}>
        {(sp) => {
          const repro = () => buildSpellRepro(sp());
          const entry = () => toPreviewEntry(sp());
          const shareUrlState = () => ({
            project: "enhanced" as const,
            view: "spells" as const,
            spell: sp().id,
          });

          return (
            <div class="flex flex-col gap-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Show when={sp().abilityId !== null}>
                    <span class="pr-badge">ID {String(sp().abilityId).padStart(3, "0")}</span>
                  </Show>
                  <button
                    type="button"
                    onClick={() =>
                      props.onOpenLightbox(
                        entry(),
                        inspectMode() === "diff" ? "diff" : "slider",
                      )
                    }
                    class="group inline-flex cursor-pointer items-center gap-1.5 text-left text-base font-bold text-ink hover:text-accent"
                    title="Open fullscreen lightbox"
                  >
                    <span>{sp().name}</span>
                    <Maximize2 class="size-3.5 text-mute group-hover:text-accent" />
                  </button>
                  <span class="rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] text-ink">
                    {sp().element}
                  </span>
                  <span
                    class={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(sp().status)}`}
                  >
                    {sp().status}
                  </span>
                </div>

                <div class="strip-scroll items-center gap-1">
                  <button
                    type="button"
                    class="btn-icon shrink-0"
                    aria-pressed={inspectMode() === "gif"}
                    onClick={() => setInspectMode("gif")}
                  >
                    <Sparkles class="size-3.5" />
                    <span>Loop</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon shrink-0"
                    aria-pressed={inspectMode() === "side"}
                    onClick={() => setInspectMode("side")}
                  >
                    <Columns2 class="size-3.5" />
                    <span>Side-by-Side</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon shrink-0"
                    aria-pressed={inspectMode() === "slider"}
                    onClick={() => setInspectMode("slider")}
                  >
                    <SlidersHorizontal class="size-3.5" />
                    <span>Wipe</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon shrink-0"
                    aria-pressed={inspectMode() === "diff"}
                    onClick={() => setInspectMode("diff")}
                  >
                    <Diff class="size-3.5" />
                    <span>Diff</span>
                  </button>
                  <button
                    type="button"
                    class="btn-icon shrink-0"
                    onClick={() =>
                      props.onOpenLightbox(
                        entry(),
                        inspectMode() === "diff" ? "diff" : "slider",
                      )
                    }
                    title="Open fullscreen lightbox"
                    aria-label="Open spell in fullscreen Lightbox"
                  >
                    <Maximize2 class="size-3.5" />
                  </button>
                  <Show when={props.onRenderLive}>
                    {(renderLive) => (
                      <button
                        type="button"
                        class="btn-icon shrink-0 border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        onClick={() => renderLive()()}
                        title="Play this spell live in Studio"
                      >
                        <Play class="size-3.5 fill-current" />
                        <span>Play Live</span>
                      </button>
                    )}
                  </Show>
                  <RunInGamePopover snippet={repro()} buttonLabel="Repro" />
                  <ShareMenu
                    compact={true}
                    accent={true}
                    payload={{
                      title: `${sp().name} (${sp().element} / ${sp().family})`,
                      subtitle: sp().finding,
                      pr: "#282",
                      domain: "Spells & VFX",
                      trackId: sp().trackId ?? "spell-vfx",
                      pairLabel: `${sp().beforeLabel} vs ${sp().afterLabel}`,
                      preset: sp().setting,
                      cli: repro().cli,
                      urlState: shareUrlState(),
                      gifPath: sp().gifSrc,
                      imagePath: sp().afterSrc,
                      beforeImagePath: sp().beforeSrc,
                    }}
                  />
                </div>
              </div>

              {/* Cinema Viewport */}
              <div class="relative overflow-hidden rounded-lg border border-line bg-[#05070b]">
                <Show when={inspectMode() === "gif"}>
                  <img
                    src={sp().gifSrc ?? sp().afterSrc}
                    alt={`${sp().name} animated before/after loop`}
                    onLoad={(e) => reportDims(e.currentTarget)}
                    onClick={() => props.onOpenLightbox(entry(), "slider")}
                    class="pixel-crisp block max-h-[68vh] w-full cursor-zoom-in object-contain"
                  />
                  <span class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-[10px] font-medium text-white">
                    {sp().gifSrc ? "Animated loop" : "Still frame"}
                  </span>
                </Show>

                <Show when={inspectMode() === "side"}>
                  <div class="grid grid-cols-1 gap-2 p-2 md:grid-cols-2">
                    <div class="relative overflow-hidden rounded-lg border border-line bg-black">
                      <img
                        src={sp().beforeSrc}
                        alt={`${sp().name} before`}
                        onLoad={(e) => reportDims(e.currentTarget)}
                        onClick={() => props.onOpenLightbox(entry(), "side")}
                        class="pixel-crisp block h-auto w-full cursor-zoom-in object-contain"
                        draggable={false}
                      />
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-medium text-white">
                        {sp().beforeLabel}
                      </span>
                    </div>
                    <div class="relative overflow-hidden rounded-lg border border-line bg-black">
                      <img
                        src={sp().gifSrc ?? sp().afterSrc}
                        alt={`${sp().name} after`}
                        onClick={() => props.onOpenLightbox(entry(), "side")}
                        class="pixel-crisp block h-auto w-full cursor-zoom-in object-contain"
                        draggable={false}
                      />
                      <span class="pointer-events-none absolute top-2 left-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-accent">
                        {sp().afterLabel}
                      </span>
                    </div>
                  </div>
                </Show>

                <Show when={inspectMode() === "slider"}>
                  <div
                    ref={wipeStageRef}
                    role="slider"
                    tabIndex={0}
                    aria-label={`Compare ${sp().name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(split())}
                    data-dragging={dragging() ? "true" : "false"}
                    onPointerDown={onWipePointerDown}
                    onPointerMove={onWipePointerMove}
                    onPointerUp={onWipePointerUp}
                    onPointerCancel={onWipePointerUp}
                    onDblClick={() => setSplit(50)}
                    class="bof3-wipe-stage relative w-full"
                  >
                    <img
                      src={sp().beforeSrc}
                      alt={`${sp().name} before`}
                      onLoad={(e) => reportDims(e.currentTarget)}
                      class="pixel-crisp pointer-events-none block max-h-[68vh] w-full object-contain"
                      draggable={false}
                    />
                    <img
                      src={sp().afterSrc}
                      alt={`${sp().name} after`}
                      class="pixel-crisp pointer-events-none absolute inset-0 block h-full w-full object-contain"
                      style={{ "clip-path": `inset(0 0 0 ${split()}%)` }}
                      draggable={false}
                    />
                    <div class="bof3-wipe-line z-10" style={{ left: `${split()}%` }} />
                    <div
                      class="bof3-handle pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${split()}%` }}
                      aria-hidden="true"
                    >
                      <MoveHorizontal class="size-4" />
                    </div>
                  </div>
                </Show>

                <Show when={inspectMode() === "diff"}>
                  <div
                    class="relative w-full"
                    style={{
                      filter:
                        diffGain() > 1
                          ? `brightness(${diffGain()}) contrast(${1 + (diffGain() - 1) * 0.25})`
                          : undefined,
                    }}
                  >
                    <img
                      src={sp().beforeSrc}
                      alt={`${sp().name} before`}
                      onLoad={(e) => reportDims(e.currentTarget)}
                      class="pixel-crisp block max-h-[68vh] w-full object-contain"
                      draggable={false}
                    />
                    <img
                      src={sp().afterSrc}
                      alt={`${sp().name} after`}
                      class="pixel-crisp pointer-events-none absolute inset-0 block h-full w-full object-contain"
                      style={{ "mix-blend-mode": "difference" }}
                      draggable={false}
                    />
                  </div>
                  <div class="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/80 px-2 py-0.5 text-[10px] text-white">
                    <span>Boost:</span>
                    <For each={DIFF_GAINS}>
                      {(g) => (
                        <button
                          type="button"
                          class="cursor-pointer rounded px-1.5 py-0.25 tabular-nums"
                          classList={{ "bg-rose-500 text-white font-semibold": diffGain() === g }}
                          onClick={() => setDiffGain(g)}
                        >
                          {g}x
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </div>

              {/* Individual Visual Bug Checklist */}
              <div class="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                {[
                  ["Shadows preserved", sp().checklist.shadowsPreserved],
                  ["Grounded position", sp().checklist.groundedAnchor],
                  ["No stray pixels", sp().checklist.noStrayPixels],
                  ["Vanilla exact", sp().checklist.vanillaParity],
                ].map(([label, ok]) => (
                  <div
                    class="flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-medium"
                    classList={{
                      "border-emerald-500/30 bg-emerald-500/10 text-emerald-300": Boolean(ok),
                      "border-amber-500/35 bg-amber-500/10 text-amber-300": !ok,
                    }}
                  >
                    <Show when={ok} fallback={<XCircle class="size-3.5 shrink-0" />}>
                      <CheckCircle2 class="size-3.5 shrink-0" />
                    </Show>
                    <span class="truncate">{label as string}</span>
                  </div>
                ))}
              </div>

              {/* Honest Audit Finding */}
              <div
                class="flex items-start gap-2 rounded-lg border p-2.5 text-xs leading-relaxed"
                classList={{
                  "border-emerald-500/25 bg-emerald-500/5 text-ink": sp().status === "Verified",
                  "border-amber-500/35 bg-amber-500/8 text-ink": sp().status !== "Verified",
                }}
              >
                <Show
                  when={sp().status === "Verified"}
                  fallback={<AlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-400" />}
                >
                  <CheckCircle2 class="mt-0.5 size-4 shrink-0 text-emerald-400" />
                </Show>
                <div>
                  <span class="font-semibold">Notes: </span>
                  <span class="text-mute">{sp().finding}</span>
                </div>
              </div>
            </div>
          );
        }}
      </Show>

      {/* Expandable queue of spells waiting for review */}
      <Show when={props.manifest.pendingSlots.length > 0}>
        <Collapsible open={pendingOpen()} onOpenChange={setPendingOpen}>
          <Collapsible.Trigger class="btn-icon w-full justify-between rounded-lg px-3 py-2 text-left text-xs whitespace-normal">
            <span class="min-w-0">
              Remaining spells queued for review (
              {props.manifest.coverageSummary.cataloguedActionIds - stats().total})
            </span>
            <ChevronDown
              class="size-3.5 transition-transform"
              classList={{ "rotate-180": pendingOpen() }}
            />
          </Collapsible.Trigger>
          <Collapsible.Content class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={props.manifest.pendingSlots}>
              {(slot) => (
                <div class="rounded-lg border border-line bg-panel p-2.5 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-ink">{slot.element}</span>
                    <span class="text-[10px] text-amber-300">{slot.family}</span>
                  </div>
                  <p class="mt-1 text-[11px] text-mute">{slot.examples}</p>
                </div>
              )}
            </For>
          </Collapsible.Content>
        </Collapsible>
      </Show>
    </section>
  );
}
