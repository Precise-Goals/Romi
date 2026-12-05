import type { HTMLAttributes, ReactNode } from "react";

export type GlassChipVariant =
  | "default"
  | "surface"
  | "elevated"
  | "primary"
  | "ghost"
  | "outline"
  | "danger";

export type GlassChipSize = "sm" | "md" | "lg";

export interface GlassChipProps extends HTMLAttributes<
  HTMLDivElement | HTMLButtonElement | HTMLSpanElement
> {
  variant?: GlassChipVariant;
  size?: GlassChipSize;
  active?: boolean;
  interactive?: boolean;
  icon?: ReactNode;
  as?: "span" | "div" | "button";
  children: ReactNode;
}

const VARIANT_CLASSES: Record<GlassChipVariant, string> = {
  default:
    "liquid-glass text-[var(--ink-primary)] border border-neutral-200/80 dark:border-neutral-800",
  surface:
    "liquid-glass text-[var(--ink-primary)] border border-neutral-200/80 dark:border-neutral-800",
  elevated:
    "liquid-glass-elevated text-[var(--ink-primary)] border border-neutral-300/80 dark:border-neutral-700 shadow-sm",
  primary:
    "bg-black text-white dark:bg-white dark:text-black border border-black dark:border-white shadow-xs font-semibold",
  ghost:
    "bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-neutral-200 dark:border-neutral-800",
  outline:
    "bg-transparent text-[var(--ink-primary)] border border-neutral-300 dark:border-neutral-700",
  danger:
    "bg-neutral-100 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border border-neutral-400 dark:border-neutral-700",
};

const SIZE_CLASSES: Record<GlassChipSize, string> = {
  sm: "px-2.5 py-0.5 text-[11px] gap-1",
  md: "px-3 py-1 text-[12px] gap-1.5",
  lg: "px-3.5 py-1.5 text-[13px] gap-2",
};

export function GlassChip({
  variant = "default",
  size = "md",
  active = false,
  interactive = false,
  icon,
  as: Component = "span",
  className = "",
  children,
  ...rest
}: GlassChipProps) {
  const activeClasses = active
    ? "bg-black text-white dark:bg-white dark:text-black border-black dark:border-white font-semibold"
    : "";

  const interactiveClasses = interactive
    ? "cursor-pointer transition-[transform,background-color,color,border-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.96] hover:border-neutral-400 dark:hover:border-neutral-600"
    : "";

  return (
    <Component
      className={`inline-flex items-center justify-center font-medium rounded-[var(--radius-pill)] tracking-tight ${SIZE_CLASSES[size]} ${active ? activeClasses : VARIANT_CLASSES[variant]} ${interactiveClasses} ${className}`.trim()}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      {children}
    </Component>
  );
}
