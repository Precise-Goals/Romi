export type GlassSkeletonVariant =
  "card" | "line" | "circle" | "banner" | "sheet";

export interface GlassSkeletonProps {
  variant?: GlassSkeletonVariant;
  lines?: number;
  label?: string;
  className?: string;
}

export function GlassSkeleton({
  variant = "card",
  lines = 3,
  label = "Loading content",
  className = "",
}: GlassSkeletonProps) {
  if (variant === "circle") {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={`h-11 w-11 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/10 animate-romi-skeleton ${className}`.trim()}
      />
    );
  }

  if (variant === "line") {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={`h-4 w-full rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/10 animate-romi-skeleton ${className}`.trim()}
      />
    );
  }

  if (variant === "banner") {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={`liquid-glass flex items-center gap-3 rounded-[var(--radius-card)] px-4 py-3.5 ${className}`.trim()}
      >
        <div className="h-9 w-9 shrink-0 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/10 animate-romi-skeleton" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-2/5 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/12 animate-romi-skeleton" />
          <div className="h-3 w-4/5 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/8 animate-romi-skeleton" />
        </div>
      </div>
    );
  }

  const radius =
    variant === "sheet"
      ? "rounded-[var(--radius-sheet)]"
      : "rounded-[var(--radius-card)]";
  const lineCount = Math.max(1, Math.min(lines, 6));

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`liquid-glass ${radius} p-5 space-y-3 ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-1/2 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/12 animate-romi-skeleton" />
        <div className="h-5 w-16 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/10 animate-romi-skeleton" />
      </div>
      <div className="space-y-2.5 pt-1">
        {Array.from({ length: lineCount }, (_, index) => (
          <div
            key={index}
            className={`h-3.5 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/9 animate-romi-skeleton ${
              index === lineCount - 1 ? "w-2/3" : "w-full"
            }`}
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
