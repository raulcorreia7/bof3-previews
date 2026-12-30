import { For, type JSX, Show } from "solid-js";
import { cn } from "./cn.ts";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  title?: string;
  icon?: () => JSX.Element;
  count?: number;
  class?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: "xs" | "sm";
  tone?: "surface" | "accent";
  fullWidth?: boolean;
  responsiveFullWidth?: boolean;
  role?: "group" | "tablist";
  class?: string;
}

export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const size = () => props.size ?? "sm";
  const tone = () => props.tone ?? "surface";
  const isTablist = () => props.role === "tablist";

  return (
    <div
      role={props.role ?? "group"}
      aria-label={props.ariaLabel}
      class={cn(
        "studio-seg inline-flex items-center gap-0.5 rounded-lg border border-line bg-bg/95 p-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.28)]",
        props.fullWidth && "flex w-full",
        props.responsiveFullWidth && "flex w-full md:inline-flex md:w-auto",
        props.class,
      )}
    >
      <For each={props.options}>
        {(opt) => {
          const selected = () => props.value === opt.value;
          return (
            <button
              type="button"
              role={isTablist() ? "tab" : undefined}
              aria-selected={isTablist() ? selected() : undefined}
              aria-pressed={!isTablist() ? selected() : undefined}
              data-selected={selected() ? "" : undefined}
              title={opt.title}
              onClick={() => props.onChange(opt.value)}
              class={cn(
                "studio-seg-item inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-transparent font-medium whitespace-nowrap select-none transition-[background-color,border-color,color,transform,box-shadow] duration-120 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                size() === "xs"
                  ? props.fullWidth
                    ? "h-6 px-1 text-[11px] leading-none"
                    : "h-6 px-2 text-[11px] leading-none"
                  : "h-7 px-2.5 text-xs leading-none",
                props.fullWidth && "min-w-0 flex-1",
                props.responsiveFullWidth && "flex-1 md:flex-initial",
                selected()
                  ? tone() === "accent"
                    ? "border-accent/70 bg-accent text-accent-ink font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_1px_2px_rgba(0,0,0,0.28)]"
                    : "border-line-strong/85 bg-surface-elevated text-ink font-semibold shadow-[var(--inset-highlight),0_1px_2px_rgba(0,0,0,0.25)]"
                  : "text-mute hover:text-ink",
                opt.class,
              )}
            >
              <Show when={opt.icon}>{(renderIcon) => renderIcon()()}</Show>
              <span>{opt.label}</span>
              <Show when={opt.count !== undefined}>
                <span class="text-[10px] opacity-75 tabular-nums">{opt.count}</span>
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}
