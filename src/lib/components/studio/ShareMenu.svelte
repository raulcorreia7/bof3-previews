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
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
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
  import { buildShareUrl } from "$lib/urlState.ts";

  interface Props {
    payload: SharePayload;
    compact?: boolean;
  }

  let { payload, compact = false }: Props = $props();

  let copied = $state<string | null>(null);
  let timer: number | undefined;

  function markCopied(key: string) {
    copied = key;
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (copied === key) copied = null;
    }, 1500);
  }

  const deepLink = $derived(
    payload.deepLink
      ? payload.deepLink
      : payload.urlState
        ? buildShareUrl(SITE_BASE_URL, payload.urlState)
        : typeof window !== "undefined"
          ? window.location.href
          : SITE_BASE_URL,
  );

  const directMedia = $derived(payload.mp4Path ?? payload.gifPath ?? payload.imagePath);

  async function doCopy(key: string, text: string, label: string) {
    const ok = await copyToClipboard(text, label);
    if (ok) markCopied(key);
  }
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button
        variant="outline"
        size={compact ? "icon-sm" : "sm"}
        class={compact ? "size-7" : "h-7 gap-1.5 px-2 text-xs"}
        aria-label="Share preview"
        {...props}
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
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end" class="w-56">
    <DropdownMenu.Group>
      <DropdownMenu.Label class="text-[11px] text-muted-foreground">
        Share &amp; Export
      </DropdownMenu.Label>
      <DropdownMenu.Item
        onSelect={() => doCopy("link", deepLink, "Preview link copied")}
      >
        <Link2Icon class="size-3.5" />
        <span>Copy Preview Link</span>
      </DropdownMenu.Item>
      <DropdownMenu.Item
        onSelect={() =>
          doCopy("discord", buildDiscordSnippet(payload, SITE_BASE_URL), "Discord post copied")}
      >
        <MessageSquareIcon class="size-3.5" />
        <span>Copy Discord Post</span>
      </DropdownMenu.Item>
      <DropdownMenu.Item
        onSelect={() => {
          void copyActiveSplitImage().then((ok) => {
            if (ok) markCopied("split");
          });
        }}
      >
        <ImageIcon class="size-3.5" />
        <span>Copy Split Image (PNG)</span>
      </DropdownMenu.Item>
      <DropdownMenu.Item onSelect={() => void downloadActiveSplitImage()}>
        <DownloadIcon class="size-3.5" />
        <span>Download Split PNG</span>
      </DropdownMenu.Item>
      {#if directMedia}
        <DropdownMenu.Item
          onSelect={() =>
            doCopy("media", buildCanonicalMediaUrl(directMedia), "Direct media URL copied")}
        >
          <FilmIcon class="size-3.5" />
          <span>Copy Direct Media URL</span>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => doCopy("raw", buildRawAssetUrl(directMedia), "Raw GitHub URL copied")}
        >
          <CodeIcon class="size-3.5" />
          <span>Copy Raw GitHub URL</span>
        </DropdownMenu.Item>
      {/if}
      <DropdownMenu.Separator />
      <DropdownMenu.Item
        onSelect={() =>
          doCopy("bug", buildBugReproSnippet(payload, SITE_BASE_URL), "Bug repro copied")}
      >
        <BugIcon class="size-3.5" />
        <span>Copy Bug Triage Repro</span>
      </DropdownMenu.Item>
    </DropdownMenu.Group>
  </DropdownMenu.Content>
</DropdownMenu.Root>
