import { Popover } from "@kobalte/core/popover";
import { Tabs } from "@kobalte/core/tabs";
import { Copy, Terminal, X } from "lucide-solid";
import type { ReproSnippet } from "./repro.ts";
import { copyToClipboard } from "./toast.tsx";

export function RunInGamePopover(props: {
  snippet: ReproSnippet;
  buttonLabel?: string;
}) {
  return (
    <Popover placement="bottom-end" gutter={6}>
      <Popover.Trigger
        class="btn-icon border-accent/50 text-accent"
        title="Show CLI flags and settings.toml overrides"
      >
        <Terminal class="size-3.5" />
        <span>{props.buttonLabel ?? "Run in Game"}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="z-50 w-[min(92vw,30rem)] rounded-lg border border-line bg-card p-3.5 text-ink shadow-xl">
          <div class="mb-2.5 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <Popover.Title class="truncate text-sm font-semibold text-ink">
                Run in Game
              </Popover.Title>
              <Popover.Description class="truncate text-xs text-mute">
                {props.snippet.title}
              </Popover.Description>
            </div>
            <Popover.CloseButton
              class="btn-icon px-1.5 py-1"
              aria-label="Close Run in Game popover"
            >
              <X class="size-3.5" />
            </Popover.CloseButton>
          </div>

          <Tabs defaultValue="cli" class="flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2">
              <Tabs.List class="inline-flex items-center rounded-md border border-line bg-bg p-0.5">
                <Tabs.Trigger
                  value="cli"
                  class="kb-seg-tab rounded px-2.5 py-0.5 text-xs font-medium"
                >
                  CLI Flags
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="toml"
                  class="kb-seg-tab rounded px-2.5 py-0.5 text-xs font-medium"
                >
                  settings.toml
                </Tabs.Trigger>
              </Tabs.List>
            </div>

            <Tabs.Content value="cli" class="flex flex-col gap-2 outline-none">
              <pre class="overflow-x-auto rounded-md border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed text-ink">
                <code>{props.snippet.cli}</code>
              </pre>
              <button
                type="button"
                class="btn w-full justify-center border-accent/60 text-xs text-accent"
                onClick={() => void copyToClipboard(props.snippet.cli, "CLI command copied")}
              >
                <Copy class="size-3.5" />
                <span>Copy CLI command</span>
              </button>
            </Tabs.Content>

            <Tabs.Content value="toml" class="flex flex-col gap-2 outline-none">
              <pre class="overflow-x-auto rounded-md border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed text-ink">
                <code>{props.snippet.toml}</code>
              </pre>
              <button
                type="button"
                class="btn w-full justify-center border-accent/60 text-xs text-accent"
                onClick={() => void copyToClipboard(props.snippet.toml, "settings.toml copied")}
              >
                <Copy class="size-3.5" />
                <span>Copy settings.toml</span>
              </button>
            </Tabs.Content>
          </Tabs>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
