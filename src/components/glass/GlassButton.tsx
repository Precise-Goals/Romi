"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type GlassButtonVariant =
  "primary" | "secondary" | "ghost" | "danger" | "indigo";
export type GlassButtonSize = "md" | "lg" | "icon";

export interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  rounded?: "control" | "pill" | "card";
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<GlassButtonVariant, string> = {
  primary:
    "bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 font-semibold border border-black/10 dark:border-white/10 shadow-sm",
  secondary:
    "liquid-glass text-[var(--ink-primary)] hover:bg-neutral-100 dark:hover:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 font-medium shadow-xs",
  ghost:
    "liquid-glass text-[var(--ink-primary)] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800",
  danger:
    "bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-black dark:hover:bg-neutral-200 font-semibold border border-neutral-800 dark:border-neutral-200 shadow-sm",
  indigo:
    "bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-black dark:hover:bg-neutral-200 font-semibold border border-neutral-800 dark:border-neutral-200 shadow-sm",
};

const SIZE_CLASSES: Record<GlassButtonSize, string> = {
  md: "min-h-[44px] min-w-[44px] px-4 py-2.5 text-[15px] leading-[1.25]",
  lg: "min-h-[50px] min-w-[44px] px-5 py-3 text-[15px] leading-[1.25]",
  icon: "min-h-[44px] min-w-[44px] h-11 w-11 p-0",
};

export function GlassButton({
  variant = "primary",
  size = "md",
  rounded = "control",
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  type = "button",
  className = "",
  children,
  ...rest
}: GlassButtonProps) {
  const isDisabled = disabled || loading;
  const radiusClass =
    rounded === "pill"
      ? "rounded-[var(--radius-pill)]"
      : rounded === "card"
        ? "rounded-[var(--radius-card)]"
        : "rounded-[var(--radius-control)]";

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 select-none ${radiusClass} ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} transition-[transform,opacity,filter,background-color,border-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <Loader2
          className="h-4 w-4 shrink-0 animate-spin"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ) : (
        leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
      )}
      {children}
      {!loading && rightIcon && (
        <span className="inline-flex shrink-0">{rightIcon}</span>
      )}
    </button>
  );
}
