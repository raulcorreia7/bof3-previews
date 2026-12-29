import { Dialog } from "@kobalte/core/dialog";
import {
  Film,
  FolderKanban,
  GitPullRequest,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Search,
  Sparkles,
  Tag,
  X,
} from "lucide-solid";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  type CommandPaletteItem,
  type PaletteItemKind,
  searchCommandPalette,
} from "./workbench.ts";

const KIND_LABELS: Record<PaletteItemKind, string> = {
  project: "Project",
  domain: "Domain",
  pr: "PR",
  release: "Release",
  track: "Track",
  scene: "Scene",
  matrix: "Matrix",
  spell: "Spell",
};

function PaletteIcon(props: { kind: PaletteItemKind }) {
  switch (props.kind) {
    case "project":
      return <FolderKanban class="size-3.5 shrink-0 text-accent" />;
    case "domain":
      return <Layers class="size-3.5 shrink-0 text-emerald-300" />;
    case "pr":
      return <GitPullRequest class="size-3.5 shrink-0 text-accent" />;
    case "release":
      return <Tag class="size-3.5 shrink-0 text-amber-300" />;
    case "track":
      return <Film class="size-3.5 shrink-0 text-ink" />;
    case "scene":
      return <ImageIcon class="size-3.5 shrink-0 text-mute" />;
    case "matrix":
      return <Grid3x3 class="size-3.5 shrink-0 text-indigo-300" />;
    case "spell":
      return <Sparkles class="size-3.5 shrink-0 text-amber-300" />;
  }
}

export function CommandPalette(props: {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
  onSelect: (item: CommandPaletteItem) => void;
}) {
  const [query, setQuery] = createSignal("");
  const [activeIndex, setActiveIndex] = createSignal(0);
  let inputRef: HTMLInputElement | undefined;

  const results = createMemo(() => searchCommandPalette(props.items, query(), 32));

  createEffect(() => {
    if (props.open) {
      setQuery("");
      setActiveIndex(0);
      window.setTimeout(() => inputRef?.focus(), 10);
    }
  });

  createEffect(() => {
    const len = results().length;
    if (activeIndex() >= len) {
      setActiveIndex(Math.max(0, len - 1));
    }
  });

  const pick = (item: CommandPaletteItem | undefined) => {
    if (!item) return;
    props.onSelect(item);
    props.onClose();
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs" />
        <Dialog.Content
          aria-label="Command palette"
          class="fixed top-[10vh] left-1/2 z-50 flex max-h-[78dvh] w-[min(94vw,40rem)] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl outline-none"
        >
          <Dialog.Title class="sr-only">Quick jump command palette</Dialog.Title>
          <div class="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Search class="size-4 shrink-0 text-mute" />
            <input
              ref={inputRef}
              type="search"
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                const list = results();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (list.length > 0) setActiveIndex((i) => (i + 1) % list.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  if (list.length > 0) setActiveIndex((i) => (i - 1 + list.length) % list.length);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  pick(list[activeIndex()]);
                }
              }}
              placeholder="Jump to project, domain, PR (#307), release (v0.15.2), scene, matrix, or spell..."
              aria-label="Search projects, domains, PRs, tracks, scenes, matrices, and spells"
              class="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-mute focus:outline-none"
            />
            <Show when={query()}>
              <button
                type="button"
                class="btn-icon px-1.5 py-1"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  inputRef?.focus();
                }}
                aria-label="Clear query"
              >
                <X class="size-3.5" />
              </button>
            </Show>
            <Dialog.CloseButton class="btn-icon px-1.5 py-1" aria-label="Close command palette">
              <span class="kbd">Esc</span>
            </Dialog.CloseButton>
          </div>

          <div class="toc-scroll flex-1 overflow-y-auto p-1.5" role="listbox" aria-label="Search results">
            <Show
              when={results().length > 0}
              fallback={
                <div class="px-4 py-8 text-center text-xs text-mute">
                  No matches for "{query()}". Try a PR number (#307), release (v0.15.2), spell name, or scene.
                </div>
              }
            >
              <For each={results()}>
                {(item, idx) => {
                  const isActive = () => idx() === activeIndex();
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive()}
                      onMouseEnter={() => setActiveIndex(idx())}
                      onClick={() => pick(item)}
                      class="touch-target flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors"
                      classList={{
                        "bg-accent/16 text-ink": isActive(),
                        "text-ink/90 hover:bg-card/70": !isActive(),
                      }}
                    >
                      <div class="flex min-w-0 flex-1 items-center gap-2.5">
                        <PaletteIcon kind={item.kind} />
                        <div class="min-w-0 flex-1">
                          <div class="truncate text-xs font-medium text-ink">{item.title}</div>
                          <div class="truncate text-[11px] text-mute">{item.subtitle}</div>
                        </div>
                      </div>
                      <span class="shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 text-[10px] font-medium text-mute">
                        {KIND_LABELS[item.kind]}
                      </span>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-bg/70 px-3 py-1.5 text-[11px] text-mute">
            <span>Up/Down to move, Enter to jump, Esc to close</span>
            <span class="tabular-nums">{results().length} shown</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
