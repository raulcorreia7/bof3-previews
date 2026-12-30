import { type JSX, splitProps } from "solid-js";
import { cn } from "./cn.ts";

export interface KbdProps extends JSX.HTMLAttributes<HTMLElement> {}

export function Kbd(props: KbdProps) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <kbd
      class={cn(
        "inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-[4px] border border-line bg-bg/95 px-1 font-mono text-[10px] leading-none font-medium text-mute shadow-[0_1px_0_var(--line)] tabular-nums",
        local.class,
      )}
      {...rest}
    />
  );
}
