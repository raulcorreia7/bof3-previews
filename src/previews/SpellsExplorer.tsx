import { Collapsible } from "@kobalte/core/collapsible";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Columns2,
  Diff,
  Maximize2,
  MoveHorizontal,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
  XCircle,
} from "lucide-solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import {
  filterSpells,
  type PreviewEntry,
  SPELL_ELEMENTS,
  SPELL_STATUSES,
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
  onSelectSpell: (spellId: string | null) => void;
  onOpenLightbox: (entry: PreviewEntry, mode: ViewMode) => void;
}) {
  const [query, setQuery] = createSignal("");
  const [element, setElement] = createSignal<string>("All");
  const [family, setFamily] = createSignal<string>("All");
  const [status, setStatus] = createSignal<string>("All");
  const [inspectMode, setInspectMode] = createSignal<SpellViewMode>("gif");
  const [diffGain, setDiffGain] = createSignal<number>(4);
  const [split, setSplit] = createSignal(50);
  const [dragging, setDragging] = createSignal(false);
  const [pendingOpen, setPendingOpen] = createSignal(false);
  let wipeStageRef: HTMLDivElement | undefined;

  const families = createMemo(() => {
    const set = new Set<string>(["All"]);
    for (const s of props.manifest.spells) set.add(s.family);
    return [...set];
  });

  const filtered = createMemo(() =>
    filterSpells(props.manifest.spells, {
      q: query(),
      element: element(),
      family: family(),
      status: status(),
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
      ...(spell.vblank !== undefined ? [{ key: "vblank", label: "vblank", value: String(spell.vblank) }] : []),
      { key: "status", label: "status", value: spell.status },
    ],
    metrics: [
      ...(spell.changedPx !== undefined
        ? [{ key: "changed_px", label: "changed px", value: spell.changedPx.toLocaleString("en-US") }]
        : []),
      { key: "shadows", label: "shadows", value: spell.checklist.shadowsPreserved ? "pass" : "review" },
      { key: "anchor", label: "anchor", value: spell.checklist.groundedAnchor ? "pass" : "review" },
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

  const statusBadgeClass = (s: SpellItem["status"]) => {
    if (s === "Verified" || s === "Fixed") {
      return "border-emerald-500/35 bg-emerald-500/12 text-emerald-300";
    }
    return "border-amber-500/45 bg-amber-500/12 text-amber-300";
  };

  return (
    <section
      id="spells-explorer"
      class="card flex flex-col gap-4 border-accent/35 p-4"
      aria-label="Per-Spell VFX Individual Validator"
    >
      {/* Header & Coverage Pills */}
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="flex items-center gap-2 text-base font-bold text-ink sm:text-lg">
              <Sparkles class="size-4 text-accent" />
              <span>{props.manifest.title}</span>
            </h3>
            <span class="pr-badge">#282</span>
          </div>
          <p class="mt-1 text-xs leading-relaxed text-mute sm:text-sm">
            {props.manifest.coverageSummary.pendingAuditNote}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-medium tabular-nums">
          <span class="rounded-full border border-line bg-bg/75 px-2.5 py-0.5 text-ink">
            {stats().total} Captured
          </span>
          <span class="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
            {stats().verified} Verified
          </span>
          <span class="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-amber-300">
            {stats().anomaly} Needs Review
          </span>
          <span class="rounded-full border border-line bg-bg/75 px-2.5 py-0.5 text-mute">
            {props.manifest.coverageSummary.cataloguedActionIds} Action IDs
          </span>
        </div>
      </div>

      {/* Filters */}
      <div class="flex min-w-0 flex-col gap-2">
        <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div class="relative col-span-2 min-w-0 flex-1 sm:max-w-xs">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
            <input
              type="search"
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              placeholder="Filter spell ID, name, finding..."
              aria-label="Filter spells"
              class="w-full rounded-full border border-line bg-bg/80 py-1.5 pr-9 pl-8 text-sm text-ink placeholder:text-mute focus:border-accent focus:outline-none sm:py-1 sm:text-xs"
            />
            <Show when={query()}>
              <button
                type="button"
                class="absolute top-1/2 right-1 -translate-y-1/2 rounded p-2 text-mute hover:text-ink sm:p-0.5"
                onClick={() => setQuery("")}
                aria-label="Clear spell search"
              >
                <X class="size-3.5" />
              </button>
            </Show>
          </div>

          <select
            value={family()}
            onChange={(e) => setFamily(e.currentTarget.value)}
            aria-label="Filter by spell family"
            class="min-w-0 rounded-full border border-line bg-bg/80 px-3 py-1.5 text-sm text-ink sm:py-1 sm:text-xs"
          >
            <For each={families()}>
              {(f) => <option value={f}>{f === "All" ? "All Families" : f}</option>}
            </For>
          </select>

          <select
            value={status()}
            onChange={(e) => setStatus(e.currentTarget.value)}
            aria-label="Filter by QA status"
            class="min-w-0 rounded-full border border-line bg-bg/80 px-3 py-1.5 text-sm text-ink sm:py-1 sm:text-xs"
          >
            <For each={SPELL_STATUSES}>
              {(s) => <option value={s}>{s === "All" ? "All Statuses" : s}</option>}
            </For>
          </select>
        </div>

        {/* Element pills */}
        <div class="strip-scroll gap-1.5" role="group" aria-label="Filter spells by element">
          <For each={SPELL_ELEMENTS}>
            {(el) => (
              <button
                type="button"
                class="btn shrink-0 rounded-full px-3 py-0.5 text-xs sm:px-2.5 sm:text-[11px]"
                aria-pressed={element() === el}
                onClick={() => setElement(el)}
              >
                {el}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* Main Master/Detail Grid */}
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Individual Spell Selector List */}
        <div class="toc-scroll flex max-h-[44rem] flex-col gap-1.5 overflow-y-auto pr-1 lg:col-span-3">
          <Show
            when={filtered().length > 0}
            fallback={
              <div class="rounded-xl border border-line bg-bg/60 p-4 text-center text-xs text-mute">
                No captured spells match those filters yet.
                <button
                  type="button"
                  class="btn mt-2 text-xs"
                  onClick={() => {
                    setQuery("");
                    setElement("All");
                    setFamily("All");
                    setStatus("All");
                  }}
                >
                  Reset spell filters
                </button>
              </div>
            }
          >
            <For each={filtered()}>
              {(sp) => {
                const isSelected = () => activeSpell()?.id === sp.id;
                return (
                  <button
                    type="button"
                    onClick={() => props.onSelectSpell(sp.id)}
                    class="touch-target flex cursor-pointer flex-col gap-1 rounded-xl border p-2.5 text-left transition"
                    classList={{
                      "border-accent/80 bg-accent/12": isSelected(),
                      "border-line bg-bg/60 hover:border-accent/45": !isSelected(),
                    }}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-semibold text-xs text-ink">
                        <Show when={sp.abilityId !== null}>
                          <span class="mr-1 font-mono text-[10px] text-accent">
                            {String(sp.abilityId).padStart(3, "0")}
                          </span>
                        </Show>
                        {sp.name}
                      </span>
                      <span class={`rounded-full border px-1.5 py-0.25 text-[10px] font-medium ${statusBadgeClass(sp.status)}`}>
                        {sp.status === "Anomaly / Needs Review" ? "Review" : sp.status}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-[10px] text-mute">
                      <span>{sp.element}</span>
                      <span>·</span>
                      <span>{sp.family}</span>
                      <Show when={sp.vblank !== undefined}>
                        <span>·</span>
                        <span class="tabular-nums">vb {sp.vblank}</span>
                      </Show>
                    </div>
                  </button>
                );
              }}
            </For>
          </Show>
        </div>

        {/* Selected Spell Large Cinema Inspector Stage */}
        <div class="lg:col-span-9">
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
                <div class="flex flex-col gap-3 rounded-2xl border border-line bg-bg/65 p-3.5">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <Show when={sp().abilityId !== null}>
                          <span class="rounded-full border border-accent/40 bg-accent/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">
                            ID {String(sp().abilityId).padStart(3, "0")}
                          </span>
                        </Show>
                        <span class="rounded-full border border-line bg-card px-2 py-0.5 text-[10px] text-ink">
                          {sp().element}
                        </span>
                        <span class={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(sp().status)}`}>
                          {sp().status}
                        </span>
                      </div>
                      <h4 class="mt-1 text-base font-bold text-ink sm:text-lg">{sp().name}</h4>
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
                        <span>Slider</span>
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
                        title="Open in fullscreen Lightbox"
                        aria-label="Open spell in fullscreen Lightbox"
                      >
                        <Maximize2 class="size-3.5" />
                      </button>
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
                        }}
                      />
                    </div>
                  </div>

                  {/* Animated Loop / Side-by-Side / Slider / Diff Cinema Viewport */}
                  <div class="relative overflow-hidden rounded-xl border border-line bg-[#06090f]">
                    <Show when={inspectMode() === "gif"}>
                      <img
                        src={sp().gifSrc ?? sp().afterSrc}
                        alt={`${sp().name} animated before/after loop`}
                        class="pixel-crisp block h-auto w-full object-contain"
                      />
                      <span class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-[10px] font-medium text-white">
                        {sp().gifSrc
                          ? sp().gifSrc!.endsWith(".webp")
                            ? "Crisp Animated Loop (WebP)"
                            : "Crisp HD Loop (GIF)"
                          : "Still Frame (Modern)"}
                      </span>
                    </Show>

                    <Show when={inspectMode() === "side"}>
                      <div class="grid grid-cols-1 gap-2 p-2 md:grid-cols-2">
                        <div class="relative overflow-hidden rounded-lg border border-line bg-black">
                          <img
                            src={sp().beforeSrc}
                            alt={`${sp().name} before`}
                            class="pixel-crisp block h-auto w-full object-contain"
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
                            class="pixel-crisp block h-auto w-full object-contain"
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
                          class="pixel-crisp pointer-events-none block h-auto w-full object-contain"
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
                        <img src={sp().beforeSrc} alt={`${sp().name} before`} class="pixel-crisp block h-auto w-full object-contain" draggable={false} />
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
                      ["Grounded anchor/ring", sp().checklist.groundedAnchor],
                      ["No stray pixels", sp().checklist.noStrayPixels],
                      ["0-LSB Vanilla", sp().checklist.vanillaParity],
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
                    class="flex items-start gap-2 rounded-xl border p-2.5 text-xs leading-relaxed"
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
                      <span class="font-semibold">Visual audit note: </span>
                      <span class="text-mute">{sp().finding}</span>
                    </div>
                  </div>
                </div>
              );
            }}
          </Show>
        </div>
      </div>

      {/* Expandable Pending Audit Queue (spell-vfx-audit-astra handoff) */}
      <Show when={props.manifest.pendingSlots.length > 0}>
        <Collapsible open={pendingOpen()} onOpenChange={setPendingOpen}>
          <Collapsible.Trigger class="btn-icon w-full justify-between rounded-xl px-3 py-2 text-left text-xs whitespace-normal">
            <span class="min-w-0">
              Pending Audit Queue ({props.manifest.coverageSummary.cataloguedActionIds - stats().total} remaining action IDs for spell-vfx-audit-astra sweep)
            </span>
            <ChevronDown
              class="size-3.5 transition-transform"
              classList={{ "rotate-180": pendingOpen() }}
            />
          </Collapsible.Trigger>
          <Collapsible.Content class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={props.manifest.pendingSlots}>
              {(slot) => (
                <div class="rounded-xl border border-line bg-bg/60 p-2.5 text-xs">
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
