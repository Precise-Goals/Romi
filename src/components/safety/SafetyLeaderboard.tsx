"use client";

import { useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { GlassSurface } from "@/components/glass";
import { computeSafetyScore } from "@/lib/safetyScore";

const FEATURED_STATIONS = [
  { id: "civil-court", name: "Civil Court Interchange", policeM: 420, hospitalM: 780 },
  { id: "pune-railway-station", name: "Pune Railway Station", policeM: 250, hospitalM: 450 },
  { id: "deccan-gymkhana", name: "Deccan Gymkhana", policeM: 380, hospitalM: 600 },
  { id: "shivajinagar", name: "Shivajinagar", policeM: 320, hospitalM: 820 },
  { id: "swargate", name: "Swargate", policeM: 450, hospitalM: 900 },
];

export function SafetyLeaderboard() {
  const [showFormula, setShowFormula] = useState(false);
  const hour = new Date().getHours();

  const rows = FEATURED_STATIONS.map((s) => {
    const res = computeSafetyScore({
      weightedIssues90d: 0,
      crowdLevel: 45,
      hourIST: hour,
      nearestPoliceMeters: s.policeM,
      nearestHospitalMeters: s.hospitalM,
    });
    return { ...s, score: res.score, label: res.label };
  }).sort((a, b) => b.score - a.score);

  return (
    <GlassSurface variant="elevated" className="space-y-3 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--ok)]" />
          <h2 className="text-[18px] font-bold text-[var(--ink-primary)]">
            Station Safety Index
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="inline-flex min-h-[44px] items-center gap-1 text-[12px] font-semibold text-[var(--ink-muted)]"
        >
          Formula
          <ChevronDown
            className={`h-4 w-4 transition ${showFormula ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {showFormula && (
        <p className="rounded-[var(--radius-control)] bg-[var(--glass-surface)] p-3 text-[12px] text-[var(--ink-muted)]">
          Heuristic baseline (0–100): starts at 100, subtracts weighted 90-day
          issues, high-crowd (&gt;85) penalty, and late-night distance penalty
          (22:00–05:00 if police &gt;800m), and adds proximity bonuses for police
          (&le;500m) and hospital (&le;1km). Estimated guidance only—always dial
          112 in emergencies.
        </p>
      )}

      <div className="space-y-2">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 py-2.5"
          >
            <div>
              <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
                {row.name}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Police ~{row.policeM}m · Hospital ~{row.hospitalM}m
              </p>
            </div>
            <span className="rounded-full bg-[var(--ok)]/15 px-3 py-1 text-[13px] font-bold text-[var(--ok)] tabular-nums">
              {row.score}/100
            </span>
          </div>
        ))}
      </div>
    </GlassSurface>
  );
}
