import { Collapsible } from "@kobalte/core/collapsible";
import "img-comparison-slider";
import type { HTMLImgComparisonSliderElement } from "img-comparison-slider";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Diff,
  Maximize2,
  MoveHorizontal,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
  XCircle,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  filterSpells,
  type PreviewEntry,
  SPELL_ELEMENTS,
  SPELL_STATUSES,
  type SpellItem,
  type SpellsManifest,
} from "./model.ts";
import { RunInGamePopover } from "./RunInGamePopover.tsx";
import { ShareMenu } from "./ShareMenu.tsx";
import { clampSplit, type ViewMode } from "./urlState.ts";

type SpellViewMode = "gif" | "slider" | "diff";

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
  const [pendingOpen, setPendingOpen] = createSignal(false);
  let sliderRef: HTMLImgComparisonSliderElement | undefined;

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

  createEffect(() => {
    const el = sliderRef;
    if (el && Number(el.value) !== split()) el.value = split();
  });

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

  const buildSpellRepro = (spell: SpellItem) => {
    const idFlag = spell.abilityId !== null ? ` --ability-id ${spell.abilityId}` : "";
    const cli = `bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan${idFlag}`;
    const toml = [
      `# ${spell.name} (${spell.element} / ${spell.family})`,
      spell.vblank !== undefined ? `# vblank: ${spell.vblank}` : "# status aura",
      "[video]",
      spell.setting ?? 'spell_particles = "strong"',
      'scene_preset = "diorama"',
    ].join("\n");
    return {
      title: `${spell.name} (${spell.element})`,
      subtitle: spell.family,
      cli,
      toml,
    };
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
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[11rem] flex-1 sm:max-w-xs">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
            <input
              type="search"
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              placeholder="Filter spell ID, name, finding..."
              aria-label="Filter spells"
              class="w-full rounded-full border border-line bg-bg/80 py-1 pr-7 pl-8 text-xs text-ink placeholder:text-mute focus:border-accent focus:outline-none"
            />
            <Show when={query()}>
              <button
                type="button"
                class="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-mute hover:text-ink"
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
            class="rounded-full border border-line bg-bg/80 px-3 py-1 text-xs text-ink"
          >
            <For each={families()}>
              {(f) => <option value={f}>{f === "All" ? "All Families" : f}</option>}
            </For>
          </select>

          <select
            value={status()}
            onChange={(e) => setStatus(e.currentTarget.value)}
            aria-label="Filter by QA status"
            class="rounded-full border border-line bg-bg/80 px-3 py-1 text-xs text-ink"
          >
            <For each={SPELL_STATUSES}>
              {(s) => <option value={s}>{s === "All" ? "All Statuses" : s}</option>}
            </For>
          </select>
        </div>

        {/* Element pills */}
        <div class="flex flex-wrap gap-1" role="group" aria-label="Filter spells by element">
          <For each={SPELL_ELEMENTS}>
            {(el) => (
              <button
                type="button"
                class="btn rounded-full px-2.5 py-0.5 text-[11px]"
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
        <div class="flex flex-col gap-1.5 lg:col-span-4">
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
                    class="flex cursor-pointer flex-col gap-1 rounded-xl border p-2.5 text-left transition"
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

        {/* Selected Spell Rich Inspector */}
        <div class="lg:col-span-8">
          <Show when={activeSpell()}>
            {(sp) => {
              const repro = () => buildSpellRepro(sp());
              const entry = () => toPreviewEntry(sp());
              const shareUrlState = () => ({
                view: "tracks" as const,
                cat: "Spells & VFX" as const,
                track: sp().trackId ?? "spell-vfx",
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

                    <div class="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        class="btn-icon"
                        aria-pressed={inspectMode() === "gif"}
                        onClick={() => setInspectMode("gif")}
                      >
                        <Sparkles class="size-3.5" />
                        <span>Loop</span>
                      </button>
                      <button
                        type="button"
                        class="btn-icon"
                        aria-pressed={inspectMode() === "slider"}
                        onClick={() => setInspectMode("slider")}
                      >
                        <SlidersHorizontal class="size-3.5" />
                        <span>Slider</span>
                      </button>
                      <button
                        type="button"
                        class="btn-icon"
                        aria-pressed={inspectMode() === "diff"}
                        onClick={() => setInspectMode("diff")}
                      >
                        <Diff class="size-3.5" />
                        <span>Diff</span>
                      </button>
                      <button
                        type="button"
                        class="btn-icon"
                        onClick={() =>
                          props.onOpenLightbox(
                            entry(),
                            inspectMode() === "diff" ? "diff" : "slider",
                          )
                        }
                        title="Open in fullscreen Lightbox"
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

                  {/* Animated Loop / Slider / Diff Viewport */}
                  <div class="relative overflow-hidden rounded-xl border border-line bg-black">
                    <Show when={inspectMode() === "gif"}>
                      <img
                        src={sp().gifSrc ?? sp().afterSrc}
                        alt={`${sp().name} animated before/after loop`}
                        class="block h-auto w-full object-contain"
                      />
                      <span class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/78 px-2.5 py-0.5 text-[10px] font-medium text-white">
                        Animated Wipe Loop (GIF)
                      </span>
                    </Show>

                    <Show when={inspectMode() === "slider"}>
                      <img-comparison-slider
                        ref={sliderRef}
                        class="bof3-slider"
                        value={split()}
                        on:slide={(e: Event & { currentTarget: HTMLImgComparisonSliderElement }) =>
                          setSplit(clampSplit(Number(e.currentTarget.value)))
                        }
                        aria-label={`Compare ${sp().name}`}
                      >
                        <img slot="first" src={sp().beforeSrc} alt={`${sp().name} before`} class="block h-auto w-full object-contain" draggable={false} />
                        <img slot="second" src={sp().afterSrc} alt={`${sp().name} after`} class="block h-auto w-full object-contain" draggable={false} />
                        <div slot="handle" class="bof3-handle" aria-hidden="true">
                          <MoveHorizontal class="size-4" />
                        </div>
                      </img-comparison-slider>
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
                        <img src={sp().beforeSrc} alt={`${sp().name} before`} class="block h-auto w-full object-contain" draggable={false} />
                        <img
                          src={sp().afterSrc}
                          alt={`${sp().name} after`}
                          class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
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
