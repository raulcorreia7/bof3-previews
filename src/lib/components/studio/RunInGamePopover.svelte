<script lang="ts">
  import { onMount } from "svelte";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import PlayIcon from "@lucide/svelte/icons/play";
  import TerminalIcon from "@lucide/svelte/icons/terminal";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import { copyToClipboard } from "$lib/clipboard.ts";
  import type { ReproSnippet } from "$lib/repro.ts";

  interface Props {
    repro: ReproSnippet;
    onRenderLive?: () => void;
    compact?: boolean;
    initialOpen?: boolean;
  }

  let { repro, onRenderLive, compact = false, initialOpen = false }: Props = $props();

  let open = $state(false);
  let tab = $state("cli");
  let copied = $state<string | null>(null);
  let timer: number | undefined;

  const launcherBadge = $derived.by(() => {
    if (repro.launcher) return repro.launcher;
    const trimmed = repro.cli.trim();
    if (trimmed.startsWith("#") || trimmed.includes("/studio/")) return "studio";
    return trimmed.split(/\s+/)[0] || "bof3-enhanced";
  });

  onMount(() => {
    if (initialOpen) open = true;
  });

  async function copy(key: string, text: string, msg: string) {
    const ok = await copyToClipboard(text, msg);
    if (!ok) return;
    copied = key;
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (copied === key) copied = null;
    }, 1500);
  }
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        variant="outline"
        size="sm"
        class={compact ? "h-7 gap-1 px-2 text-xs" : "h-7.5 w-full justify-center gap-1.5 text-xs"}
        {...props}
      >
        <TerminalIcon class="size-3.5" />
        <span>Run in Game</span>
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="end" class="w-[min(92vw,420px)] space-y-2.5 p-3">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="truncate text-xs font-semibold text-foreground">{repro.title}</div>
        {#if repro.subtitle}
          <div class="truncate text-[11px] text-muted-foreground">{repro.subtitle}</div>
        {/if}
      </div>
      <Badge variant="secondary" class="shrink-0 font-mono text-[10px]">{launcherBadge}</Badge>
    </div>

    <Tabs.Root bind:value={tab}>
      <Tabs.List class="grid w-full grid-cols-2">
        <Tabs.Trigger value="cli" class="text-xs">CLI Command</Tabs.Trigger>
        <Tabs.Trigger value="toml" class="text-xs">settings.toml</Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="cli" class="space-y-2 pt-2">
        <pre class="max-h-36 overflow-auto rounded-md border bg-muted/60 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-foreground">{repro.cli}</pre>
        <Button
          variant="secondary"
          size="sm"
          class="w-full gap-1.5 text-xs"
          onclick={() => copy("cli", repro.cli, "CLI command copied")}
        >
          {#if copied === "cli"}
            <CheckIcon class="size-3.5 text-emerald-400" />
            <span>Copied CLI</span>
          {:else}
            <CopyIcon class="size-3.5" />
            <span>Copy CLI Command</span>
          {/if}
        </Button>
      </Tabs.Content>

      <Tabs.Content value="toml" class="space-y-2 pt-2">
        <pre class="max-h-44 overflow-auto rounded-md border bg-muted/60 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground">{repro.toml}</pre>
        <Button
          variant="secondary"
          size="sm"
          class="w-full gap-1.5 text-xs"
          onclick={() => copy("toml", repro.toml, "TOML snippet copied")}
        >
          {#if copied === "toml"}
            <CheckIcon class="size-3.5 text-emerald-400" />
            <span>Copied TOML</span>
          {:else}
            <CopyIcon class="size-3.5" />
            <span>Copy TOML Snippet</span>
          {/if}
        </Button>
      </Tabs.Content>
    </Tabs.Root>

    {#if onRenderLive}
      <Button
        variant="default"
        size="sm"
        class="w-full gap-1.5 text-xs"
        onclick={onRenderLive}
      >
        <PlayIcon class="size-3.5" />
        <span>Play Live in Engine</span>
      </Button>
    {/if}
  </Popover.Content>
</Popover.Root>
