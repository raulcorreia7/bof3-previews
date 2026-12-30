import { type JSX, splitProps } from "solid-js";
import { cn } from "./cn.ts";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "outline"
  | "subtle"
  | "emerald"
  | "danger";

export type ButtonSize = "xs" | "sm" | "md" | "icon";

const BASE =
  "studio-btn inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none transition-[background-color,border-color,color,transform,box-shadow] duration-120 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent hover:no-underline";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-accent/80 bg-accent text-accent-ink font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_1px_2px_rgba(0,0,0,0.3)] hover:brightness-108",
  secondary:
    "border border-line bg-surface text-ink shadow-[var(--inset-highlight)] hover:border-line-strong hover:bg-surface-elevated aria-pressed:border-accent/70 aria-pressed:bg-accent/14 aria-pressed:text-accent data-[selected]:border-accent/70 data-[selected]:bg-accent/14 data-[selected]:text-accent data-[active=true]:border-accent/70 data-[active=true]:bg-accent/14 data-[active=true]:text-accent",
  outline:
    "border border-line bg-bg/70 text-ink hover:border-line-strong hover:bg-surface aria-pressed:border-accent/70 aria-pressed:bg-accent/14 aria-pressed:text-accent data-[selected]:border-accent/70 data-[selected]:bg-accent/14 data-[selected]:text-accent",
  subtle:
    "border border-line/70 bg-bg/55 text-mute hover:border-line-strong hover:bg-surface hover:text-ink aria-pressed:border-accent/65 aria-pressed:bg-accent/14 aria-pressed:text-accent data-[selected]:border-accent/65 data-[selected]:bg-accent/14 data-[selected]:text-accent",
  ghost:
    "border border-transparent bg-transparent text-mute hover:border-line/70 hover:bg-surface/85 hover:text-ink aria-pressed:border-accent/55 aria-pressed:bg-accent/14 aria-pressed:text-accent data-[active=true]:border-accent/55 data-[active=true]:bg-accent/14 data-[active=true]:text-accent",
  emerald:
    "border border-emerald-500/40 bg-emerald-500/12 text-emerald-300 shadow-[var(--inset-highlight)] hover:border-emerald-400/65 hover:bg-emerald-500/18 aria-pressed:border-emerald-400/75 aria-pressed:bg-emerald-500/22",
  danger:
    "border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:border-rose-400/65 hover:bg-rose-500/18 aria-pressed:border-rose-400/75 aria-pressed:bg-rose-500/22",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-6.5 rounded-md px-2 text-[11px] leading-none",
  sm: "h-7.5 rounded-lg px-2.5 text-xs leading-none",
  md: "h-8.5 rounded-lg px-3 text-xs leading-none",
  icon: "h-7.5 min-w-7.5 rounded-md px-1.5 text-xs leading-none",
};

export function buttonStyles(opts?: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
  fullWidth?: boolean;
  class?: string;
}): string {
  const variant = opts?.variant ?? "secondary";
  const size = opts?.size ?? "sm";
  return cn(
    BASE,
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    opts?.fullWidth && "w-full",
    opts?.active && "border-accent/65 bg-accent/14 text-accent",
    opts?.class,
  );
}

export interface ButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
  fullWidth?: boolean;
}

export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, [
    "variant",
    "size",
    "active",
    "fullWidth",
    "class",
    "type",
  ]);
  return (
    <button
      type={local.type ?? "button"}
      data-active={local.active ? "true" : undefined}
      class={buttonStyles({
        variant: local.variant,
        size: local.size,
        active: local.active,
        fullWidth: local.fullWidth,
        class: local.class,
      })}
      {...rest}
    />
  );
}
