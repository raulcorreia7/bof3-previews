import { Tabs } from "@kobalte/core/tabs";
import {
  Film,
  FolderGit2,
  Grid3x3,
  LayoutGrid,
  Monitor,
  Moon,
  Share2,
  Sun,
} from "lucide-solid";
import { createEffect, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js";
import { applyMode, type Mode, saveMode, storedMode, watchSystemScheme } from "../theme/apply.ts";
import { MatrixView } from "./MatrixView.tsx";
import type { MatrixDataset, PreviewTrack, ShortItem } from "./model.ts";
import { ShortsView } from "./ShortsView.tsx";
import { copyToClipboard, ToastHost } from "./toast.tsx";
import { TracksView } from "./TracksView.tsx";
import {
  type AppView,
  buildShareUrl,
  readWindowUrlState,
  subscribeUrlState,
  type UrlState,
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
}) {
  const [themeMode, setThemeModeState] = createSignal<Mode>(storedMode());
  const [urlState, setUrlState] = createSignal<UrlState>(readWindowUrlState());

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
        switchView("shorts");
      } else if (event.key === "2") {
        event.preventDefault();
        switchView("matrix");
      } else if (event.key === "3") {
        event.preventDefault();
        switchView("tracks");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      unsub();
      window.removeEventListener("keydown", onKeyDown);
    });
  });

  const switchView = (nextView: AppView) => {
    updateUrlState(
      (prev) => ({
        ...prev,
        view: nextView,
        short: nextView === "shorts" ? prev.short : null,
        item: nextView === "tracks" ? prev.item : null,
      }),
      true,
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const shareCurrentView = () => {
    const url = buildShareUrl(window.location.href, urlState());
    void copyToClipboard(url, "Current view link copied");
  };

  return (
    <div class="flex min-h-screen flex-col bg-bg text-ink">
      {/* Crisp Sticky Top Shell */}
      <header class="sticky top-0 z-30 border-b border-line bg-bg/92 backdrop-blur-md">
        <div class="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div class="min-w-0">
            <h1 class="text-base leading-tight font-bold tracking-tight sm:text-lg">
              Breath of Fire III visual previews
            </h1>
            <nav
              class="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-mute"
              aria-label="Site"
            >
              <a href="https://raulcorreia7.github.io/bof3-status/">Decompilation status</a>
              <span class="hidden sm:inline">
                2D-native remaster assets, modern lighting, spells &amp; VFX, boss widescreen
              </span>
            </nav>
          </div>

          {/* 3-Way Segmented View Switcher */}
          <Tabs
            value={urlState().view}
            onChange={(value) => switchView(value as AppView)}
            activationMode="automatic"
          >
            <Tabs.List
              class="inline-flex items-center rounded-lg border border-line bg-card p-0.5"
              aria-label="Preview workspace"
            >
              <Tabs.Trigger
                value="shorts"
                class="kb-seg-tab inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium"
                title="Showcase Shorts (1)"
              >
                <Film class="size-3.5" />
                <span>Shorts</span>
                <span class="rounded bg-black/15 px-1 text-[10px] tabular-nums">
                  {props.shorts.length}
                </span>
              </Tabs.Trigger>
              <Tabs.Trigger
                value="matrix"
                class="kb-seg-tab inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium"
                title="Compare Matrix (2)"
              >
                <Grid3x3 class="size-3.5" />
                <span>Compare Matrix</span>
                <span class="rounded bg-black/15 px-1 text-[10px] tabular-nums">
                  {props.datasets.length}
                </span>
              </Tabs.Trigger>
              <Tabs.Trigger
                value="tracks"
                class="kb-seg-tab inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium"
                title="PR Tracks (3)"
              >
                <FolderGit2 class="size-3.5" />
                <span>PR Tracks</span>
                <span class="rounded bg-black/15 px-1 text-[10px] tabular-nums">
                  {props.tracks.filter((t) => !t.archived).length}
                </span>
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs>

          {/* Layout Lab, Share & Theme */}
          <div class="flex items-center gap-1.5">
            <a
              href="./layout-lab/"
              class="btn px-2.5 py-1 text-xs"
              title="Open interactive 20-permutation native Layout Lab"
            >
              <LayoutGrid class="size-3.5" />
              <span class="max-sm:hidden">Layout Lab (20)</span>
            </a>
            <button
              type="button"
              class="btn border-accent/50 px-2.5 py-1 text-xs text-accent"
              onClick={shareCurrentView}
              title="Copy shareable URL for current view"
            >
              <Share2 class="size-3.5" />
              <span class="max-sm:hidden">Share</span>
            </button>
            <button
              type="button"
              class="btn px-2 py-1 text-xs"
              onClick={cycleTheme}
              title={`Theme: ${THEME_LABEL[themeMode()]}`}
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
              <span class="max-md:hidden">{THEME_LABEL[themeMode()]}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Active View — strictly separated, only the active view mounts */}
      <div class="flex-1">
        <Switch>
          <Match when={urlState().view === "shorts"}>
            <ShortsView
              shorts={props.shorts}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>
          <Match when={urlState().view === "matrix"}>
            <MatrixView
              datasets={props.datasets}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>
          <Match when={urlState().view === "tracks"}>
            <TracksView
              tracks={props.tracks}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>
        </Switch>
      </div>

      {/* Compact Footer & Keyboard Shortcut Bar */}
      <footer class="border-t border-line bg-card/40">
        <div class="mx-auto flex max-w-[90rem] flex-col gap-2.5 px-4 py-3.5 text-xs text-mute">
          <div
            class="hidden flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line/60 pb-2.5 sm:flex"
            aria-label="Keyboard shortcuts"
          >
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">1</kbd>
              <kbd class="kbd">2</kbd>
              <kbd class="kbd">3</kbd>
              <span class="ml-0.5">Views</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">←</kbd>
              <kbd class="kbd">→</kbd>
              <span class="ml-0.5">Case step</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">Space</kbd>
              <span class="ml-0.5">Compare flip</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">Z</kbd>
              <span class="ml-0.5">Zoom</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">P</kbd>
              <span class="ml-0.5">Pixel crisp</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">/</kbd>
              <span class="ml-0.5">Search tracks</span>
            </span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p>
              Static visual verification bundles rendered from clean-room tools. A fan project, not
              affiliated with Capcom. No game data is included.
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
        </div>
      </footer>

      <ToastHost />
    </div>
  );
}
