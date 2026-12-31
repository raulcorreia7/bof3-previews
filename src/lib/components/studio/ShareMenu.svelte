<script lang="ts">
  import BugIcon from "@lucide/svelte/icons/bug";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CodeIcon from "@lucide/svelte/icons/code";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FilmIcon from "@lucide/svelte/icons/film";
  import ImageIcon from "@lucide/svelte/icons/image";
  import Link2Icon from "@lucide/svelte/icons/link-2";
  import MessageSquareIcon from "@lucide/svelte/icons/message-square";
  import Share2Icon from "@lucide/svelte/icons/share-2";
  import { Button } from "$lib/components/ui/button/index.js";
  import { copyToClipboard } from "$lib/clipboard.ts";
  import { copyActiveSplitImage, downloadActiveSplitImage } from "$lib/exportComposite.ts";
  import {
    buildBugReproSnippet,
    buildCanonicalMediaUrl,
    buildDiscordSnippet,
    buildRawAssetUrl,
    SITE_BASE_URL,
    type SharePayload,
  } from "$lib/share.ts";
  import { buildCanonicalShareUrl } from "$lib/urlState.ts";

  interface Props {
    payload: SharePayload;
    compact?: boolean;
  }

  let { payload, compact = false }: Props = $props();

  let open = $state(false);
  let copied = $state<string | null>(null);
  let rootEl = $state<HTMLDivElement | null>(null);
  let timer: number | undefined;

  function markCopied(key: string) {
    copied = key;
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (copied === key) copied = null;
    }, 1500);
  }

  const deepLink = $derived.by(() => {
    if (payload.deepLink) return payload.deepLink;
    if (payload.urlState) {
      const withTrack =
        payload.trackId && !payload.urlState.track && payload.urlState.view === "compare"
          ? { ...payload.urlState, track: payload.trackId }
          : payload.urlState;
      return buildCanonicalShareUrl(SITE_BASE_URL, withTrack);
    }
    return typeof window !== "undefined" ? window.location.href : SITE_BASE_URL;
  });

  const directMedia = $derived(payload.mp4Path ?? payload.gifPath ?? payload.imagePath);

  async function doCopy(key: string, text: string, label: string) {
    open = false;
    const ok = await copyToClipboard(text, label);
    if (ok) markCopied(key);
  }

  async function handleCopySplit() {
    open = false;
    const ok = await copyActiveSplitImage();
    if (ok) markCopied("split");
  }

  async function handleDownloadSplit() {
    open = false;
    await downloadActiveSplitImage();
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootEl && !rootEl.contains(e.target as Node)) open = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") open = false;
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  });
</script>

<div bind:this={rootEl} class="relative">
  <Button
    variant="outline"
    size={compact ? "icon-sm" : "sm"}
    class={compact ? "size-7" : "h-7 gap-1.5 px-2 text-xs"}
    aria-label="Share preview"
    aria-expanded={open}
    aria-haspopup="menu"
    onclick={() => (open = !open)}
  >
    {#if copied}
      <CheckIcon class="size-3.5 text-emerald-400" />
    {:else}
      <Share2Icon class="size-3.5" />
    {/if}
    {#if !compact}
      <span class="hidden sm:inline">Share</span>
    {/if}
  </Button>

  {#if open}
    <div
      role="menu"
      aria-label="Share and export options"
      class="absolute top-full right-0 z-50 mt-1.5 w-56 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg"
    >
      <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
        Share &amp; Export
      </div>
      <button
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
        onclick={() => void doCopy("link", deepLink, "Preview link copied")}
      >
        <Link2Icon class="size-3.5" />
        <span>Copy Clean Link</span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
        onclick={() =>
          void doCopy("discord", buildDiscordSnippet(payload, SITE_BASE_URL), "Discord post copied")}
      >
        <MessageSquareIcon class="size-3.5" />
        <span>Copy Discord Post</span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
        onclick={() => void handleCopySplit()}
      >
        <ImageIcon class="size-3.5" />
        <span>Copy Split Image (PNG)</span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
        onclick={() => void handleDownloadSplit()}
      >
        <DownloadIcon class="size-3.5" />
        <span>Download Split PNG</span>
      </button>
      {#if directMedia}
        <button
          type="button"
          role="menuitem"
          class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
          onclick={() =>
            void doCopy("media", buildCanonicalMediaUrl(directMedia), "Direct media URL copied")}
        >
          <FilmIcon class="size-3.5" />
          <span>Copy Direct Media URL</span>
        </button>
        <button
          type="button"
          role="menuitem"
          class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
          onclick={() => void doCopy("raw", buildRawAssetUrl(directMedia), "Raw GitHub URL copied")}
        >
          <CodeIcon class="size-3.5" />
          <span>Copy Raw GitHub URL</span>
        </button>
      {/if}
      <div class="my-1 h-px bg-border"></div>
      <button
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
        onclick={() =>
          void doCopy("bug", buildBugReproSnippet(payload, SITE_BASE_URL), "Bug repro copied")}
      >
        <BugIcon class="size-3.5" />
        <span>Copy Bug Triage Repro</span>
      </button>
    </div>
  {/if}
</div>
