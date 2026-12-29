import { Select } from "@kobalte/core/select";
import { Tabs } from "@kobalte/core/tabs";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Diff,
  Grid2x2,
  LayoutGrid,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  Play,
  SlidersHorizontal,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, lazy, onCleanup, Show, Suspense } from "solid-js";
import type { StageMediaInfo } from "./CompareStage.tsx";

const LightboxModal = lazy(() =>
  import("./LightboxModal.tsx").then((m) => ({ default: m.LightboxModal })),
);
import type { MatrixDataset, MatrixScene, PreviewEntry, PreviewTrack } from "./model.ts";
import { buildMatrixRepro } from "./repro.ts";
import { RunInGamePopover } from "./RunInGamePopover.tsx";
import { ShareMenu } from "./ShareMenu.tsx";
import { copyToClipboard } from "./toast.tsx";
import {
  buildShareUrl,
  clampSplit,
  resolveAbsoluteAssetUrl,
  type UrlState,
  type ViewMode,
} from "./urlState.ts";

export function MatrixView(props: {
  datasets: MatrixDataset[];
  urlState: UrlState;
  onUpdateUrl: (updater: Partial<UrlState> | ((prev: UrlState) => UrlState), push?: boolean) => void;
  onMediaInfo?: (info: StageMediaInfo | null) => void;
  onRenderLive?: () => void;
  onRegisterOpenLightbox?: (fn: () => void) => void;
}) {
  const [lightboxOpen, setLightboxOpen] = createSignal(false);
  const [lightboxMode, setLightboxMode] = createSignal<ViewMode>("slider");
  const [dragging, setDragging] = createSignal(false);
  const [hoverScrub, setHoverScrub] = createSignal(false);
  const [dimsA, setDimsA] = createSignal<{ w: number; h: number } | null>(null);
  const [dimsB, setDimsB] = createSignal<{ w: number; h: number } | null>(null);
  let wipeStageRef: HTMLDivElement | undefined;
  let tileDownX = 0;
  let tileDownY = 0;

  const onTilePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    tileDownX = e.clientX;
    tileDownY = e.clientY;
  };

  const openMatrixTileLightbox = (permId?: string, mode: ViewMode = "slider") => {
    if (permId && permId !== activeB() && permId !== activeA()) {
      props.onUpdateUrl({ b: permId });
    }
    setLightboxMode(mode);
    setLightboxOpen(true);
  };

  createEffect(() => {
    props.onRegisterOpenLightbox?.(() =>
      openMatrixTileLightbox(undefined, isAspectRatioCompare() ? "side" : "slider"),
    );
  });

  createEffect(() => {
    const d = dimsB() ?? dimsA();
    props.onMediaInfo?.(d ? { width: d.w, height: d.h } : null);
  });

  const formatRatio = (d: { w: number; h: number } | null) => {
    if (!d || d.h <= 0) return "";
    const ratio = d.w / d.h;
    const known: [number, string][] = [
      [4 / 3, "4:3"],
      [3 / 2, "3:2"],
      [16 / 10, "16:10"],
      [16 / 9, "16:9"],
      [21 / 9, "21:9"],
      [32 / 9, "32:9"],
      [4, "4:1"],
    ];
    let best = `${ratio.toFixed(2)}:1`;
    for (const [val, label] of known) {
      if (Math.abs(ratio - val) < 0.08) {
        best = label;
        break;
      }
    }
    return `${d.w}x${d.h} (${best})`;
  };

  const activeDataset = createMemo<MatrixDataset | undefined>(() => {
    const id = props.urlState.ds;
    return props.datasets.find((d) => d.id === id) ?? props.datasets[0];
  });

  const isAspectRatioCompare = createMemo(() => {
    if (activeDataset()?.compareKind === "aspect-ratio") return true;
    const a = dimsA();
    const b = dimsB();
    if (!a || !b || a.h <= 0 || b.h <= 0) return false;
    return Math.abs(a.w / a.h - b.w / b.h) > 0.05;
  });

  const activeSceneIndex = createMemo(() => {
    const ds = activeDataset();
    if (!ds) return 0;
    const idx = ds.scenes.findIndex((s) => s.id === props.urlState.scene);
    return idx >= 0 ? idx : 0;
  });

  const activeScene = createMemo(() => activeDataset()?.scenes[activeSceneIndex()]);

  const activeScale = createMemo(() => {
    const ds = activeDataset();
    const scene = activeScene();
    if (!ds || !scene) return "1x";
    const requested = props.urlState.scale;
    if (requested && scene.scales[requested]) return requested;
    return ds.scales.find((s) => Boolean(scene.scales[s])) ?? "1x";
  });

  const availablePermutations = createMemo(() => {
    const ds = activeDataset();
    const scene = activeScene();
    if (!ds || !scene) return [];
    const scaleMap = scene.scales[activeScale()] ?? {};
    return ds.permutations.filter((p) => Boolean(scaleMap[p.id]));
  });

  const activeA = createMemo(() => {
    const avail = availablePermutations();
    const ds = activeDataset();
    if (avail.length === 0) return null;
    const req = props.urlState.a;
    if (req && avail.some((p) => p.id === req)) return req;
    if (ds && avail.some((p) => p.id === ds.defaultA)) return ds.defaultA;
    return avail[0]?.id ?? null;
  });

  const activeB = createMemo(() => {
    const avail = availablePermutations();
    const ds = activeDataset();
    if (avail.length === 0) return null;
    const req = props.urlState.b;
    if (req && avail.some((p) => p.id === req)) return req;
    if (ds && avail.some((p) => p.id === ds.defaultB)) return ds.defaultB;
    return avail[avail.length - 1]?.id ?? avail[0]?.id ?? null;
  });

  const activeMulti = createMemo(() => {
    const avail = availablePermutations();
    const availIds = new Set(avail.map((p) => p.id));
    const req = props.urlState.multi.filter((id) => availIds.has(id));
    if (req.length >= 2) return req;
    const ds = activeDataset();
    const defaults = (ds?.defaultMulti ?? []).filter((id) => availIds.has(id));
    if (defaults.length >= 2) return defaults;
    return avail.slice(0, 4).map((p) => p.id);
  });

  const permLabel = (id: string | null) =>
    activeDataset()?.permutations.find((p) => p.id === id)?.label ?? id ?? "";

  const permSrc = (id: string | null) => {
    if (!id) return "";
    return activeScene()?.scales[activeScale()]?.[id] ?? "";
  };

  const updateSplitFromClientX = (clientX: number) => {
    const el = wipeStageRef;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    const next = clampSplit(Math.round(pct * 10) / 10);
    if (next !== props.urlState.split) {
      props.onUpdateUrl({ split: next });
    }
  };

  const onWipePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const el = e.currentTarget as HTMLDivElement;
    el.setPointerCapture?.(e.pointerId);
    setDragging(true);
    updateSplitFromClientX(e.clientX);
  };

  const onWipePointerMove = (e: PointerEvent) => {
    if (dragging()) {
      updateSplitFromClientX(e.clientX);
    } else if (hoverScrub() && e.pointerType === "mouse") {
      updateSplitFromClientX(e.clientX);
    }
  };

  const onWipePointerUp = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLDivElement;
    if (el.hasPointerCapture?.(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  // Keyboard navigation for scenes (Left/Right), Space flip, Z zoom, Pixel Crisp (P)
  createEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (lightboxOpen() || document.querySelector('[role="dialog"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      const role = target?.getAttribute("role");
      if (tag === "input" || tag === "select" || tag === "textarea" || tag === "img-comparison-slider") {
        return;
      }
      if (event.key === " " && (tag === "button" || tag === "a" || role === "tab" || role === "option")) {
        return;
      }
      const ds = activeDataset();
      if (!ds) return;
      if (event.key === "ArrowLeft" && activeSceneIndex() > 0) {
        event.preventDefault();
        const prev = ds.scenes[activeSceneIndex() - 1];
        if (prev) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: prev.id });
      } else if (event.key === "ArrowRight" && activeSceneIndex() < ds.scenes.length - 1) {
        event.preventDefault();
        const next = ds.scenes[activeSceneIndex() + 1];
        if (next) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: next.id });
      } else if (event.key === " " && props.urlState.layout === "slider") {
        event.preventDefault();
        props.onUpdateUrl({ a: activeB(), b: activeA() });
      } else if ((event.key === "d" || event.key === "D") && props.urlState.layout === "slider") {
        event.preventDefault();
        setLightboxMode("diff");
        setLightboxOpen(true);
      } else if ((event.key === "z" || event.key === "Z") && props.urlState.layout === "slider") {
        event.preventDefault();
        setLightboxMode("slider");
        setLightboxOpen(true);
      } else if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }));
      } else if ((event.key === "h" || event.key === "H") && props.urlState.layout === "slider") {
        event.preventDefault();
        setHoverScrub((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const selectDataset = (ds: MatrixDataset) => {
    props.onUpdateUrl({
      view: "matrix",
      ds: ds.id,
      scene: ds.scenes[0]?.id ?? null,
      a: ds.defaultA,
      b: ds.defaultB,
      scale: ds.scales[0] ?? "1x",
      multi: ds.defaultMulti,
      split: 50,
    });
  };

  const toggleMultiPerm = (permId: string) => {
    const current = activeMulti();
    const exists = current.includes(permId);
    if (exists && current.length <= 2) return; // keep at least 2 tiles in grid
    const next = exists ? current.filter((id) => id !== permId) : [...current, permId];
    props.onUpdateUrl({
      view: "matrix",
      ds: activeDataset()?.id ?? null,
      scene: activeScene()?.id ?? null,
      layout: "grid",
      multi: next,
    });
  };

  const copyMatrixLink = () => {
    const ds = activeDataset();
    const scene = activeScene();
    const url = buildShareUrl(window.location.href, {
      project: ds?.project ?? "enhanced",
      view: "matrix",
      ds: ds?.id ?? null,
      scene: scene?.id ?? null,
      layout: props.urlState.layout,
      a: activeA(),
      b: activeB(),
      multi: activeMulti(),
      scale: activeScale(),
      split: props.urlState.split,
      pixel: props.urlState.pixel,
    });
    void copyToClipboard(url, "Matrix comparison link copied");
  };

  const reproSnippet = createMemo(() => {
    const ds = activeDataset();
    const scene = activeScene();
    if (!ds || !scene) return null;
    const permId = props.urlState.layout === "grid"
      ? activeMulti()[activeMulti().length - 1] ?? activeB()
      : activeB();
    return buildMatrixRepro(ds, scene, permId, activeScale());
  });

  // Synthetic entry + track for LightboxModal inspection
  const lightboxBundle = createMemo<{ track: PreviewTrack; entry: PreviewEntry } | null>(() => {
    const ds = activeDataset();
    const scene = activeScene();
    const aId = activeA();
    const bId = activeB();
    if (!ds || !scene || !aId || !bId) return null;

    const entry: PreviewEntry = {
      id: scene.id,
      trackId: ds.id,
      title: `${scene.label} (${activeScale()})`,
      category: "Modern Assets",
      kind: "compare",
      scene: scene.subtitle,
      preset: `${permLabel(aId)} vs ${permLabel(bId)}`,
      settings: [
        { key: "dataset", label: "dataset", value: ds.title },
        { key: "scale", label: "scale", value: activeScale() },
      ],
      metrics: [],
      pairs: [
        {
          id: "default",
          label: `${permLabel(aId)} vs ${permLabel(bId)}`,
          beforeSrc: permSrc(aId),
          afterSrc: permSrc(bId),
          beforeLabel: permLabel(aId),
          afterLabel: permLabel(bId),
        },
      ],
      renders: [],
    };

    const track: PreviewTrack = {
      id: ds.id,
      project: ds.project,
      title: ds.title,
      category: "Modern Assets",
      entries: ds.scenes.map((s) => ({
        ...entry,
        id: s.id,
        title: `${s.label} (${activeScale()})`,
      })),
    };

    return { track, entry };
  });

  return (
    <div class="flex min-w-0 flex-1 flex-col gap-3 px-3 py-3 sm:gap-3.5 sm:px-4">
      {/* Dataset selector tabs */}
      <div class="flex min-w-0 flex-col gap-2 border-b border-line/80 pb-2.5">
        <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <Tabs
            value={activeDataset()?.id ?? ""}
            onChange={(id) => {
              const ds = props.datasets.find((d) => d.id === id);
              if (ds) selectDataset(ds);
            }}
            class="min-w-0 max-w-full"
          >
            <Tabs.List class="strip-scroll gap-1.5" aria-label="Comparison datasets">
              <For each={props.datasets}>
                {(ds) => (
                  <Tabs.Trigger value={ds.id} class="btn shrink-0 text-xs">
                    <span>{ds.title}</span>
                    <span class="rounded bg-track px-1.25 py-0.25 text-[11px] text-mute tabular-nums">
                      {ds.scenes.length}
                    </span>
                  </Tabs.Trigger>
                )}
              </For>
            </Tabs.List>
          </Tabs>

          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={props.onRenderLive}>
              {(renderLive) => (
                <button
                  type="button"
                  class="btn-icon border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  onClick={() => renderLive()()}
                  title="Render this matrix scene live in Studio"
                >
                  <Play class="size-3.5 fill-current" />
                  <span>Play Live</span>
                </button>
              )}
            </Show>
            <Show when={reproSnippet()}>
              {(snippet) => <RunInGamePopover snippet={snippet()} />}
            </Show>
            <ShareMenu
              accent={true}
              label="Share"
              payload={{
                title: `${activeDataset()?.title ?? "Matrix"}: ${activeScene()?.label ?? ""}`,
                domain: "Compare Matrix",
                pairLabel: `${permLabel(activeA())} vs ${permLabel(activeB())}`,
                preset: activeScale(),
                cli: reproSnippet()?.cli,
                urlState: {
                  project: activeDataset()?.project ?? "enhanced",
                  view: "matrix",
                  ds: activeDataset()?.id ?? null,
                  scene: activeScene()?.id ?? null,
                  layout: props.urlState.layout,
                  a: activeA(),
                  b: activeB(),
                  multi: activeMulti(),
                  scale: activeScale(),
                  split: props.urlState.split,
                  pixel: props.urlState.pixel,
                },
                imagePath: permSrc(activeB()),
                beforeImagePath: permSrc(activeA()),
              }}
            />
          </div>
        </div>

        <Show when={activeDataset()}>
          {(ds) => <p class="text-sm text-mute">{ds().summary}</p>}
        </Show>
      </div>

      {/* Control Deck: Scene Picker + Layout + Scale + Pixel + Permutations */}
      <Show when={activeDataset() && activeScene()}>
        <div class="card flex min-w-0 flex-col gap-3 p-3 sm:p-3.5">
          <div class="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            {/* Scene selector with prev/next */}
            <div class="grid w-full min-w-0 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-1.5 sm:flex sm:w-auto">
              <button
                type="button"
                class="btn-icon shrink-0 px-1.5"
                disabled={activeSceneIndex() <= 0}
                classList={{ "opacity-40 pointer-events-none": activeSceneIndex() <= 0 }}
                onClick={() => {
                  const ds = activeDataset();
                  const prev = ds?.scenes[activeSceneIndex() - 1];
                  if (ds && prev) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: prev.id });
                }}
                title="Previous scene (Left Arrow)"
                aria-label="Previous scene"
              >
                <ChevronLeft class="size-4" />
              </button>

              <Select<MatrixScene>
                options={activeDataset()?.scenes ?? []}
                optionValue="id"
                optionTextValue="label"
                value={activeScene()}
                onChange={(next) => {
                  const ds = activeDataset();
                  if (ds && next) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: next.id });
                }}
                itemComponent={(itemProps) => (
                  <Select.Item
                    item={itemProps.item}
                    class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-1.5 text-sm text-ink outline-none data-[highlighted]:bg-accent/15 data-[highlighted]:text-accent data-[selected]:font-semibold sm:min-h-0 sm:text-xs"
                  >
                    <Select.ItemLabel class="truncate">
                      {itemProps.item.rawValue.label}
                      <Show when={itemProps.item.rawValue.subtitle}>
                        {(sub) => <span class="ml-1 text-mute">({sub()})</span>}
                      </Show>
                    </Select.ItemLabel>
                    <Select.ItemIndicator>
                      <Check class="size-3.5 shrink-0 text-accent" />
                    </Select.ItemIndicator>
                  </Select.Item>
                )}
              >
                <Select.Trigger
                  aria-label="Select scene"
                  class="touch-target flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-lg border border-line bg-bg px-2.5 py-1.5 text-sm font-medium text-ink transition-colors hover:border-accent sm:w-auto sm:max-w-[20rem] sm:py-1"
                >
                  <Select.Value<MatrixScene> class="block min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                    {(state) => {
                      const s = state.selectedOption();
                      return `${activeSceneIndex() + 1}. ${s.label}${s.subtitle ? ` (${s.subtitle})` : ""}`;
                    }}
                  </Select.Value>
                  <Select.Icon class="shrink-0 text-mute">
                    <ChevronDown class="size-4" />
                  </Select.Icon>
                </Select.Trigger>
                <Select.Portal>
                  <Select.Content class="z-50 max-h-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border border-line bg-card p-1 shadow-xl">
                    <Select.Listbox class="outline-none" />
                  </Select.Content>
                </Select.Portal>
              </Select>

              <button
                type="button"
                class="btn-icon shrink-0 px-1.5"
                disabled={activeSceneIndex() >= (activeDataset()?.scenes.length ?? 1) - 1}
                classList={{
                  "opacity-40 pointer-events-none":
                    activeSceneIndex() >= (activeDataset()?.scenes.length ?? 1) - 1,
                }}
                onClick={() => {
                  const ds = activeDataset();
                  const next = ds?.scenes[activeSceneIndex() + 1];
                  if (ds && next) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: next.id });
                }}
                title="Next scene (Right Arrow)"
                aria-label="Next scene"
              >
                <ChevronRight class="size-4" />
              </button>
            </div>

            {/* Layout + Scale + Pixel + Fullscreen */}
            <div class="flex flex-wrap items-center gap-1.5">
              <div class="flex items-center gap-1" role="group" aria-label="Comparison layout">
                <button
                  type="button"
                  class="btn-icon"
                  aria-pressed={props.urlState.layout === "slider"}
                  onClick={() => props.onUpdateUrl({ layout: "slider" })}
                >
                  <SlidersHorizontal class="size-3.5" />
                  <span>A vs B Wipe</span>
                </button>
                <button
                  type="button"
                  class="btn-icon"
                  aria-pressed={props.urlState.layout === "grid"}
                  onClick={() => props.onUpdateUrl({ layout: "grid" })}
                >
                  <LayoutGrid class="size-3.5" />
                  <span>Grid</span>
                </button>
              </div>

              <Show when={(activeDataset()?.scales.length ?? 0) > 1}>
                <div class="flex items-center gap-1 border-l border-line pl-1.5" role="group" aria-label="Zoom scale">
                  <For each={activeDataset()?.scales ?? []}>
                    {(sc) => {
                      const supported = () => Boolean(activeScene()?.scales[sc]);
                      return (
                        <button
                          type="button"
                          class="btn-icon px-2"
                          disabled={!supported()}
                          classList={{ "opacity-40 pointer-events-none": !supported() }}
                          aria-pressed={activeScale() === sc}
                          onClick={() => props.onUpdateUrl({ scale: sc })}
                        >
                          {sc}
                        </button>
                      );
                    }}
                  </For>
                </div>
              </Show>

              <button
                type="button"
                class="btn-icon"
                aria-pressed={props.urlState.pixel}
                onClick={() => props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))}
                title="Toggle sharp pixel scaling (P)"
              >
                <Grid2x2 class="size-3.5" />
                <span>Pixel Crisp</span>
              </button>

              <Show when={props.urlState.layout === "slider"}>
                <button
                  type="button"
                  class="btn-icon"
                  aria-pressed={hoverScrub()}
                  onClick={() => setHoverScrub((v) => !v)}
                  title="Move cursor to wipe (H)"
                >
                  <MousePointer2 class="size-3.5" />
                  <span class="max-sm:hidden">Hover</span>
                </button>
                <button
                  type="button"
                  class="btn-icon border-rose-500/45 text-rose-300"
                  onClick={() => {
                    setLightboxMode("diff");
                    setLightboxOpen(true);
                  }}
                  title="Highlight pixel differences (D)"
                >
                  <Diff class="size-3.5" />
                  <span>Diff</span>
                </button>
                <button
                  type="button"
                  class="btn-icon"
                  onClick={() => {
                    setLightboxMode("slider");
                    setLightboxOpen(true);
                  }}
                  title="Open fullscreen (zoom up to 8x)"
                >
                  <Maximize2 class="size-3.5" />
                  <span>Lightbox</span>
                </button>
              </Show>
            </div>
          </div>

          {/* Permutation selectors */}
          <Show
            when={props.urlState.layout === "slider"}
            fallback={
              <div class="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-xs">
                <span class="text-mute">Show (pick 2+):</span>
                <For each={availablePermutations()}>
                  {(perm) => {
                    const selected = () => activeMulti().includes(perm.id);
                    return (
                      <button
                        type="button"
                        class="btn-icon"
                        aria-pressed={selected()}
                        onClick={() => toggleMultiPerm(perm.id)}
                      >
                        {perm.label}
                      </button>
                    );
                  }}
                </For>
              </div>
            }
          >
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-medium text-mute">Left (A):</span>
                <For each={availablePermutations()}>
                  {(perm) => (
                    <button
                      type="button"
                      class="btn-icon"
                      aria-pressed={activeA() === perm.id}
                      onClick={() => props.onUpdateUrl({ a: perm.id })}
                    >
                      {perm.label}
                    </button>
                  )}
                </For>
              </div>

              <button
                type="button"
                class="btn-icon"
                title="Swap Left A and Right B"
                onClick={() =>
                  props.onUpdateUrl({
                    a: activeB(),
                    b: activeA(),
                  })
                }
              >
                <ArrowLeftRight class="size-3.5" />
                <span>Swap</span>
              </button>

              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-medium text-mute">Right (B):</span>
                <For each={availablePermutations()}>
                  {(perm) => (
                    <button
                      type="button"
                      class="btn-icon"
                      aria-pressed={activeB() === perm.id}
                      onClick={() => props.onUpdateUrl({ b: perm.id })}
                    >
                      {perm.label}
                    </button>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </div>

        {/* Clickable Active Scene Header + Comparison Stage */}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => openMatrixTileLightbox(undefined, isAspectRatioCompare() ? "side" : "slider")}
            class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 text-left text-sm font-semibold text-ink transition-colors hover:text-accent sm:text-base"
            title="Open fullscreen"
          >
            <span class="truncate">
              {activeScene()?.label}
              <Show when={activeScene()?.subtitle}>
                {(sub) => <span class="ml-1.5 font-normal text-mute">({sub()})</span>}
              </Show>
            </span>
            <Maximize2 class="size-3.5 shrink-0 text-mute transition-colors group-hover:text-accent" />
          </button>
          <span class="text-xs text-mute">
            Click a title or image to zoom fullscreen
          </span>
        </div>

        <Show
          when={props.urlState.layout === "slider"}
          fallback={
            <div
              class="grid grid-cols-1 gap-4"
              classList={{
                "md:grid-cols-2": activeMulti().length === 2 || activeMulti().length === 4,
                "md:grid-cols-3": activeMulti().length === 3,
                "md:grid-cols-2 xl:grid-cols-3": activeMulti().length >= 5,
              }}
            >
              <For each={activeMulti()}>
                {(permId) => (
                  <figure class="card flex flex-col gap-2 overflow-hidden p-3">
                    <div class="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => openMatrixTileLightbox(permId, "slider")}
                        class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 text-left font-semibold text-ink transition-colors hover:text-accent"
                        title={`Inspect ${activeScene()?.label ?? "scene"} (${permLabel(permId)}) in Fullscreen Lightbox`}
                      >
                        <span class="truncate">{permLabel(permId)}</span>
                        <Maximize2 class="size-3 shrink-0 text-mute transition-colors group-hover:text-accent" />
                      </button>
                      <button
                        type="button"
                        class="btn-icon px-1.5 py-0.5 text-[11px]"
                        onClick={() =>
                          void copyToClipboard(
                            resolveAbsoluteAssetUrl(window.location.href, permSrc(permId)),
                            `${permLabel(permId)} WebP URL copied`,
                          )
                        }
                      >
                        <Copy class="size-3" />
                        <span>Raw URL</span>
                      </button>
                    </div>
                    <div
                      onPointerDown={onTilePointerDown}
                      onPointerUp={(e) => {
                        if (Math.hypot(e.clientX - tileDownX, e.clientY - tileDownY) <= 5) {
                          openMatrixTileLightbox(permId, "slider");
                        }
                      }}
                      class="cursor-zoom-in overflow-hidden rounded-md border border-line bg-black select-none"
                    >
                      <img
                        src={permSrc(permId)}
                        alt={`${activeScene()?.label} (${permLabel(permId)})`}
                        class="block h-auto w-full object-contain"
                        classList={{ "pixel-crisp": props.urlState.pixel }}
                        draggable={false}
                      />
                    </div>
                  </figure>
                )}
              </For>
            </div>
          }
        >
          <Show
            when={!isAspectRatioCompare()}
            fallback={
              <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div
                  onPointerDown={onTilePointerDown}
                  onPointerUp={(e) => {
                    if (Math.hypot(e.clientX - tileDownX, e.clientY - tileDownY) <= 5) {
                      openMatrixTileLightbox(undefined, "side");
                    }
                  }}
                  class="relative flex min-h-[48vh] cursor-zoom-in flex-col items-center justify-center overflow-hidden rounded-xl border border-line bg-[#06090f] p-3 select-none"
                >
                  <img
                    src={permSrc(activeA())}
                    alt={`${activeScene()?.label} (${permLabel(activeA())})`}
                    onLoad={(e) =>
                      setDimsA({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                    }
                    class="block max-h-[68vh] max-w-full object-contain"
                    classList={{ "pixel-crisp": props.urlState.pixel }}
                    draggable={false}
                  />
                  <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-semibold text-white">
                    A: {permLabel(activeA())} {dimsA() ? `· ${formatRatio(dimsA())}` : ""}
                  </span>
                </div>
                <div
                  onPointerDown={onTilePointerDown}
                  onPointerUp={(e) => {
                    if (Math.hypot(e.clientX - tileDownX, e.clientY - tileDownY) <= 5) {
                      openMatrixTileLightbox(undefined, "side");
                    }
                  }}
                  class="relative flex min-h-[48vh] cursor-zoom-in flex-col items-center justify-center overflow-hidden rounded-xl border border-line bg-[#06090f] p-3 select-none"
                >
                  <img
                    src={permSrc(activeB())}
                    alt={`${activeScene()?.label} (${permLabel(activeB())})`}
                    onLoad={(e) =>
                      setDimsB({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                    }
                    class="block max-h-[68vh] max-w-full object-contain"
                    classList={{ "pixel-crisp": props.urlState.pixel }}
                    draggable={false}
                  />
                  <span class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/82 px-2.5 py-0.5 text-xs font-semibold text-accent">
                    B: {permLabel(activeB())} {dimsB() ? `· ${formatRatio(dimsB())}` : ""}
                  </span>
                </div>
              </div>
            }
          >
          <div
            ref={wipeStageRef}
            role="slider"
            tabIndex={0}
            aria-label={`Compare ${activeScene()?.label}: ${permLabel(activeA())} versus ${permLabel(activeB())}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.urlState.split)}
            data-dragging={dragging() ? "true" : "false"}
            data-split={Math.round(props.urlState.split)}
            onPointerDown={onWipePointerDown}
            onPointerMove={onWipePointerMove}
            onPointerUp={onWipePointerUp}
            onPointerCancel={onWipePointerUp}
            onDblClick={() => props.onUpdateUrl({ split: 50 })}
            class="bof3-wipe-stage relative mx-auto flex min-h-[58vh] w-full items-center justify-center overflow-hidden rounded-xl border border-line bg-[#06090f] shadow-xl focus-visible:outline-2 focus-visible:outline-accent"
          >
            <img
              src={permSrc(activeA())}
              alt={`${activeScene()?.label} (${permLabel(activeA())})`}
              onLoad={(e) =>
                setDimsA({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
              }
              class="pointer-events-none block h-auto w-full object-contain"
              classList={{ "pixel-crisp": props.urlState.pixel }}
              draggable={false}
            />
            <img
              src={permSrc(activeB())}
              alt={`${activeScene()?.label} (${permLabel(activeB())})`}
              onLoad={(e) =>
                setDimsB({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
              }
              class="pointer-events-none absolute inset-0 block h-full w-full object-contain"
              classList={{ "pixel-crisp": props.urlState.pixel }}
              style={{ "clip-path": `inset(0 0 0 ${props.urlState.split}%)` }}
              draggable={false}
            />

            <div class="bof3-wipe-line z-10" style={{ left: `${props.urlState.split}%` }} />
            <div
              class="bof3-handle pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${props.urlState.split}%` }}
              aria-hidden="true"
            >
              <MoveHorizontal class="size-4" />
            </div>

            <span
              class="pointer-events-none absolute top-2 left-2 z-10 max-w-[45%] truncate rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs transition-opacity duration-150 sm:top-3 sm:left-3 sm:px-3 sm:py-1 sm:text-xs"
              classList={{ "opacity-25": dragging() }}
            >
              A: {permLabel(activeA())}
            </span>
            <span
              class="pointer-events-none absolute top-2 right-2 z-10 max-w-[45%] truncate rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-semibold text-accent backdrop-blur-xs transition-opacity duration-150 sm:top-3 sm:right-3 sm:px-3 sm:py-1 sm:text-xs"
              classList={{ "opacity-25": dragging() }}
            >
              B: {permLabel(activeB())}
            </span>
          </div>
          </Show>
        </Show>
      </Show>

      {/* Fullscreen Synchronized Lightbox */}
      <Show when={lightboxOpen() && lightboxBundle()}>
        {(bundle) => (
          <Suspense>
            <LightboxModal
              track={bundle().track}
              entry={bundle().entry}
              mode={lightboxMode()}
              pairId={null}
              split={props.urlState.split}
              pixel={props.urlState.pixel}
              initialTime={null}
              onClose={() => setLightboxOpen(false)}
              onNavigate={(nextEntry) => {
                const ds = activeDataset();
                if (ds) props.onUpdateUrl({ view: "matrix", ds: ds.id, scene: nextEntry.id });
              }}
              onChangeMode={setLightboxMode}
              onChangePair={() => {}}
              onChangeSplit={(split) => props.onUpdateUrl({ split })}
              onTogglePixel={() =>
                props.onUpdateUrl((prev) => ({ ...prev, pixel: !prev.pixel }))
              }
              onCopyExactLink={copyMatrixLink}
              onCopyRawUrl={(src) =>
                void copyToClipboard(
                  resolveAbsoluteAssetUrl(window.location.href, src),
                  "Raw image URL copied",
                )
              }
            />
          </Suspense>
        )}
      </Show>
    </div>
  );
}
