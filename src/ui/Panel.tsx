import { type JSX, splitProps } from "solid-js";
import { cn } from "./cn.ts";

export function Panel(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn("flex h-full min-h-0 flex-col bg-panel text-ink", local.class)}
      {...rest}
    />
  );
}

export function PanelHeader(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn(
        "flex shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-3.5 py-2.5",
        local.class,
      )}
      {...rest}
    />
  );
}

export function PanelSection(props: JSX.HTMLAttributes<HTMLElement>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <section
      class={cn("border-b border-line-subtle px-3.5 py-3 last:border-b-0", local.class)}
      {...rest}
    />
  );
}

export function SectionLabel(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn(
        "text-[10px] font-semibold tracking-[0.08em] text-mute/90 uppercase select-none",
        local.class,
      )}
      {...rest}
    />
  );
}

export function SurfaceCard(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn(
        "rounded-xl border border-line bg-panel/95 p-3.5 shadow-[var(--inset-highlight)]",
        local.class,
      )}
      {...rest}
    />
  );
}
