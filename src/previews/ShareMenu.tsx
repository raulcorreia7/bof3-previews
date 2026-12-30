import { Popover } from "@kobalte/core/popover";
import { Bug, Check, Film, Image, Link2, MessageSquare, Share2, Sparkles, X } from "lucide-solid";
import { createSignal, Show } from "solid-js";
import { Button, buttonStyles } from "../ui/index.ts";
import {
  buildBugReproSnippet,
  buildCanonicalMediaUrl,
  buildDiscordSnippet,
  type SharePayload,
  SITE_BASE_URL,
} from "./share.ts";
import { copyToClipboard } from "./toast.tsx";
import { buildShareUrl } from "./urlState.ts";

export function ShareMenu(props: {
  payload: SharePayload;
  label?: string;
  compact?: boolean;
  accent?: boolean;
}) {
  const [copiedKey, setCopiedKey] = createSignal<string | null>(null);
  let copyTimer: number | undefined;

  const triggerCopy = async (key: string, text: string, toastMsg: string) => {
    const ok = await copyToClipboard(text, toastMsg);
    if (!ok) return;
    setCopiedKey(key);
    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1500);
  };

  const studioUrl = () => {
    if (props.payload.deepLink) return props.payload.deepLink;
    if (props.payload.urlState) return buildShareUrl(SITE_BASE_URL, props.payload.urlState);
    if (typeof window !== "undefined") {
      return `${SITE_BASE_URL}${window.location.search}`;
    }
    return SITE_BASE_URL;
  };

  return (
    <Popover placement="bottom-end" gutter={6}>
      <Popover.Trigger
        class={buttonStyles({
          variant: props.accent ? "secondary" : "ghost",
          size: props.compact ? "icon" : "sm",
          active: props.accent,
        })}
        title="Copy Studio link or Discord-playable media URLs"
        aria-label={props.label ?? "Share"}
      >
        <Share2 class="size-3.5" />
        <Show when={!props.compact}>
          <span>{props.label ?? "Share"}</span>
        </Show>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="z-50 w-[min(92vw,23rem)] rounded-xl border border-line-strong bg-panel/98 p-3 text-ink shadow-[var(--inset-highlight),0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md outline-none">
          <div class="mb-2.5 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <Popover.Title class="truncate text-xs font-semibold tracking-tight text-ink">
                Share & Direct Media
              </Popover.Title>
              <Popover.Description class="mt-0.5 truncate text-[11px] text-mute">
                {props.payload.title}
              </Popover.Description>
            </div>
            <Popover.CloseButton
              class={buttonStyles({ variant: "ghost", size: "icon", class: "h-6.5 min-w-6.5" })}
              aria-label="Close share menu"
            >
              <X class="size-3.5" />
            </Popover.CloseButton>
          </div>

          <div class="flex flex-col gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              active={copiedKey() === "link"}
              class="justify-start border-accent/45 text-accent"
              onClick={() => void triggerCopy("link", studioUrl(), "Studio link copied")}
            >
              <Show when={copiedKey() === "link"} fallback={<Link2 class="size-3.5 shrink-0" />}>
                <Check class="size-3.5 shrink-0 text-emerald-400" />
              </Show>
              <span>{copiedKey() === "link" ? "Studio Link Copied" : "Copy Studio Link"}</span>
            </Button>

            <Show when={props.payload.mp4Path}>
              {(mp4) => (
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  class="justify-start"
                  onClick={() =>
                    void triggerCopy(
                      "mp4",
                      buildCanonicalMediaUrl(mp4()),
                      "Video URL (.mp4) copied for Discord",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "mp4"}
                    fallback={<Film class="size-3.5 shrink-0 text-accent" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "mp4"
                      ? "Video URL Copied"
                      : props.payload.beforeMp4Path
                        ? "Copy After Video (.mp4, Discord)"
                        : "Copy Video URL (.mp4, Discord)"}
                  </span>
                </Button>
              )}
            </Show>

            <Show when={props.payload.beforeMp4Path}>
              {(beforeMp4) => (
                <Button
                  variant="subtle"
                  size="sm"
                  fullWidth
                  class="justify-start text-ink"
                  onClick={() =>
                    void triggerCopy(
                      "before-mp4",
                      buildCanonicalMediaUrl(beforeMp4()),
                      "Before Video URL (.mp4) copied",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "before-mp4"}
                    fallback={<Film class="size-3.5 shrink-0 text-mute" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "before-mp4"
                      ? "Before Video Copied"
                      : "Copy Before Video (.mp4)"}
                  </span>
                </Button>
              )}
            </Show>

            <Show when={props.payload.gifPath}>
              {(loop) => {
                const isWebp = () => /\.webp$/i.test(loop());
                return (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    class="justify-start"
                    onClick={() =>
                      void triggerCopy(
                        "loop",
                        buildCanonicalMediaUrl(loop()),
                        isWebp() ? "Loop URL (.webp) copied" : "GIF URL (.gif) copied",
                      )
                    }
                  >
                    <Show
                      when={copiedKey() === "loop"}
                      fallback={<Sparkles class="size-3.5 shrink-0 text-amber-400" />}
                    >
                      <Check class="size-3.5 shrink-0 text-emerald-400" />
                    </Show>
                    <span class="truncate">
                      {copiedKey() === "loop"
                        ? "Loop URL Copied"
                        : isWebp()
                          ? "Copy Animated Loop (.webp)"
                          : "Copy GIF URL (.gif)"}
                    </span>
                  </Button>
                );
              }}
            </Show>

            <Show when={props.payload.imagePath}>
              {(img) => (
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  class="justify-start"
                  onClick={() =>
                    void triggerCopy(
                      "img",
                      buildCanonicalMediaUrl(img()),
                      "Image URL (.webp) copied",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "img"}
                    fallback={<Image class="size-3.5 shrink-0 text-emerald-400" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "img"
                      ? "Image URL Copied"
                      : props.payload.beforeImagePath
                        ? "Copy After Image (.webp)"
                        : "Copy Image URL (.webp)"}
                  </span>
                </Button>
              )}
            </Show>

            <Show when={props.payload.beforeImagePath}>
              {(beforeImg) => (
                <Button
                  variant="subtle"
                  size="sm"
                  fullWidth
                  class="justify-start text-ink"
                  onClick={() =>
                    void triggerCopy(
                      "before-img",
                      buildCanonicalMediaUrl(beforeImg()),
                      "Before Image URL (.webp) copied",
                    )
                  }
                >
                  <Show
                    when={copiedKey() === "before-img"}
                    fallback={<Image class="size-3.5 shrink-0 text-mute" />}
                  >
                    <Check class="size-3.5 shrink-0 text-emerald-400" />
                  </Show>
                  <span class="truncate">
                    {copiedKey() === "before-img"
                      ? "Before Image Copied"
                      : "Copy Before Image (.webp)"}
                  </span>
                </Button>
              )}
            </Show>

            <div class="my-0.5 border-t border-line-subtle" />

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              class="justify-start"
              onClick={() =>
                void triggerCopy(
                  "discord",
                  buildDiscordSnippet(props.payload, SITE_BASE_URL),
                  "Discord snippet copied",
                )
              }
            >
              <Show
                when={copiedKey() === "discord"}
                fallback={<MessageSquare class="size-3.5 shrink-0 text-indigo-300" />}
              >
                <Check class="size-3.5 shrink-0 text-emerald-400" />
              </Show>
              <span>
                {copiedKey() === "discord" ? "Discord Snippet Copied" : "Copy Discord Snippet"}
              </span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              class="justify-start"
              onClick={() =>
                void triggerCopy(
                  "bug",
                  buildBugReproSnippet(props.payload, SITE_BASE_URL),
                  "Bug report copied",
                )
              }
            >
              <Show
                when={copiedKey() === "bug"}
                fallback={<Bug class="size-3.5 shrink-0 text-rose-400" />}
              >
                <Check class="size-3.5 shrink-0 text-emerald-400" />
              </Show>
              <span>{copiedKey() === "bug" ? "Bug Report Copied" : "Copy Bug Report"}</span>
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
