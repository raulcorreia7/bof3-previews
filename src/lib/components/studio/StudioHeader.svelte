<script lang="ts">
  import Grid3x3Icon from "@lucide/svelte/icons/grid-3x3";
  import HardDriveIcon from "@lucide/svelte/icons/hard-drive";
  import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
  import Minimize2Icon from "@lucide/svelte/icons/minimize-2";
  import MonitorIcon from "@lucide/svelte/icons/monitor";
  import MoonIcon from "@lucide/svelte/icons/moon";
  import PanelLeftCloseIcon from "@lucide/svelte/icons/panel-left-close";
  import PanelLeftOpenIcon from "@lucide/svelte/icons/panel-left-open";
  import PanelRightCloseIcon from "@lucide/svelte/icons/panel-right-close";
  import PanelRightOpenIcon from "@lucide/svelte/icons/panel-right-open";
  import PlayIcon from "@lucide/svelte/icons/play";
  import SearchIcon from "@lucide/svelte/icons/search";
  import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import SunIcon from "@lucide/svelte/icons/sun";
  import WrenchIcon from "@lucide/svelte/icons/wrench";
  import { setMode, userPrefersMode } from "mode-watcher";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import * as Breadcrumb from "$lib/components/ui/breadcrumb/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import * as Tooltip from "$lib/components/ui/tooltip/index.js";
  import { PROJECT_LABELS, type ProjectId } from "$lib/model.ts";
  import type { SharePayload } from "$lib/share.ts";
  import type { AppView } from "$lib/urlState.ts";
  import ShareMenu from "./ShareMenu.svelte";

  interface Props {
    project: ProjectId;
    view: AppView;
    hasMatrix: boolean;
    hasSpells: boolean;
    breadcrumbDomain: string;
    breadcrumbAsset: string;
    leftOpen: boolean;
    rightOpen: boolean;
    focusMode: boolean;
    inputsActiveCount: number;
    liveEngineReady: boolean;
    studioConnected: boolean;
    liveMode: boolean;
    inputsDrawerOpen: boolean;
    sharePayload: SharePayload;
    onToggleLeft: () => void;
    onToggleRight: () => void;
    onToggleFocus: () => void;
    onToggleLive: () => void;
    onResetProject: () => void;
    onClickBreadcrumbDomain: () => void;
    onClickBreadcrumbAsset: () => void;
    onSwitchView: (v: AppView) => void;
    onOpenPalette: () => void;
    onOpenInputs: () => void;
  }

  let {
    project,
    view,
    hasMatrix,
    hasSpells,
    breadcrumbDomain,
    breadcrumbAsset,
    leftOpen,
    rightOpen,
    focusMode,
    inputsActiveCount,
    liveEngineReady,
    studioConnected,
    liveMode,
    inputsDrawerOpen,
    sharePayload,
    onToggleLeft,
    onToggleRight,
    onToggleFocus,
    onToggleLive,
    onResetProject,
    onClickBreadcrumbDomain,
    onClickBreadcrumbAsset,
    onSwitchView,
    onOpenPalette,
    onOpenInputs,
  }: Props = $props();

  const currentTheme = $derived(userPrefersMode.current);

  function cycleTheme() {
    if (currentTheme === "dark") setMode("light");
    else if (currentTheme === "light") setMode("system");
    else setMode("dark");
  }

  const themeLabel = $derived(
    currentTheme === "light" ? "Light" : currentTheme === "dark" ? "Dark" : "Auto",
  );
</script>

<header class="sticky top-0 z-30 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b bg-card/95 px-2 py-1 backdrop-blur-md md:h-11 md:flex-nowrap md:py-0 sm:px-3">
  <!-- Left: Explorer toggle + Brand + Breadcrumb -->
  <div class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            class="size-7.5"
            onclick={(e: MouseEvent) => {
              (props.onclick as ((ev: MouseEvent) => void) | undefined)?.(e);
              onToggleLeft();
            }}
            aria-pressed={leftOpen}
            aria-label={leftOpen ? "Hide Explorer sidebar" : "Show Explorer sidebar"}
          >
            {#if leftOpen}
              <PanelLeftCloseIcon class="size-4" />
            {:else}
              <PanelLeftOpenIcon class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="flex items-center gap-1.5 text-xs">
        <span>Toggle Explorer</span>
        <Kbd>[</Kbd>
      </Tooltip.Content>
    </Tooltip.Root>

    <button
      type="button"
      onclick={onResetProject}
      class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-left text-xs font-semibold tracking-tight text-foreground whitespace-nowrap transition-colors hover:text-primary sm:text-[13px]"
    >
      <span
        class="inline-flex size-5 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-primary/15 font-mono text-[10px] font-bold text-primary"
        aria-hidden="true"
      >
        B3
      </span>
      <span>BOF3 Previews</span>
      <span
        class="hidden rounded border border-border/70 bg-muted/60 px-1 py-0.2 font-mono text-[9px] font-normal text-muted-foreground sm:inline"
        title={`Build ${__APP_BUILD_SHA__} (${__APP_BUILT_AT__})`}
      >
        {__APP_BUILD_SHA__}
      </span>
    </button>

    <Breadcrumb.Root class="hidden min-w-0 overflow-hidden lg:block">
      <Breadcrumb.List class="flex-nowrap gap-1 text-xs">
        <Breadcrumb.Separator />
        <Breadcrumb.Item class="shrink-0">
          <button
            type="button"
            onclick={onResetProject}
            class="cursor-pointer truncate rounded px-1.5 py-0.5 text-foreground/85 hover:bg-accent hover:text-primary"
            title="Reset to project overview"
          >
            {PROJECT_LABELS[project]}
          </button>
        </Breadcrumb.Item>
        {#if breadcrumbDomain}
          <Breadcrumb.Separator />
          <Breadcrumb.Item class="min-w-0">
            <button
              type="button"
              onclick={onClickBreadcrumbDomain}
              class="max-w-40 cursor-pointer truncate rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {breadcrumbDomain}
            </button>
          </Breadcrumb.Item>
        {/if}
        {#if breadcrumbAsset}
          <Breadcrumb.Separator />
          <Breadcrumb.Item class="min-w-0">
            <button
              type="button"
              onclick={onClickBreadcrumbAsset}
              class="max-w-56 cursor-pointer truncate rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-accent"
            >
              {breadcrumbAsset}
            </button>
          </Breadcrumb.Item>
        {/if}
      </Breadcrumb.List>
    </Breadcrumb.Root>
  </div>

  <!-- Center: Workspace view switcher -->
  <div class="order-3 flex w-full items-center justify-center md:order-2 md:w-auto">
    <ToggleGroup.Root
      type="single"
      value={view}
      onValueChange={(next) => {
        if (next === "compare" || next === "matrix" || next === "spells" || next === "studio") {
          onSwitchView(next);
        }
      }}
      variant="outline"
      size="sm"
      class="bg-muted/50 p-0.5"
    >
      <ToggleGroup.Item value="compare" class="h-6.5 gap-1 px-2.5 text-xs">
        <SlidersHorizontalIcon class="size-3.5" />
        <span>Compare</span>
      </ToggleGroup.Item>
      {#if hasMatrix}
        <ToggleGroup.Item value="matrix" class="h-6.5 gap-1 px-2.5 text-xs">
          <Grid3x3Icon class="size-3.5" />
          <span>Matrix</span>
        </ToggleGroup.Item>
      {/if}
      {#if hasSpells}
        <ToggleGroup.Item value="spells" class="h-6.5 gap-1 px-2.5 text-xs">
          <SparklesIcon class="size-3.5" />
          <span>Spells</span>
        </ToggleGroup.Item>
      {/if}
      <ToggleGroup.Item value="studio" class="h-6.5 gap-1 px-2.5 text-xs">
        <WrenchIcon class="size-3.5" />
        <span>Studio</span>
        {#if studioConnected}
          <span class="size-1.5 rounded-full bg-emerald-400" aria-hidden="true"></span>
        {/if}
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  </div>

  <!-- Right: Palette + Inputs + Share + Theme + Focus + Inspector -->
  <div class="order-2 flex shrink-0 items-center gap-1 md:order-3">
    <Button
      variant="outline"
      size="sm"
      class="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
      onclick={onOpenPalette}
      aria-label="Open Command Palette"
    >
      <SearchIcon class="size-3.5" />
      <span class="hidden xl:inline">Jump...</span>
      <Kbd class="hidden sm:inline-flex">Ctrl K</Kbd>
    </Button>

    {#if liveEngineReady}
      <Button
        variant={liveMode ? "default" : "outline"}
        size="sm"
        class="h-7 gap-1.5 px-2 text-xs"
        onclick={onToggleLive}
        aria-pressed={liveMode}
        aria-label={liveMode ? "Return to Captured Previews" : "Launch Live WASM Engine"}
      >
        <PlayIcon class="size-3.5" />
        <span class="hidden sm:inline">{liveMode ? "Live WASM" : studioConnected ? "Studio Live" : "Live"}</span>
      </Button>
    {/if}

    <Button
      variant={inputsDrawerOpen ? "secondary" : "outline"}
      size="sm"
      class="h-7 gap-1.5 px-2 text-xs"
      onclick={onOpenInputs}
      aria-label="Configure Studio Inputs"
    >
      <HardDriveIcon class="size-3.5" />
      <span class="hidden sm:inline">Inputs</span>
      {#if liveEngineReady}
        <span class="size-1.5 rounded-full bg-emerald-400" title="Live engine ready"></span>
      {:else if inputsActiveCount > 0}
        <Badge variant="secondary" class="h-4 px-1 font-mono text-[10px]">
          {inputsActiveCount}
        </Badge>
      {/if}
    </Button>

    <ShareMenu payload={sharePayload} />

    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            class="size-7.5"
            onclick={(e: MouseEvent) => {
              (props.onclick as ((ev: MouseEvent) => void) | undefined)?.(e);
              cycleTheme();
            }}
            aria-label={`Theme: ${themeLabel}. Click to switch`}
          >
            {#if currentTheme === "light"}
              <SunIcon class="size-4" />
            {:else if currentTheme === "dark"}
              <MoonIcon class="size-4" />
            {:else}
              <MonitorIcon class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="text-xs">Theme: {themeLabel}</Tooltip.Content>
    </Tooltip.Root>

    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant={focusMode ? "secondary" : "ghost"}
            size="icon-sm"
            class="hidden size-7.5 sm:inline-flex"
            onclick={(e: MouseEvent) => {
              (props.onclick as ((ev: MouseEvent) => void) | undefined)?.(e);
              onToggleFocus();
            }}
            aria-pressed={focusMode}
            aria-label={focusMode ? "Exit Focus Mode" : "Enter Focus Mode"}
          >
            {#if focusMode}
              <Minimize2Icon class="size-4" />
            {:else}
              <Maximize2Icon class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="flex items-center gap-1.5 text-xs">
        <span>{focusMode ? "Exit Focus Mode" : "Focus Mode"}</span>
        <Kbd>F</Kbd>
      </Tooltip.Content>
    </Tooltip.Root>

    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            class="size-7.5"
            onclick={(e: MouseEvent) => {
              (props.onclick as ((ev: MouseEvent) => void) | undefined)?.(e);
              onToggleRight();
            }}
            aria-pressed={rightOpen}
            aria-label={rightOpen ? "Hide Inspector panel" : "Show Inspector panel"}
          >
            {#if rightOpen}
              <PanelRightCloseIcon class="size-4" />
            {:else}
              <PanelRightOpenIcon class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="flex items-center gap-1.5 text-xs">
        <span>Toggle Inspector</span>
        <Kbd>]</Kbd>
      </Tooltip.Content>
    </Tooltip.Root>
  </div>
</header>
