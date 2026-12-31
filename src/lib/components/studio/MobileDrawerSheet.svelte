<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Sheet from "$lib/components/ui/sheet/index.js";

  interface Props {
    open: boolean;
    side: "left" | "right";
    onOpenChange: (open: boolean) => void;
    children: Snippet;
  }

  let { open, side, onOpenChange, children }: Props = $props();
</script>

<Sheet.Root {open} {onOpenChange}>
  <Sheet.Content {side} class="w-[min(86vw,340px)] bg-card p-0 pt-10">
    {@render children()}
  </Sheet.Content>
</Sheet.Root>
