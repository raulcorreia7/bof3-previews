import { Popover } from "@kobalte/core/popover";
import { Bug, Film, Image, Link2, MessageSquare, Share2, Sparkles, X } from "lucide-solid";
import { Show } from "solid-js";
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
        class="btn-icon"
        classList={{
          "border-accent/55 text-accent bg-accent/10": Boolean(props.accent),
        }}
        title="Copy Studio link or Discord-playable media URLs"
        aria-label={props.label ?? "Share"}
      >
        <Share2 class="size-3.5" />
        <Show when={!props.compact}>
          <span>{props.label ?? "Share"}</span>
        </Show>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="z-50 w-[min(92vw,23rem)] rounded-xl border border-line bg-panel p-3 text-ink shadow-2xl">
          <div class="mb-2 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <Popover.Title class="truncate text-sm font-semibold text-ink">
                Share & Direct Media
              </Popover.Title>
              <Popover.Description class="truncate text-xs text-mute">
                {props.payload.title}
              </Popover.Description>
            </div>
            <Popover.CloseButton class="btn-icon px-1.5 py-1" aria-label="Close share menu">
              <X class="size-3.5" />
            </Popover.CloseButton>
          </div>

          <div class="flex flex-col gap-1.5 text-xs">
            <button
              type="button"
              class="btn w-full justify-start border-accent/45 text-xs text-accent"
              onClick={() => void copyToClipboard(studioUrl(), "Studio link copied")}
            >
              <Link2 class="size-3.5 shrink-0" />
              <span>Copy Studio Link</span>
            </button>

            <Show when={props.payload.mp4Path}>
              {(mp4) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(mp4()),
                      "Video URL (.mp4) copied for Discord",
                    )
                  }
                >
                  <Film class="size-3.5 shrink-0 text-accent" />
                  <span class="truncate">
                    {props.payload.beforeMp4Path
                      ? "Copy After Video URL (.mp4, plays in Discord)"
                      : "Copy Video URL (.mp4, plays in Discord)"}
                  </span>
                </button>
              )}
            </Show>

            <Show when={props.payload.beforeMp4Path}>
              {(beforeMp4) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(beforeMp4()),
                      "Before Video URL (.mp4) copied",
                    )
                  }
                >
                  <Film class="size-3.5 shrink-0 text-mute" />
                  <span class="truncate">Copy Before Video URL (.mp4)</span>
                </button>
              )}
            </Show>

            <Show when={props.payload.gifPath}>
              {(loop) => {
                const isWebp = () => /\.webp$/i.test(loop());
                return (
                  <button
                    type="button"
                    class="btn w-full justify-start text-xs"
                    onClick={() =>
                      void copyToClipboard(
                        buildCanonicalMediaUrl(loop()),
                        isWebp() ? "Loop URL (.webp) copied" : "GIF URL (.gif) copied",
                      )
                    }
                  >
                    <Sparkles class="size-3.5 shrink-0 text-amber-400" />
                    <span class="truncate">
                      {isWebp() ? "Copy Animated Loop URL (.webp)" : "Copy GIF URL (.gif)"}
                    </span>
                  </button>
                );
              }}
            </Show>

            <Show when={props.payload.imagePath}>
              {(img) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(img()),
                      "Image URL (.webp) copied",
                    )
                  }
                >
                  <Image class="size-3.5 shrink-0 text-emerald-400" />
                  <span class="truncate">
                    {props.payload.beforeImagePath
                      ? "Copy After Image URL (.webp)"
                      : "Copy Image URL (.webp)"}
                  </span>
                </button>
              )}
            </Show>

            <Show when={props.payload.beforeImagePath}>
              {(beforeImg) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildCanonicalMediaUrl(beforeImg()),
                      "Before Image URL (.webp) copied",
                    )
                  }
                >
                  <Image class="size-3.5 shrink-0 text-mute" />
                  <span class="truncate">Copy Before Image URL (.webp)</span>
                </button>
              )}
            </Show>

            <div class="my-0.5 border-t border-line/70" />

            <button
              type="button"
              class="btn w-full justify-start text-xs"
              onClick={() =>
                void copyToClipboard(
                  buildDiscordSnippet(props.payload, SITE_BASE_URL),
                  "Discord snippet copied",
                )
              }
            >
              <MessageSquare class="size-3.5 shrink-0 text-indigo-300" />
              <span>Copy Discord snippet</span>
            </button>

            <button
              type="button"
              class="btn w-full justify-start text-xs"
              onClick={() =>
                void copyToClipboard(
                  buildBugReproSnippet(props.payload, SITE_BASE_URL),
                  "Bug report copied",
                )
              }
            >
              <Bug class="size-3.5 shrink-0 text-rose-400" />
              <span>Copy bug report</span>
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
