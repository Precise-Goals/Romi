"use client";

import type { ReactNode } from "react";
import { GlassSurface } from "@/components/glass";

export interface PhaseStageProps {
  phase: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function PhaseStage({
  phase,
  title,
  subtitle,
  children,
}: PhaseStageProps) {
  return (
    <section
      key={phase}
      aria-labelledby={`onboarding-phase-title-${phase}`}
      className="animate-romi-fade-up w-full"
    >
      <GlassSurface variant="elevated" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6">
        <div className="space-y-1.5">
          <h1
            id={`onboarding-phase-title-${phase}`}
            className="text-[24px] font-bold leading-[1.2] tracking-[-0.02em] text-[var(--ink-primary)]"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[15px] leading-[1.5] text-[var(--ink-muted)]">
              {subtitle}
            </p>
          )}
        </div>

        <div className="mt-5 space-y-4">{children}</div>
      </GlassSurface>
    </section>
  );
}
