import { Popover } from "@kobalte/core/popover";
import { Bug, Film, Image, Link2, MessageSquare, Share2, Sparkles, X } from "lucide-solid";
import { Show } from "solid-js";
import {
  buildBugReproSnippet,
  buildDirectPagesUrl,
  buildDiscordSnippet,
  buildRawAssetUrl,
  type SharePayload,
} from "./share.ts";
import { copyToClipboard } from "./toast.tsx";
import { buildShareUrl } from "./urlState.ts";

export function ShareMenu(props: {
  payload: SharePayload;
  label?: string;
  compact?: boolean;
  accent?: boolean;
}) {
  const baseHref = () =>
    typeof window !== "undefined"
      ? window.location.href
      : "https://raulcorreia7.github.io/bof3-previews/";

  const deepUrl = () =>
    props.payload.deepLink ??
    (props.payload.urlState ? buildShareUrl(baseHref(), props.payload.urlState) : baseHref());

  return (
    <Popover placement="bottom-end" gutter={6}>
      <Popover.Trigger
        class="btn-icon"
        classList={{
          "border-accent/55 text-accent bg-accent/10": Boolean(props.accent),
        }}
        title="Share deep link, MP4, GIF, image, Discord snippet, or bug repro"
      >
        <Share2 class="size-3.5" />
        <Show when={!props.compact}>
          <span>{props.label ?? "Share"}</span>
        </Show>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="z-50 w-[min(92vw,21.5rem)] rounded-xl border border-line/90 bg-card/98 p-3 text-ink shadow-2xl backdrop-blur-md">
          <div class="mb-2 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <Popover.Title class="truncate text-sm font-semibold text-ink">
                Share &amp; Review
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
              class="btn w-full justify-start border-accent/40 text-xs text-accent"
              onClick={() => void copyToClipboard(deepUrl(), "Shareable section link copied")}
            >
              <Link2 class="size-3.5 shrink-0" />
              <span>Copy Section / Deep Link</span>
            </button>

            <Show when={props.payload.mp4Path}>
              {(mp4) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildDirectPagesUrl(mp4(), baseHref()),
                      "Direct MP4 URL copied (inline audio video)",
                    )
                  }
                >
                  <Film class="size-3.5 shrink-0 text-accent" />
                  <span>Copy Direct MP4 Link</span>
                </button>
              )}
            </Show>

            <Show when={props.payload.gifPath}>
              {(gif) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildDirectPagesUrl(gif(), baseHref()),
                      "Direct looping GIF URL copied",
                    )
                  }
                >
                  <Sparkles class="size-3.5 shrink-0 text-amber-400" />
                  <span>Copy Direct GIF Link</span>
                </button>
              )}
            </Show>

            <Show when={props.payload.imagePath}>
              {(img) => (
                <button
                  type="button"
                  class="btn w-full justify-start text-xs"
                  onClick={() =>
                    void copyToClipboard(
                      buildRawAssetUrl(img()),
                      "Direct WebP comparison URL copied",
                    )
                  }
                >
                  <Image class="size-3.5 shrink-0 text-emerald-400" />
                  <span>Copy Direct Comparison Image</span>
                </button>
              )}
            </Show>

            <button
              type="button"
              class="btn w-full justify-start text-xs"
              onClick={() =>
                void copyToClipboard(
                  buildDiscordSnippet(props.payload, baseHref()),
                  "Discord / chat snippet copied",
                )
              }
            >
              <MessageSquare class="size-3.5 shrink-0 text-indigo-300" />
              <span>Copy Discord / Chat Snippet</span>
            </button>

            <button
              type="button"
              class="btn w-full justify-start text-xs"
              onClick={() =>
                void copyToClipboard(
                  buildBugReproSnippet(props.payload, baseHref()),
                  "Bug repro snippet copied",
                )
              }
            >
              <Bug class="size-3.5 shrink-0 text-rose-400" />
              <span>Copy Bug Repro</span>
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
