export type SafetyLabel = "High" | "Moderate" | "Caution";

export interface ComputeSafetyScoreInput {
  /** Sum of 90-day issue weights (e.g., low=1, medium=2, high=3) near the station. */
  weightedIssues90d: number;
  /** Current crowd score (0..100). */
  crowdLevel: number;
  /** Current hour in IST (0..23). */
  hourIST: number;
  /** Distance to nearest police station in meters (Infinity if none known). */
  nearestPoliceMeters: number;
  /** Distance to nearest hospital/clinic in meters (Infinity if none known). */
  nearestHospitalMeters: number;
}

export interface SafetyBreakdownItem {
  key:
    | "base"
    | "issues_90d"
    | "overcrowding"
    | "night_police_gap"
    | "nearby_police"
    | "nearby_hospital";
  label: string;
  delta: number;
  applied: boolean;
  reason: string;
}

export interface SafetyScoreResult {
  score: number;
  label: SafetyLabel;
  isNightIST: boolean;
  breakdown: SafetyBreakdownItem[];
  disclaimer: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function getSafetyLabel(score: number): SafetyLabel {
  if (score >= 75) return "High";
  if (score >= 50) return "Moderate";
  return "Caution";
}

/**
 * Pure deterministic station safety heuristic (0..100) with transparent breakdown:
 * clamp(
 *   100
 *   - min(40, 4 * weightedIssues90d)
 *   - (crowdLevel > 85 ? 10 : 0)
 *   - ((hourIST >= 22 || hourIST < 5) && nearestPoliceMeters > 800 ? 15 : 0)
 *   + (nearestPoliceMeters <= 500 ? 5 : 0)
 *   + (nearestHospitalMeters <= 1000 ? 5 : 0),
 *   0,
 *   100
 * )
 */
export function computeSafetyScore(
  input: ComputeSafetyScoreInput,
): SafetyScoreResult {
  const safeIssues = Math.max(
    0,
    Number.isFinite(input.weightedIssues90d) ? input.weightedIssues90d : 0,
  );
  const safeCrowd = clamp(input.crowdLevel, 0, 100);
  const hour = ((Math.floor(input.hourIST) % 24) + 24) % 24;
  const policeDist = Number.isFinite(input.nearestPoliceMeters)
    ? Math.max(0, input.nearestPoliceMeters)
    : Number.POSITIVE_INFINITY;
  const hospitalDist = Number.isFinite(input.nearestHospitalMeters)
    ? Math.max(0, input.nearestHospitalMeters)
    : Number.POSITIVE_INFINITY;

  const isNightIST = hour >= 22 || hour < 5;

  const issuePenalty = Math.min(40, 4 * safeIssues);
  const crowdPenalty = safeCrowd > 85 ? 10 : 0;
  const nightPenalty = isNightIST && policeDist > 800 ? 15 : 0;
  const policeBonus = policeDist <= 500 ? 5 : 0;
  const hospitalBonus = hospitalDist <= 1000 ? 5 : 0;

  const rawScore =
    100 -
    issuePenalty -
    crowdPenalty -
    nightPenalty +
    policeBonus +
    hospitalBonus;
  const score = clamp(Math.round(rawScore), 0, 100);

  const breakdown: SafetyBreakdownItem[] = [
    {
      key: "base",
      label: "Base station safety score",
      delta: 100,
      applied: true,
      reason:
        "Baseline score before local risk and emergency proximity adjustments.",
    },
    {
      key: "issues_90d",
      label: "Recent 90-day community issues",
      delta: -Number(issuePenalty.toFixed(2)),
      applied: issuePenalty > 0,
      reason:
        issuePenalty > 0
          ? `Weighted 90-day issue score of ${safeIssues.toFixed(1)} deducts ${issuePenalty.toFixed(1)} pts (capped at -40).`
          : "No recent weighted safety issues reported in the last 90 days.",
    },
    {
      key: "overcrowding",
      label: "Severe crowd congestion (>85)",
      delta: -crowdPenalty,
      applied: crowdPenalty > 0,
      reason:
        crowdPenalty > 0
          ? `Current crowd level (${Math.round(safeCrowd)}/100) exceeds 85.`
          : `Current crowd level (${Math.round(safeCrowd)}/100) is within normal threshold (<= 85).`,
    },
    {
      key: "night_police_gap",
      label: "Late-night police distance (>800 m)",
      delta: -nightPenalty,
      applied: nightPenalty > 0,
      reason:
        nightPenalty > 0
          ? `Late-night IST (${hour}:00) and nearest police is ${Math.round(policeDist)} m (> 800 m).`
          : isNightIST
            ? `Late-night IST (${hour}:00) with police within ${Math.round(policeDist)} m.`
            : "Daytime hours (05:00–21:59 IST).",
    },
    {
      key: "nearby_police",
      label: "Police station within 500 m",
      delta: policeBonus,
      applied: policeBonus > 0,
      reason:
        policeBonus > 0
          ? `Nearest police station is ${Math.round(policeDist)} m away (<= 500 m).`
          : Number.isFinite(policeDist)
            ? `Nearest police station is ${Math.round(policeDist)} m away (> 500 m).`
            : "No police station distance available.",
    },
    {
      key: "nearby_hospital",
      label: "Hospital / clinic within 1 km",
      delta: hospitalBonus,
      applied: hospitalBonus > 0,
      reason:
        hospitalBonus > 0
          ? `Nearest hospital/clinic is ${Math.round(hospitalDist)} m away (<= 1000 m).`
          : Number.isFinite(hospitalDist)
            ? `Nearest hospital/clinic is ${Math.round(hospitalDist)} m away (> 1000 m).`
            : "No hospital distance available.",
    },
  ];

  return {
    score,
    label: getSafetyLabel(score),
    isNightIST,
    breakdown,
    disclaimer:
      "Heuristic indicator based on crowd, recent community reports, time of day, and emergency proximity — not a safety guarantee. Call 112 in an emergency.",
  };
}
