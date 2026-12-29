import { Select } from "@kobalte/core/select";
import {
  Check,
  ChevronDown,
  Grid3x3,
  Monitor,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-solid";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { applyMode, type Mode, saveMode, storedMode, watchSystemScheme } from "../theme/apply.ts";
import { LightboxModal } from "./LightboxModal.tsx";
import { MatrixView } from "./MatrixView.tsx";
import {
  type MatrixDataset,
  type PreviewEntry,
  type PreviewTrack,
  PROJECT_LABELS,
  type ProjectId,
  PROJECTS,
  type ShortItem,
  type SpellsManifest,
} from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { SpellsExplorer } from "./SpellsExplorer.tsx";
import { copyToClipboard, ToastHost } from "./toast.tsx";
import { TracksView } from "./TracksView.tsx";
import {
  type AppView,
  buildShareUrl,
  readWindowUrlState,
  resolveAbsoluteAssetUrl,
  subscribeUrlState,
  type UrlState,
  type ViewMode,
  writeWindowUrlState,
} from "./urlState.ts";

const NEXT_MODE: Record<Mode, Mode> = { auto: "light", light: "dark", dark: "auto" };
const THEME_LABEL: Record<Mode, string> = {
  auto: "Auto",
  light: "Light",
  dark: "Dark",
};

const FOOTER_LINKS = [
  { href: "https://raulcorreia7.github.io/bof3-status/", label: "Decompilation status" },
  { href: "https://github.com/raulcorreia7/bof3-previews", label: "This site's source" },
  { href: "https://github.com/raulcorreia7/bof3-player", label: "Audio player" },
];

export function PreviewsApp(props: {
  shorts: ShortItem[];
  datasets: MatrixDataset[];
  tracks: PreviewTrack[];
  spells?: SpellsManifest;
}) {
  const [themeMode, setThemeModeState] = createSignal<Mode>(storedMode());
  const [urlState, setUrlState] = createSignal<UrlState>(readWindowUrlState());
  const [spellLightbox, setSpellLightbox] = createSignal<{
    entry: PreviewEntry;
    mode: ViewMode;
  } | null>(null);

  createEffect(() => {
    applyMode(themeMode());
  });

  const stopWatchingScheme = watchSystemScheme(() => {
    if (themeMode() === "auto") applyMode("auto");
  });
  onCleanup(stopWatchingScheme);

  const cycleTheme = () => {
    const next = NEXT_MODE[themeMode()];
    setThemeModeState(next);
    saveMode(next);
  };

  // Dynamically derive available projects from manifests (zero hardcoded lists!)
  const availableProjects = createMemo<ProjectId[]>(() => {
    const present = new Set<ProjectId>();
    for (const t of props.tracks) if (!t.archived) present.add(t.project);
    for (const d of props.datasets) present.add(d.project);
    return PROJECTS.filter((p) => present.has(p));
  });

  // Resolve legacy ?short=<id> or ?track=<id> to owning project automatically
  const resolvedProject = createMemo<ProjectId>(() => {
    const st = urlState();
    if (st.track) {
      const foundTrack = props.tracks.find((t) => t.id === st.track);
      if (foundTrack) return foundTrack.project;
    }
    if (st.short) {
      const foundShort = props.shorts.find((s) => s.id === st.short);
      if (foundShort) return foundShort.project;
    }
    if (st.view === "matrix" && st.ds) {
      const foundDs = props.datasets.find((d) => d.id === st.ds);
      if (foundDs) return foundDs.project;
    }
    return availableProjects().includes(st.project)
      ? st.project
      : availableProjects()[0] ?? "enhanced";
  });

  const projectTracks = createMemo(() =>
    props.tracks.filter((t) => t.project === resolvedProject()),
  );
  const projectShorts = createMemo(() =>
    props.shorts.filter((s) => s.project === resolvedProject()),
  );
  const projectDatasets = createMemo(() =>
    props.datasets.filter((d) => d.project === resolvedProject()),
  );
  const projectHasSpells = createMemo(
    () => resolvedProject() === "enhanced" && Boolean(props.spells),
  );

  const effectiveView = createMemo<AppView>(() => {
    const v = urlState().view;
    if (v === "matrix" && projectDatasets().length === 0) return "compare";
    if (v === "spells" && !projectHasSpells()) return "compare";
    return v;
  });

  const updateUrlState = (
    updater: Partial<UrlState> | ((prev: UrlState) => UrlState),
    push = false,
  ) => {
    setUrlState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      writeWindowUrlState(next, push);
      return next;
    });
  };

  const switchProject = (project: ProjectId) => {
    updateUrlState(
      {
        project,
        view: "compare",
        cat: "All",
        q: "",
        track: null,
        short: null,
        item: null,
        ds: null,
        scene: null,
        spell: null,
      },
      true,
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const switchView = (nextView: AppView) => {
    updateUrlState(
      (prev) => ({
        ...prev,
        project: resolvedProject(),
        view: nextView,
        item: nextView === "compare" ? prev.item : null,
      }),
      true,
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  onMount(() => {
    const unsub = subscribeUrlState((next) => setUrlState(next));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target instanceof Element ? event.target : null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (event.key === "1") {
        event.preventDefault();
        switchView("compare");
      } else if (event.key === "2" && projectDatasets().length > 0) {
        event.preventDefault();
        switchView("matrix");
      } else if (event.key === "3" && projectHasSpells()) {
        event.preventDefault();
        switchView("spells");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      unsub();
      window.removeEventListener("keydown", onKeyDown);
    });
  });

  return (
    <div class="flex min-h-screen flex-col bg-bg text-ink">
      {/* Slim 52px Sticky Header: Brand + Project Switcher | Project-Scoped Tabs | Search, Share, Theme */}
      <header class="sticky top-0 z-30 border-b border-line bg-bg/94 backdrop-blur-lg">
        <div class="mx-auto flex max-w-[116rem] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
          {/* Brand + Dynamic Project Switcher */}
          <div class="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => switchProject(resolvedProject())}
              class="touch-target cursor-pointer truncate text-left text-sm font-bold tracking-tight text-ink transition-colors hover:text-accent sm:text-base"
            >
              BOF3 Previews
            </button>

            <Select<ProjectId>
              options={availableProjects()}
              value={resolvedProject()}
              onChange={(next) => {
                if (next && next !== resolvedProject()) switchProject(next);
              }}
              itemComponent={(itemProps) => (
                <Select.Item
                  item={itemProps.item}
                  class="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-ink outline-none data-[highlighted]:bg-accent/15 data-[highlighted]:text-accent data-[selected]:font-semibold sm:min-h-0"
                >
                  <Select.ItemLabel class="whitespace-nowrap">
                    {PROJECT_LABELS[itemProps.item.rawValue]}
                  </Select.ItemLabel>
                  <Select.ItemIndicator>
                    <Check class="size-3.5 shrink-0 text-accent" />
                  </Select.ItemIndicator>
                </Select.Item>
              )}
            >
              <Select.Trigger
                aria-label="Project selector"
                data-project-selector=""
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card/90 px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-accent/70 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Select.Value<ProjectId> class="whitespace-nowrap">
                  {(state) => PROJECT_LABELS[state.selectedOption()]}
                </Select.Value>
                <Select.Icon class="text-mute">
                  <ChevronDown class="size-3.5" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Content class="z-50 min-w-[10.5rem] rounded-lg border border-line bg-card p-1 shadow-xl">
                  <Select.Listbox class="outline-none" />
                </Select.Content>
              </Select.Portal>
            </Select>
          </div>

          {/* Project-Scoped View Tabs */}
          <nav
            class="inline-flex items-center rounded-lg border border-line bg-card/85 p-0.5"
            aria-label="View navigation"
          >
            <button
              type="button"
              onClick={() => switchView("compare")}
              data-selected={effectiveView() === "compare" ? "" : undefined}
              aria-pressed={effectiveView() === "compare"}
              class="kb-seg-tab inline-flex items-center gap-1.5 px-2.5 py-1 text-xs whitespace-nowrap"
              title="Compare Tracks & Motion (1)"
            >
              <SlidersHorizontal class="size-3.5" />
              <span>Compare</span>
            </button>

            <Show when={projectDatasets().length > 0}>
              <button
                type="button"
                onClick={() => switchView("matrix")}
                data-selected={effectiveView() === "matrix" ? "" : undefined}
                aria-pressed={effectiveView() === "matrix"}
                class="kb-seg-tab inline-flex items-center gap-1.5 px-2.5 py-1 text-xs whitespace-nowrap"
                title="Compare Matrix & Aspect Ratios (2)"
              >
                <Grid3x3 class="size-3.5" />
                <span>Matrix</span>
              </button>
            </Show>

            <Show when={projectHasSpells()}>
              <button
                type="button"
                onClick={() => switchView("spells")}
                data-selected={effectiveView() === "spells" ? "" : undefined}
                aria-pressed={effectiveView() === "spells"}
                class="kb-seg-tab inline-flex items-center gap-1.5 px-2.5 py-1 text-xs whitespace-nowrap"
                title="Per-Spell VFX Inspector (3)"
              >
                <Sparkles class="size-3.5" />
                <span>Spells</span>
              </button>
            </Show>
          </nav>

          {/* Search, Share & Theme */}
          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              class="btn px-2 py-1 text-xs"
              onClick={() => {
                if (effectiveView() !== "compare") {
                  switchView("compare");
                }
                window.setTimeout(() => {
                  const input = document.querySelector<HTMLInputElement>('input[type="search"]');
                  input?.focus();
                  input?.select();
                }, 40);
              }}
              title="Search tracks, PR #, or scene (/)"
              aria-label="Search"
            >
              <Search class="size-3.5" />
              <kbd class="kbd max-md:hidden">/</kbd>
            </button>

            <ShareMenu
              compact={true}
              payload={{
                title: `${PROJECT_LABELS[resolvedProject()]} Visual Previews`,
                urlState: { ...urlState(), project: resolvedProject(), view: effectiveView() },
                imagePath: "og-card.png",
              }}
            />

            <button
              type="button"
              class="btn px-2 py-1 text-xs"
              onClick={cycleTheme}
              title={`Theme: ${THEME_LABEL[themeMode()]}`}
              aria-label={`Cycle theme (current: ${THEME_LABEL[themeMode()]})`}
            >
              <Show when={themeMode() === "light"}>
                <Sun class="size-3.5" />
              </Show>
              <Show when={themeMode() === "dark"}>
                <Moon class="size-3.5" />
              </Show>
              <Show when={themeMode() === "auto"}>
                <Monitor class="size-3.5" />
              </Show>
            </button>
          </div>
        </div>
      </header>

      {/* Active Project-Scoped View */}
      <div class="flex-1">
        <Switch>
          <Match when={effectiveView() === "compare"}>
            <TracksView
              project={resolvedProject()}
              tracks={projectTracks()}
              shorts={projectShorts()}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>

          <Match when={effectiveView() === "matrix"}>
            <MatrixView
              datasets={projectDatasets()}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>

          <Match when={effectiveView() === "spells" && props.spells}>
            <main id="content" class="mx-auto max-w-[116rem] px-3 pt-4 pb-16 sm:px-4">
              <SpellsExplorer
                manifest={props.spells!}
                selectedSpellId={urlState().spell}
                onSelectSpell={(spellId) =>
                  updateUrlState({
                    project: "enhanced",
                    view: "spells",
                    spell: spellId,
                  })
                }
                onOpenLightbox={(entry, mode) => setSpellLightbox({ entry, mode })}
              />
            </main>
          </Match>
        </Switch>
      </div>

      {/* Spell Lightbox when opened from Spells tab */}
      <Show when={spellLightbox()}>
        {(target) => (
          <LightboxModal
            track={{
              id: "spell-vfx",
              project: "enhanced",
              title: "Spells & VFX",
              category: "Spells & VFX",
              entries: [target().entry],
            }}
            entry={target().entry}
            mode={target().mode}
            pairId={null}
            split={50}
            pixel={true}
            initialTime={null}
            onClose={() => setSpellLightbox(null)}
            onNavigate={() => {}}
            onChangeMode={(mode) => setSpellLightbox((prev) => (prev ? { ...prev, mode } : null))}
            onChangePair={() => {}}
            onChangeSplit={() => {}}
            onTogglePixel={() => {}}
            onCopyExactLink={() =>
              void copyToClipboard(
                buildShareUrl(window.location.href, {
                  project: "enhanced",
                  view: "spells",
                  spell: urlState().spell,
                }),
                "Spell link copied",
              )
            }
            onCopyRawUrl={(src) =>
              void copyToClipboard(
                resolveAbsoluteAssetUrl(window.location.href, src),
                "Raw image URL copied",
              )
            }
          />
        )}
      </Show>

      {/* Calm Minimal Footer */}
      <footer class="border-t border-line bg-card/40">
        <div class="mx-auto flex max-w-[116rem] flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-mute">
          <p>
            Real engine-rendered visual verification captures. All clips carry original procedural
            ambient audio only (zero retail game audio). Not affiliated with Capcom.
          </p>
          <nav class="flex flex-wrap gap-x-4 gap-y-1" aria-label="Project links">
            <For each={FOOTER_LINKS}>
              {(link) => (
                <a class="text-ink hover:underline" href={link.href}>
                  {link.label}
                </a>
              )}
            </For>
          </nav>
        </div>
      </footer>

      <ToastHost />
    </div>
  );
}
