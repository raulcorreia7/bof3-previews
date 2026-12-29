import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Film,
  FolderGit2,
  Grid3x3,
  LayoutGrid,
  Monitor,
  Moon,
  Play,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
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
import { MatrixView } from "./MatrixView.tsx";
import type { MatrixDataset, PreviewTrack, ShortItem, SpellsManifest } from "./model.ts";
import { ShareMenu } from "./ShareMenu.tsx";
import { ShortsView } from "./ShortsView.tsx";
import { ToastHost } from "./toast.tsx";
import { TracksView } from "./TracksView.tsx";
import {
  type AppView,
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

interface HeroSlide {
  id: string;
  pr: string;
  eyebrow: string;
  title: string;
  summary: string;
  videoSrc?: string;
  posterSrc: string;
  gifSrc?: string;
  primaryLabel: string;
  secondaryLabel?: string;
  onPrimary: () => void;
  onSecondary?: () => void;
  shareUrlState?: Partial<UrlState>;
  href?: string;
}

export function PreviewsApp(props: {
  shorts: ShortItem[];
  datasets: MatrixDataset[];
  tracks: PreviewTrack[];
  spells?: SpellsManifest;
}) {
  const [themeMode, setThemeModeState] = createSignal<Mode>(storedMode());
  const [urlState, setUrlState] = createSignal<UrlState>(readWindowUrlState());
  const [heroIndex, setHeroIndex] = createSignal(0);
  const [heroMuted, setHeroMuted] = createSignal(true);
  const [heroPaused, setHeroPaused] = createSignal(false);
  let heroVideoRef: HTMLVideoElement | undefined;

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

  // Live gallery KPI counts
  const kpi = createMemo(() => {
    const activeTracks = props.tracks.filter((t) => !t.archived);
    const totalItems = activeTracks.reduce((sum, t) => sum + t.entries.length, 0);
    const matrixPerms = props.datasets.reduce(
      (sum, d) => sum + d.scenes.length * d.permutations.length,
      0,
    );
    return {
      tracks: activeTracks.length,
      items: totalItems,
      permutations: matrixPerms + 20, // matrix + 20 Layout Lab native permutations
      shorts: props.shorts.length,
    };
  });

  const findShort = (id: string) => props.shorts.find((s) => s.id === id);

  const heroSlides = createMemo<HeroSlide[]>(() => {
    const water = findShort("dynamic-water-fx");
    const gaist = findShort("gaist-corona-live");
    const lighting = findShort("lighting-shadows-showcase");
    const transitions = findShort("seamless-transitions");

    return [
      {
        id: "water-fx",
        pr: "#307",
        eyebrow: "Water & Atmosphere",
        title: "Dynamic Water FX & Auras",
        summary:
          "Periodic ocean current, caustics, refraction, night sky glints, translucent fishing sheets, and drifting mist with original ambient audio.",
        videoSrc: water?.videoSrc,
        posterSrc: water?.posterSrc ?? "./shorts/dynamic-water-fx-poster.webp",
        gifSrc: water?.gifSrc,
        primaryLabel: "Open Water Track",
        secondaryLabel: "Before / After Matrix",
        onPrimary: () =>
          updateUrlState({ view: "tracks", track: "dynamic-water-fx", cat: "All", item: null }, true),
        onSecondary: () =>
          updateUrlState({ view: "matrix", ds: "presets", scene: "gaist-duel", a: "vanilla", b: "diorama" }, true),
        shareUrlState: { view: "tracks", track: "dynamic-water-fx" },
      },
      {
        id: "gaist",
        pr: "#281",
        eyebrow: "Boss & Widescreen",
        title: "Gaist Wing Contours & Framing",
        summary:
          "Joint-relative full-wing contours across 41 shared retail poses, wide boss edge-anchor framing, and native 2+1 Guardian party HUD.",
        videoSrc: gaist?.videoSrc,
        posterSrc: gaist?.posterSrc ?? "./shorts/gaist-corona-live-poster.webp",
        gifSrc: gaist?.gifSrc,
        primaryLabel: "Inspect #281 Proofs",
        secondaryLabel: "Compare Presets",
        onPrimary: () =>
          updateUrlState({ view: "tracks", track: "gaist-contours", cat: "All", item: null }, true),
        onSecondary: () =>
          updateUrlState({ view: "matrix", ds: "presets", scene: "gaist-duel", a: "vanilla", b: "diorama" }, true),
        shareUrlState: { view: "tracks", track: "gaist-contours" },
      },
      {
        id: "lighting",
        pr: "#289 / #297 / #298",
        eyebrow: "Lighting & Shadows",
        title: "Lighting & Shadows Showcase",
        summary:
          "Black Ship #136 bounce, Filmic Neutral grading, outdoor sky-key bounds, 21 projected lamp mounts, and Dauna unlit lantern culling.",
        videoSrc: lighting?.videoSrc,
        posterSrc: lighting?.posterSrc ?? "./shorts/lighting-shadows-showcase-poster.webp",
        gifSrc: lighting?.gifSrc,
        primaryLabel: "Open Shadow Matrix",
        secondaryLabel: "Lighting Tracks",
        onPrimary: () =>
          updateUrlState({ view: "matrix", ds: "shadows", scene: "area-136", a: "0", b: "135" }, true),
        onSecondary: () =>
          updateUrlState({ view: "tracks", cat: "Lighting & Shadows", track: null, item: null }, true),
        shareUrlState: { view: "matrix", ds: "shadows", scene: "area-136", a: "0", b: "135" },
      },
      {
        id: "transitions",
        pr: "#309",
        eyebrow: "Transitions, Motion & Audio",
        title: "Seamless Scene & Battle Transitions",
        summary:
          "Matched VBlank strips across Dauna Mine battle, Yraall Momo, Cedar Woods and McNeil rooms, world map, party menu, and camp return.",
        videoSrc: transitions?.videoSrc,
        posterSrc: transitions?.posterSrc ?? "./shorts/seamless-transitions-poster.webp",
        gifSrc: transitions?.gifSrc,
        primaryLabel: "View Strips (#309)",
        secondaryLabel: "Zero-Judder (#299)",
        onPrimary: () =>
          updateUrlState({ view: "tracks", track: "seamless-transitions", cat: "All", item: null }, true),
        onSecondary: () =>
          updateUrlState({ view: "tracks", track: "camera-interp", cat: "All", item: null }, true),
        shareUrlState: { view: "tracks", track: "seamless-transitions" },
      },
      {
        id: "layout-lab",
        pr: "#302 / #306",
        eyebrow: "Interactive Lab (6 Domains)",
        title: "Unified BOF3 Interactive Lab",
        summary:
          "Six 1:1 non-stretchy sandboxes: 20 Native Layouts, Lighting & Shadows, Water/Sky/Weather, Spells & Auras, Game Feel & Web Audio DSP, and Widescreen Boss Framing.",
        posterSrc: "./og-card.png",
        primaryLabel: "Launch Interactive Lab",
        secondaryLabel: "Mods UI Track",
        href: "./layout-lab/",
        onPrimary: () => {
          window.location.href = "./layout-lab/";
        },
        onSecondary: () =>
          updateUrlState({ view: "tracks", track: "mods-ui", cat: "All", item: null }, true),
        shareUrlState: { view: "tracks", track: "mods-ui" },
      },
    ];
  });

  const activeSlide = createMemo(() => heroSlides()[heroIndex()] ?? heroSlides()[0]!);

  // Auto-advance hero spotlight every 7.5s while visible on Shorts home view
  createEffect(() => {
    if (heroPaused() || urlState().view !== "shorts" || urlState().short) return;
    const total = heroSlides().length;
    const id = window.setInterval(() => {
      setHeroIndex((i) => (i + 1) % total);
    }, 7500);
    onCleanup(() => window.clearInterval(id));
  });

  createEffect(() => {
    const v = heroVideoRef;
    if (v) v.muted = heroMuted();
  });

  const toggleHeroSound = () => {
    const next = !heroMuted();
    setHeroMuted(next);
    if (heroVideoRef) {
      heroVideoRef.muted = next;
      if (!next) void heroVideoRef.play()?.catch(() => {});
    }
  };

  return (
    <div class="flex min-h-screen flex-col bg-bg text-ink">
      {/* Crisp Sticky Top Shell - Unified 3-Item Nav: Showcase | Matrix | Interactive Lab */}
      <header class="sticky top-0 z-30 border-b border-line bg-bg/92 backdrop-blur-lg">
        <div class="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-2.5 sm:px-4 sm:py-2.5">
          <div class="min-w-0 flex-1 sm:flex-initial">
            <h1 class="flex items-center gap-2 text-base leading-tight font-bold tracking-tight sm:text-lg">
              <button
                type="button"
                onClick={() => updateUrlState({ view: "shorts", track: null, item: null, short: null }, true)}
                class="touch-target cursor-pointer truncate text-left transition-colors hover:text-accent"
              >
                <span class="sm:hidden">BOF3 previews</span>
                <span class="max-sm:hidden">Breath of Fire III visual previews</span>
              </button>
            </h1>
            <nav
              class="mt-0.5 hidden flex-wrap items-center gap-x-3 text-xs text-mute sm:flex"
              aria-label="Site"
            >
              <a href="https://raulcorreia7.github.io/bof3-status/">Decompilation status</a>
              <span class="hidden md:inline">
                Unified showcase: audio reels, before/after proofs, diff mode &amp; 20 native layouts
              </span>
            </nav>
          </div>

          {/* Share & Theme */}
          <div class="flex shrink-0 items-center gap-1.5 sm:order-3">
            <button
              type="button"
              class="btn px-2.5 py-1 text-xs"
              onClick={() => {
                if (urlState().view !== "tracks") {
                  updateUrlState({ view: "tracks", cat: "All", track: null }, true);
                }
                window.setTimeout(() => {
                  const input = document.querySelector<HTMLInputElement>('input[type="search"]');
                  input?.focus();
                  input?.select();
                }, 40);
              }}
              title="Search PR #, scene, domain, or setting (/)"
              aria-label="Search PR tracks"
            >
              <FolderGit2 class="size-3.5" />
              <span class="max-sm:hidden">Search PRs</span>
              <kbd class="kbd max-md:hidden">/</kbd>
            </button>
            <ShareMenu
              accent={true}
              label="Share"
              compact={false}
              payload={{
                title: "Breath of Fire III Visual Previews",
                subtitle: "Interactive before/after sliders, looping MP4/GIF shorts & 20 layouts",
                urlState: urlState(),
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
              <span class="max-md:hidden">{THEME_LABEL[themeMode()]}</span>
            </button>
          </div>

          {/* Unified 3-Item Navigation: Showcase | Matrix | Interactive Lab */}
          <nav class="w-full sm:order-2 sm:w-auto" aria-label="Primary navigation">
            <div class="grid w-full grid-cols-3 items-center rounded-xl border border-line bg-card/90 p-0.5 shadow-inner sm:inline-flex sm:w-auto">
              <button
                type="button"
                onClick={() => switchView("shorts")}
                data-selected={urlState().view === "shorts" || urlState().view === "tracks" ? "" : undefined}
                aria-pressed={urlState().view === "shorts" || urlState().view === "tracks"}
                class="kb-seg-tab inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap sm:gap-1.5 sm:px-3"
                title="Unified Showcase: Reels & PR Tracks (1)"
              >
                <Film class="size-3.5 shrink-0" />
                <span>Showcase</span>
                <span class="hidden rounded-full bg-black/15 px-1.5 text-[10px] tabular-nums sm:inline">
                  {kpi().tracks}
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchView("matrix")}
                data-selected={urlState().view === "matrix" ? "" : undefined}
                aria-pressed={urlState().view === "matrix"}
                class="kb-seg-tab inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap sm:gap-1.5 sm:px-3"
                title="Compare Matrix (2)"
              >
                <Grid3x3 class="size-3.5 shrink-0" />
                <span>Matrix</span>
                <span class="hidden rounded-full bg-black/15 px-1.5 text-[10px] tabular-nums sm:inline">
                  {props.datasets.length}
                </span>
              </button>
              <a
                href="./layout-lab/"
                class="kb-seg-tab inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap hover:no-underline sm:gap-1.5 sm:px-3"
                title="Open unified 6-domain BOF3 Interactive Lab (20 layouts, lighting, water, spells, game feel & audio, widescreen)"
              >
                <LayoutGrid class="size-3.5 shrink-0" />
                <span class="sm:hidden">Lab</span>
                <span class="max-sm:hidden">Interactive Lab</span>
                <span class="hidden rounded-full bg-black/15 px-1.5 text-[10px] tabular-nums sm:inline">
                  6
                </span>
              </a>
            </div>
          </nav>
        </div>
      </header>

      {/* Cinematic Hero Showcase on landing view */}
      <Show when={urlState().view === "shorts"}>
        <section
          class="mx-auto w-full max-w-[90rem] px-3 pt-4 sm:px-4 sm:pt-5"
          aria-label="Featured spotlight"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
        >
          <div class="relative overflow-hidden rounded-3xl border border-line bg-card/90 shadow-2xl">
            <div class="grid grid-cols-1 lg:grid-cols-12">
              {/* Spotlight Widescreen Media */}
              <div class="relative aspect-video w-full overflow-hidden bg-black lg:col-span-7 lg:aspect-auto lg:min-h-[22rem]">
                <Show
                  when={activeSlide().videoSrc}
                  fallback={
                    <img
                      src={activeSlide().posterSrc}
                      alt={activeSlide().title}
                      class="block h-full w-full object-cover"
                    />
                  }
                >
                  {(vSrc) => (
                    <video
                      ref={heroVideoRef}
                      src={vSrc()}
                      poster={activeSlide().posterSrc}
                      autoplay
                      loop
                      muted={heroMuted()}
                      playsinline
                      class="block h-full w-full object-cover"
                    />
                  )}
                </Show>

                {/* Subtle cinematic scrim */}
                <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25" />

                <div class="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                  <span class="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/72 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                    <Sparkles class="size-3 text-accent" />
                    <span>{activeSlide().eyebrow}</span>
                  </span>
                  <span class="rounded-full border border-accent/50 bg-accent/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                    {activeSlide().pr}
                  </span>
                </div>

                <Show when={activeSlide().videoSrc}>
                  <button
                    type="button"
                    onClick={toggleHeroSound}
                    aria-pressed={!heroMuted()}
                    class="touch-target absolute right-2.5 bottom-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/30 bg-black/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:border-accent hover:bg-black/90 sm:right-3 sm:bottom-3"
                  >
                    <Show when={heroMuted()} fallback={<Volume2 class="size-3.5 text-accent" />}>
                      <VolumeX class="size-3.5" />
                    </Show>
                    <span class="eq-bars" classList={{ "eq-bars-muted": heroMuted() }} aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span class="max-sm:hidden">{heroMuted() ? "Unmute audio" : "Sound On"}</span>
                    <span class="sm:hidden">{heroMuted() ? "Audio" : "On"}</span>
                  </button>
                </Show>

                {/* Subtle slide prev/next */}
                <div class="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 sm:bottom-3 sm:left-3">
                  <button
                    type="button"
                    onClick={() =>
                      setHeroIndex((i) => (i - 1 + heroSlides().length) % heroSlides().length)
                    }
                    aria-label="Previous spotlight"
                    class="flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/68 text-white backdrop-blur-sm hover:border-accent sm:size-9"
                  >
                    <ChevronLeft class="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroIndex((i) => (i + 1) % heroSlides().length)}
                    aria-label="Next spotlight"
                    class="flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/68 text-white backdrop-blur-sm hover:border-accent sm:size-9"
                  >
                    <ChevronRight class="size-4" />
                  </button>
                </div>
              </div>

              {/* Copy, KPIs & CTAs */}
              <div class="flex flex-col justify-between gap-3.5 p-4 sm:gap-4 sm:p-6 lg:col-span-5">
                <div class="flex flex-col gap-2">
                  <div class="strip-scroll items-center gap-1.5 text-[11px] font-medium text-mute">
                    <span class="shrink-0 rounded-full border border-line bg-bg/70 px-2.5 py-0.5 tabular-nums">
                      <strong class="text-ink">{kpi().tracks}</strong> Tracks
                    </span>
                    <span class="shrink-0 rounded-full border border-line bg-bg/70 px-2.5 py-0.5 tabular-nums">
                      <strong class="text-ink">{kpi().items}</strong> Proofs
                    </span>
                    <span class="shrink-0 rounded-full border border-line bg-bg/70 px-2.5 py-0.5 tabular-nums">
                      <strong class="text-ink">{kpi().permutations}</strong> Perms
                    </span>
                    <span class="shrink-0 rounded-full border border-line bg-bg/70 px-2.5 py-0.5 tabular-nums">
                      <strong class="text-ink">{kpi().shorts}</strong> Shorts
                    </span>
                  </div>

                  <h2 class="text-xl leading-tight font-bold tracking-tight text-ink sm:text-2xl">
                    {activeSlide().title}
                  </h2>
                  <p class="text-sm leading-relaxed text-mute">{activeSlide().summary}</p>
                </div>

                <div class="flex flex-col gap-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <Show
                      when={activeSlide().href}
                      fallback={
                        <button
                          type="button"
                          onClick={() => activeSlide().onPrimary()}
                          class="btn border-accent bg-accent px-4 py-2 text-xs font-semibold text-[#061321] hover:bg-accent/90 hover:text-[#061321] sm:text-sm"
                        >
                          <Play class="size-3.5 fill-current" />
                          <span>{activeSlide().primaryLabel}</span>
                          <ArrowRight class="size-3.5" />
                        </button>
                      }
                    >
                      {(href) => (
                        <a
                          href={href()}
                          class="btn border-accent bg-accent px-4 py-2 text-xs font-semibold text-[#061321] hover:bg-accent/90 hover:text-[#061321] hover:no-underline sm:text-sm"
                        >
                          <LayoutGrid class="size-3.5" />
                          <span>{activeSlide().primaryLabel}</span>
                          <ArrowRight class="size-3.5" />
                        </a>
                      )}
                    </Show>

                    <Show when={activeSlide().secondaryLabel && activeSlide().onSecondary}>
                      <button
                        type="button"
                        onClick={() => activeSlide().onSecondary?.()}
                        class="btn px-3 py-2 text-xs sm:text-sm"
                      >
                        <SlidersHorizontal class="size-3.5" />
                        <span>{activeSlide().secondaryLabel}</span>
                      </button>
                    </Show>

                    <ShareMenu
                      payload={{
                        title: activeSlide().title,
                        subtitle: activeSlide().summary,
                        pr: activeSlide().pr,
                        domain: activeSlide().eyebrow,
                        urlState: activeSlide().shareUrlState,
                        mp4Path: activeSlide().videoSrc,
                        gifPath: activeSlide().gifSrc,
                        imagePath: !activeSlide().videoSrc ? "og-card.png" : undefined,
                      }}
                    />
                  </div>

                  {/* Slide Switcher Pills */}
                  <div class="strip-scroll gap-1.5 pt-1" role="tablist" aria-label="Spotlight slides">
                    <For each={heroSlides()}>
                      {(slide, idx) => (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={heroIndex() === idx()}
                          onClick={() => setHeroIndex(idx())}
                          class="touch-target relative shrink-0 cursor-pointer overflow-hidden rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition sm:px-2.5 sm:text-[11px]"
                          classList={{
                            "border-accent/80 bg-accent/14 text-accent": heroIndex() === idx(),
                            "border-line bg-bg/60 text-mute hover:text-ink": heroIndex() !== idx(),
                          }}
                        >
                          <span>{slide.pr}</span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </div>
            </div>

            {/* Thin Auto-Advance Progress Line */}
            <Show when={!heroPaused() && !urlState().short}>
              <div class="h-0.5 w-full bg-line/40">
                <For each={[heroIndex()]}>
                  {() => <div class="hero-progress-bar h-full bg-accent/90" />}
                </For>
              </div>
            </Show>
          </div>
        </section>
      </Show>

      {/* Active View */}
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
              shorts={props.shorts}
              spells={props.spells}
              urlState={urlState()}
              onUpdateUrl={updateUrlState}
            />
          </Match>
        </Switch>
      </div>

      {/* Compact Footer & Keyboard Shortcut Bar */}
      <footer class="border-t border-line bg-card/45">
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
              <span class="ml-0.5">Step</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">Space</kbd>
              <span class="ml-0.5">Blink</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="kbd">D</kbd>
              <span class="ml-0.5">Pixel Diff</span>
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
              <span class="ml-0.5">Search</span>
            </span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p>
              Static visual verification bundles rendered from clean-room tools. All shorts carry
              original procedural ambient audio only (zero retail game audio). Not affiliated with
              Capcom.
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
