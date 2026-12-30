import { Tooltip as KobalteTooltip } from "@kobalte/core/tooltip";
import { type JSX, Show } from "solid-js";
import { Kbd } from "./Kbd.tsx";

export interface TooltipProps {
  label: string;
  shortcut?: string;
  placement?: "top" | "bottom" | "left" | "right";
  children: JSX.Element;
}

export function Tooltip(props: TooltipProps) {
  return (
    <KobalteTooltip
      openDelay={320}
      closeDelay={60}
      gutter={6}
      placement={props.placement ?? "bottom"}
    >
      <KobalteTooltip.Trigger as="span" class="inline-flex">
        {props.children}
      </KobalteTooltip.Trigger>
      <KobalteTooltip.Portal>
        <KobalteTooltip.Content class="z-50 inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-surface-elevated px-2 py-1 text-[11px] font-medium text-ink shadow-xl backdrop-blur-md">
          <span>{props.label}</span>
          <Show when={props.shortcut}>
            {(sc) => <Kbd class="h-4 text-[9px]">{sc()}</Kbd>}
          </Show>
        </KobalteTooltip.Content>
      </KobalteTooltip.Portal>
    </KobalteTooltip>
  );
}
