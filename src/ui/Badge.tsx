import { type JSX, splitProps } from "solid-js";
import { cn } from "./cn.ts";

export type BadgeVariant =
  | "neutral"
  | "subtle"
  | "accent"
  | "pr"
  | "mono"
  | "success"
  | "warning"
  | "danger";

export type BadgeSize = "xs" | "sm";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-line bg-bg text-ink",
  subtle: "border-line/70 bg-track/75 text-mute",
  accent: "border-accent/40 bg-accent/12 text-accent",
  pr: "border-accent/40 bg-accent/12 font-mono font-semibold text-accent",
  mono: "border-line/80 bg-track/90 font-mono text-ink/90",
  success: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
  warning: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  danger: "border-rose-500/40 bg-rose-500/12 text-rose-300",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  xs: "px-1.5 py-0.5 text-[10px] leading-none",
  sm: "px-2 py-0.5 text-[11px] leading-tight",
};

export interface BadgeProps extends JSX.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  pill?: boolean;
}

export function badgeStyles(opts?: {
  variant?: BadgeVariant;
  size?: BadgeSize;
  pill?: boolean;
  class?: string;
}): string {
  return cn(
    "inline-flex items-center gap-1 border font-medium whitespace-nowrap tabular-nums",
    opts?.pill ? "rounded-full" : "rounded-md",
    VARIANT_CLASSES[opts?.variant ?? "neutral"],
    SIZE_CLASSES[opts?.size ?? "xs"],
    opts?.class,
  );
}

export function Badge(props: BadgeProps) {
  const [local, rest] = splitProps(props, ["variant", "size", "pill", "class"]);
  return (
    <span
      class={badgeStyles({
        variant: local.variant,
        size: local.size,
        pill: local.pill,
        class: local.class,
      })}
      {...rest}
    />
  );
}
