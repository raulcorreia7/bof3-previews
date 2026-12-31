<script lang="ts">
  import { createVirtualizer } from "@tanstack/svelte-virtual";
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import * as Select from "$lib/components/ui/select/index.js";
  import {
    filterSpells,
    SPELL_ELEMENTS,
    SPELL_STATUSES,
    type SpellElement,
    type SpellItem,
    type SpellsManifest,
    type SpellStatus,
  } from "$lib/model.ts";

  interface Props {
    spellsManifest: SpellsManifest | null;
    searchQuery: string;
    activeSpellId: string | null;
    onSelectSpell: (spell: SpellItem) => void;
  }

  let { spellsManifest, searchQuery, activeSpellId, onSelectSpell }: Props = $props();

  let spellElement = $state<SpellElement>("All");
  let spellStatus = $state<SpellStatus>("All");
  let spellScrollEl = $state<HTMLDivElement | null>(null);

  const filteredSpells = $derived.by(() => {
    if (!spellsManifest) return [];
    return filterSpells(spellsManifest.spells, {
      element: spellElement,
      status: spellStatus,
      q: searchQuery,
    });
  });

  const spellVirtualizer = createVirtualizer<HTMLDivElement, HTMLButtonElement>({
    count: 0,
    getScrollElement: () => spellScrollEl,
    estimateSize: () => 46,
    overscan: 10,
  });

  $effect(() => {
    const count = filteredSpells.length;
    const el = spellScrollEl;
    untrack(() => {
      get(spellVirtualizer).setOptions({
        count,
        getScrollElement: () => el,
        estimateSize: () => 46,
        overscan: 10,
      });
    });
  });
</script>

<div class="space-y-1.5 border-b px-2.5 pb-2.5">
  <div class="grid grid-cols-2 gap-1.5">
    <Select.Root
      type="single"
      value={spellElement}
      onValueChange={(v) => {
        if (v) spellElement = v as SpellElement;
      }}
    >
      <Select.Trigger class="h-7 w-full bg-background text-[11px]">
        <span class="truncate">
          {spellElement === "All" ? "Element: All" : spellElement}
        </span>
      </Select.Trigger>
      <Select.Content>
        {#each SPELL_ELEMENTS as el (el)}
          <Select.Item value={el} label={el} class="text-xs">{el}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>

    <Select.Root
      type="single"
      value={spellStatus}
      onValueChange={(v) => {
        if (v) spellStatus = v as SpellStatus;
      }}
    >
      <Select.Trigger class="h-7 w-full bg-background text-[11px]">
        <span class="truncate">
          {spellStatus === "All" ? "Status: All" : spellStatus}
        </span>
      </Select.Trigger>
      <Select.Content>
        {#each SPELL_STATUSES as st (st)}
          <Select.Item value={st} label={st} class="text-xs">{st}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
  <div class="flex items-center justify-between text-[11px] text-muted-foreground">
    <span>Audited spells</span>
    <span class="font-mono">{filteredSpells.length} / {spellsManifest?.spells.length ?? 0}</span>
  </div>
</div>

<div bind:this={spellScrollEl} class="studio-scroll flex-1 overflow-y-auto p-1.5">
  {#if !spellsManifest}
    <div class="p-4 text-center text-xs text-muted-foreground">Loading spell catalog...</div>
  {:else if filteredSpells.length === 0}
    <div class="p-4 text-center text-xs text-muted-foreground">No matching spells.</div>
  {:else}
    <div class="relative w-full" style={`height: ${$spellVirtualizer.getTotalSize()}px;`}>
      {#each $spellVirtualizer.getVirtualItems() as vRow (vRow.key)}
        {#if filteredSpells[vRow.index]}
          <button
            type="button"
            onclick={() => onSelectSpell(filteredSpells[vRow.index]!)}
            style={`position: absolute; top: 0; left: 0; width: 100%; height: ${vRow.size}px; transform: translateY(${vRow.start}px);`}
            class={`flex items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors ${
              activeSpellId === filteredSpells[vRow.index]!.id
                ? "bg-primary/15 font-medium text-primary"
                : "text-foreground/85 hover:bg-accent"
            }`}
          >
            <div class="min-w-0 flex-1">
              <div class="truncate">
                {#if filteredSpells[vRow.index]!.abilityId !== null}
                  <span class="mr-1 font-mono text-[10px] text-muted-foreground">
                    {String(filteredSpells[vRow.index]!.abilityId).padStart(3, "0")}
                  </span>
                {/if}
                <span>{filteredSpells[vRow.index]!.name}</span>
              </div>
              <div class="truncate text-[10px] text-muted-foreground">
                {filteredSpells[vRow.index]!.element} / {filteredSpells[vRow.index]!.family}
              </div>
            </div>
            <Badge
              variant={filteredSpells[vRow.index]!.status === "Fixed" ? "default" : "secondary"}
              class="shrink-0 text-[10px]"
            >
              {filteredSpells[vRow.index]!.status === "Fixed" ? "Fixed" : "OK"}
            </Badge>
          </button>
        {/if}
      {/each}
    </div>
  {/if}
</div>
