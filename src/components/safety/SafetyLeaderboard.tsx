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
    <div className="space-y-4 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
          <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            Station Safety Index
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="inline-flex min-h-[44px] items-center gap-1 text-[12px] font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
        >
          Formula
          <ChevronDown
            className={`h-4 w-4 transition ${showFormula ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {showFormula && (
        <p className="rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800/60 p-3.5 text-[12px] text-neutral-600 dark:text-neutral-300">
          Heuristic baseline (0–100): starts at 100, subtracts weighted 90-day
          issues, high-crowd (&gt;85) penalty, and late-night distance penalty
          (22:00–05:00 if police &gt;800m), and adds proximity bonuses for police
          (&le;500m) and hospital (&le;1km). Estimated guidance only—always dial
          112 in emergencies.
        </p>
      )}

      <div className="space-y-2.5">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/40 px-4 py-3"
          >
            <div>
              <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                {row.name}
              </p>
              <p className="text-[12px] text-neutral-500">
                Police ~{row.policeM}m · Hospital ~{row.hospitalM}m
              </p>
            </div>
            <span className="rounded-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-1 text-[13px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums shadow-sm">
              {row.score}/100
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
