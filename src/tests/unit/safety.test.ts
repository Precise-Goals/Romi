import { describe, expect, it } from "vitest";
import { computeCrowdScore } from "@/lib/crowd";
import { computeSafetyScore } from "@/lib/safetyScore";

describe("Crowd & SafetyScore heuristics", () => {
  it("computes deterministic bounded crowd scores 0..100", () => {
    const morningPeak = computeCrowdScore({
      stationType: "metro",
      timestamp: Date.UTC(2026, 11, 4, 3, 30), // 09:00 IST Friday
    });
    expect(morningPeak.score).toBeGreaterThanOrEqual(0);
    expect(morningPeak.score).toBeLessThanOrEqual(100);
    expect(["Calm", "Moderate", "Busy", "Packed"]).toContain(morningPeak.label);
  });

  it("computes bounded safety scores and applies police/hospital/night rules", () => {
    const daySafe = computeSafetyScore({
      weightedIssues90d: 0,
      crowdLevel: 35,
      hourIST: 14,
      nearestPoliceMeters: 300,
      nearestHospitalMeters: 600,
    });
    const nightCaution = computeSafetyScore({
      weightedIssues90d: 10,
      crowdLevel: 92,
      hourIST: 23,
      nearestPoliceMeters: 1500,
      nearestHospitalMeters: 2500,
    });
    expect(daySafe.score).toBe(100);
    expect(nightCaution.score).toBeLessThan(daySafe.score);
    expect(nightCaution.score).toBeGreaterThanOrEqual(0);
  });
});
