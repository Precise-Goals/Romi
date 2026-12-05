"use client";

import { GlassSurface } from "@/components/glass";

export interface ProgressRailProps {
  currentPhase: number;
  totalPhases?: number;
  phaseTitle: string;
  romiId?: string;
}

export function ProgressRail({
  currentPhase,
  totalPhases = 10,
  phaseTitle,
  romiId,
}: ProgressRailProps) {
  const clampedPhase = Math.min(Math.max(currentPhase, 1), totalPhases);
  const progressPercent = Math.round((clampedPhase / totalPhases) * 100);

  return (
    <header className="w-full space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Step{" "}
            <span className="tabular-nums text-[var(--ink-primary)]">
              {clampedPhase}
            </span>{" "}
            of <span className="tabular-nums">{totalPhases}</span>
          </p>
          <p className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">
            {phaseTitle}
          </p>
        </div>

        {romiId && (
          <GlassSurface
            variant="pill"
            className="shrink-0 px-3 py-1 text-[12px] font-semibold tracking-wide text-[var(--ink-primary)] tabular-nums"
          >
            {romiId}
          </GlassSurface>
        )}
      </div>

      <div
        role="progressbar"
        aria-label="Onboarding progress"
        aria-valuemin={1}
        aria-valuemax={totalPhases}
        aria-valuenow={clampedPhase}
        className="h-2 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/10"
      >
        <div
          className="h-full rounded-[var(--radius-pill)] bg-[var(--saffron)] transition-[width] duration-300 ease-[var(--ease-decel)]"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </header>
  );
}
