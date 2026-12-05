import type { HTMLAttributes, ReactNode } from "react";

export type GlassSurfaceVariant =
  "surface" | "elevated" | "sheet" | "control" | "pill";

export type GlassSurfaceElement =
  | "div"
  | "section"
  | "article"
  | "aside"
  | "header"
  | "footer"
  | "main"
  | "nav";

export interface GlassSurfaceProps extends HTMLAttributes<HTMLElement> {
  variant?: GlassSurfaceVariant;
  as?: GlassSurfaceElement;
  interactive?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<GlassSurfaceVariant, string> = {
  surface: "liquid-glass rounded-[var(--radius-card)]",
  elevated: "liquid-glass-elevated rounded-[var(--radius-card)]",
  sheet: "liquid-glass-elevated rounded-[var(--radius-sheet)]",
  control: "liquid-glass rounded-[var(--radius-control)]",
  pill: "liquid-glass rounded-[var(--radius-pill)]",
};

export function GlassSurface({
  variant = "surface",
  as: Component = "div",
  interactive = false,
  className = "",
  children,
  ...rest
}: GlassSurfaceProps) {
  const interactiveClasses = interactive
    ? "transition-[transform,background-color,border-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.98]"
    : "";

  return (
    <Component
      className={`${VARIANT_CLASSES[variant]} text-[var(--ink-primary)] ${interactiveClasses} ${className}`.trim()}
      {...rest}
    >
      {children}
    </Component>
  );
}
