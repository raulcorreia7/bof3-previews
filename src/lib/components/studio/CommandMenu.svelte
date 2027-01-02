<script lang="ts">
  import FilmIcon from "@lucide/svelte/icons/film";
  import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
  import GitPullRequestIcon from "@lucide/svelte/icons/git-pull-request";
  import Grid3x3Icon from "@lucide/svelte/icons/grid-3x3";
  import LayersIcon from "@lucide/svelte/icons/layers";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import TagIcon from "@lucide/svelte/icons/tag";
  import { EDITOR_PANELS, type EditorPanel } from "$lib/studio/types.ts";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import * as Command from "$lib/components/ui/command/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { buildCommandPaletteItems, createPaletteSearcher, type CommandPaletteItem, type PaletteItemKind } from "$lib/search.ts";

  interface Props {
    onEdit?: (panel: EditorPanel) => void;
    open: boolean;
    sources: Parameters<typeof buildCommandPaletteItems>[0];
    onOpenChange: (open: boolean) => void;
    onSelect: (item: CommandPaletteItem) => void;
  }

  let { open, onEdit, sources, onOpenChange, onSelect }: Props = $props();

  let query = $state("");

  $effect(() => {
    if (!open) query = "";
  });

  const commands = { Field: "Edit field map and 3D models", Scripts: "Write and run Luau scripts", Inspect: "Inspect game entities" };
  const editorResults = $derived(onEdit
    ? EDITOR_PANELS.filter(panel => commands[panel].toLowerCase().includes(query.trim().toLowerCase()))
    : []);

  const items = $derived(buildCommandPaletteItems(sources));
  const searcher = $derived(createPaletteSearcher(items));
  const results = $derived(searcher(query, 36));

  const KIND_LABELS: Record<PaletteItemKind, string> = {
    project: "Projects",
    release: "Releases",
    pr: "Pull Requests",
    matrix: "Matrices",
    domain: "Domains",
    track: "Tracks",
    scene: "Scenes & Clips",
    spell: "Spells",
  };

  const KIND_ORDER: PaletteItemKind[] = [
    "project",
    "release",
    "pr",
    "matrix",
    "track",
    "scene",
    "spell",
    "domain",
  ];

  const grouped = $derived.by(() => {
    const map = new Map<PaletteItemKind, CommandPaletteItem[]>();
    for (const item of results) {
      let arr = map.get(item.kind);
      if (!arr) {
        arr = [];
        map.set(item.kind, arr);
      }
      arr.push(item);
    }
    return KIND_ORDER.filter((k) => map.has(k)).map((k) => ({
      kind: k,
      heading: KIND_LABELS[k],
      items: map.get(k)!,
    }));
  });

  function choose(item: CommandPaletteItem) {
    onSelect(item);
    onOpenChange(false);
  }
</script>

<Command.Dialog
  {open}
  onOpenChange={onOpenChange}
  shouldFilter={false}
  title="Jump to Track, PR, Matrix, or Spell"
  description="Search across projects, releases, pull requests, tracks, scenes, matrices, and spells."
>
  <Command.Input
    bind:value={query}
    placeholder="Find a tool, scene, release, or spell…"
  />
  <Command.List class="max-h-[min(65vh,460px)]">
    <Command.Empty>No matching tracks, PRs, scenes, or spells.</Command.Empty>
    {#if editorResults.length}
      <Command.Group heading="Editor">
        {#each editorResults as panel}
          <Command.Item value={panel} onSelect={() => { onEdit?.(panel); onOpenChange(false); }}>
            {commands[panel]}
          </Command.Item>
        {/each}
      </Command.Group>
    {/if}
    {#each grouped as group (group.kind)}
      <Command.Group heading={group.heading}>
        {#each group.items as item (item.id)}
          <Command.Item
            value={item.id}
            onSelect={() => choose(item)}
            class="flex items-center justify-between gap-2 py-2"
          >
            <div class="flex min-w-0 items-center gap-2">
              {#if item.kind === "pr"}
                <GitPullRequestIcon class="size-3.5 shrink-0 text-primary" />
              {:else if item.kind === "release"}
                <TagIcon class="size-3.5 shrink-0 text-muted-foreground" />
              {:else if item.kind === "matrix"}
                <Grid3x3Icon class="size-3.5 shrink-0 text-muted-foreground" />
              {:else if item.kind === "spell"}
                <SparklesIcon class="size-3.5 shrink-0 text-muted-foreground" />
              {:else if item.kind === "project"}
                <LayersIcon class="size-3.5 shrink-0 text-primary" />
              {:else if item.kind === "scene"}
                <FilmIcon class="size-3.5 shrink-0 text-muted-foreground" />
              {:else}
                <FolderOpenIcon class="size-3.5 shrink-0 text-muted-foreground" />
              {/if}
              <div class="min-w-0">
                <div class="truncate text-xs font-medium text-foreground">{item.title}</div>
                <div class="truncate text-[11px] text-muted-foreground">{item.subtitle}</div>
              </div>
            </div>
            <Badge variant="outline" class="shrink-0 font-mono text-[10px]">
              {item.kind}
            </Badge>
          </Command.Item>
        {/each}
      </Command.Group>
    {/each}
  </Command.List>
  <div class="flex items-center justify-between border-t px-3 py-1.5 text-[11px] text-muted-foreground">
    <span class="flex items-center gap-1.5">
      <Kbd>Enter</Kbd>
      <span>Open</span>
      <Kbd>Esc</Kbd>
      <span>Close</span>
    </span>
    <span class="font-mono">{results.length + editorResults.length} matches</span>
  </div>
</Command.Dialog>
