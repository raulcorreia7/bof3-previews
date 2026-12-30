import { Popover } from "@kobalte/core/popover";
import { Check, Copy, Terminal, X } from "lucide-solid";
import { createSignal, Show } from "solid-js";
import { Button, buttonStyles, SegmentedControl } from "../ui/index.ts";
import type { ReproSnippet } from "./repro.ts";
import { copyToClipboard } from "./toast.tsx";

type ReproTab = "cli" | "toml";

const REPRO_TABS = [
  { value: "cli" as const, label: "CLI Flags" },
  { value: "toml" as const, label: "settings.toml" },
];

export function RunInGamePopover(props: {
  snippet: ReproSnippet;
  buttonLabel?: string;
  fullWidth?: boolean;
}) {
  const [tab, setTab] = createSignal<ReproTab>("cli");
  const [copiedTab, setCopiedTab] = createSignal<ReproTab | null>(null);
  let copyTimer: number | undefined;

  const copySnippet = async (kind: ReproTab, text: string, label: string) => {
    const ok = await copyToClipboard(text, label);
    if (!ok) return;
    setCopiedTab(kind);
    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      setCopiedTab((cur) => (cur === kind ? null : cur));
    }, 1500);
  };

  const activeText = () => (tab() === "cli" ? props.snippet.cli : props.snippet.toml);

  return (
    <Popover placement="bottom-end" gutter={6}>
      <Popover.Trigger
        class={buttonStyles({
          variant: "secondary",
          size: "sm",
          fullWidth: props.fullWidth,
          class: props.fullWidth
            ? "justify-start border-accent/40 text-accent"
            : "border-accent/45 text-accent",
        })}
        title="Show launch flags and settings.toml"
      >
        <Terminal class="size-3.5 shrink-0" />
        <span>{props.buttonLabel ?? "Run in Game"}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="z-50 w-[min(92vw,30rem)] rounded-xl border border-line-strong bg-panel/98 p-3.5 text-ink shadow-[var(--inset-highlight),0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md outline-none">
          <div class="mb-2.5 flex items-start justify-between gap-2">
            <div class="min-w-0">
              <Popover.Title class="truncate text-xs font-semibold tracking-tight text-ink">
                Run in Game
              </Popover.Title>
              <Popover.Description class="mt-0.5 truncate text-[11px] text-mute">
                {props.snippet.title}
              </Popover.Description>
            </div>
            <Popover.CloseButton
              class={buttonStyles({ variant: "ghost", size: "icon", class: "h-6.5 min-w-6.5" })}
              aria-label="Close Run in Game popover"
            >
              <X class="size-3.5" />
            </Popover.CloseButton>
          </div>

          <div class="flex flex-col gap-2.5">
            <SegmentedControl
              options={REPRO_TABS}
              value={tab()}
              onChange={setTab}
              ariaLabel="Repro format"
              role="tablist"
              size="xs"
            />

            <pre class="overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed text-ink">
              <code>{activeText()}</code>
            </pre>

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              class="border-accent/55 text-accent"
              onClick={() =>
                void copySnippet(
                  tab(),
                  activeText(),
                  tab() === "cli" ? "CLI command copied" : "settings.toml copied",
                )
              }
            >
              <Show when={copiedTab() === tab()} fallback={<Copy class="size-3.5" />}>
                <Check class="size-3.5 text-emerald-400" />
              </Show>
              <span>
                {copiedTab() === tab()
                  ? tab() === "cli"
                    ? "CLI Command Copied"
                    : "settings.toml Copied"
                  : tab() === "cli"
                    ? "Copy CLI Command"
                    : "Copy settings.toml"}
              </span>
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
