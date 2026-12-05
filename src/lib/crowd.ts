export type CrowdLabel = "Calm" | "Moderate" | "Busy" | "Packed";

export type CrowdStationType = "metro" | "rail" | "bus" | "hub";

export interface CrowdReportInput {
  /** Contribution weight in crowd score units (typically -20..+35 or +5..+30). */
  weight?: number;
  /** Optional raw reported crowd level (0..100) if weight is not precomputed. */
  level?: number;
  /** Reporter trust multiplier (0.25..1.5), defaults to 1. */
  trustWeight?: number;
  /** Timestamp of the report (Date, epoch ms, or ISO string). */
  reportedAt: Date | number | string;
}

export interface ComputeCrowdScoreInput {
  stationType: CrowdStationType;
  /** Target evaluation time (Date, epoch ms, or ISO string). */
  timestamp: Date | number | string;
  reports?: readonly CrowdReportInput[];
  /** Optional manual event override boost (e.g., Ganeshotsav / IPL match). */
  eventBoost?: number;
}

export interface CrowdScoreResult {
  score: number;
  label: CrowdLabel;
  baseScore: number;
  reportDelta: number;
  activeReportCount: number;
  hourIST: number;
  isWeekend: boolean;
}

const MAX_REPORT_AGE_MINUTES = 45;
const DECAY_TAU_MINUTES = 20;
const IST_OFFSET_MS = 330 * 60 * 1000;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function toEpochMs(value: Date | number | string): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Extracts IST (Asia/Kolkata, UTC+05:30) hour (0..23) and weekend flag deterministically
 * regardless of the server or browser timezone.
 */
export function getISTClock(timestamp: Date | number | string): {
  hourIST: number;
  minuteIST: number;
  isWeekend: boolean;
} {
  const utcMs = toEpochMs(timestamp);
  const istDate = new Date(utcMs + IST_OFFSET_MS);
  const hourIST = istDate.getUTCHours();
  const minuteIST = istDate.getUTCMinutes();
  const day = istDate.getUTCDay(); // 0 = Sun, 6 = Sat
  return {
    hourIST,
    minuteIST,
    isWeekend: day === 0 || day === 6,
  };
}

/**
 * Time-of-day baseline crowd heuristic for Pune transit nodes (0..100).
 * Peak weekday commute windows: 08:00-10:59 and 17:00-20:59 IST.
 */
export function getBaseCrowdScore(
  stationType: CrowdStationType,
  hourIST: number,
  isWeekend: boolean,
): number {
  const h = ((Math.floor(hourIST) % 24) + 24) % 24;

  const typeOffset: Record<CrowdStationType, number> = {
    metro: 0,
    rail: 10,
    bus: 4,
    hub: 12,
  };

  let timeCurve: number;
  if (h >= 0 && h < 5) {
    timeCurve = 8;
  } else if (h >= 5 && h < 7) {
    timeCurve = isWeekend ? 16 : 24;
  } else if (h >= 7 && h < 8) {
    timeCurve = isWeekend ? 24 : 42;
  } else if (h >= 8 && h <= 10) {
    // Morning rush
    timeCurve = isWeekend ? 36 : 64;
  } else if (h >= 11 && h < 16) {
    // Midday / tourist & shopping window
    timeCurve = isWeekend ? 48 : 38;
  } else if (h >= 16 && h < 17) {
    timeCurve = isWeekend ? 50 : 48;
  } else if (h >= 17 && h <= 20) {
    // Evening rush (Pune traffic + return commute)
    timeCurve = isWeekend ? 56 : 68;
  } else if (h >= 21 && h < 23) {
    timeCurve = isWeekend ? 42 : 34;
  } else {
    timeCurve = 16;
  }

  return clamp(Math.round(timeCurve + typeOffset[stationType]), 0, 100);
}

export function getCrowdLabel(score: number): CrowdLabel {
  const rounded = clamp(Math.round(score), 0, 100);
  if (rounded <= 30) return "Calm";
  if (rounded <= 60) return "Moderate";
  if (rounded <= 85) return "Busy";
  return "Packed";
}

export function crowdLevelToWeight(
  level: number,
  trustWeight: number = 1,
): number {
  const safeTrust = clamp(trustWeight, 0.25, 1.5);
  // Maps 0..100 report to a signed delta around neutral (45) so Calm reports pull down and Packed push up.
  const centered = ((clamp(level, 0, 100) - 45) / 55) * 28;
  return Number((centered * safeTrust).toFixed(3));
}

/**
 * Pure deterministic crowd formula:
 * crowd = clamp(base(stationType, hourIST, isWeekend) + sum(weight_i * exp(-ageMin_i / 20)), 0, 100)
 * over active reports strictly younger than 45 minutes.
 */
export function computeCrowdScore(
  input: ComputeCrowdScoreInput,
): CrowdScoreResult {
  const evalMs = toEpochMs(input.timestamp);
  const { hourIST, isWeekend } = getISTClock(evalMs);
  const baseScore = getBaseCrowdScore(input.stationType, hourIST, isWeekend);

  let reportDelta = 0;
  let activeReportCount = 0;

  for (const report of input.reports ?? []) {
    const reportMs = toEpochMs(report.reportedAt);
    const ageMin = (evalMs - reportMs) / 60_000;
    if (
      !Number.isFinite(ageMin) ||
      ageMin < 0 ||
      ageMin >= MAX_REPORT_AGE_MINUTES
    ) {
      continue;
    }

    const weight =
      typeof report.weight === "number" && Number.isFinite(report.weight)
        ? report.weight
        : typeof report.level === "number" && Number.isFinite(report.level)
          ? crowdLevelToWeight(report.level, report.trustWeight ?? 1)
          : 0;

    reportDelta += weight * Math.exp(-ageMin / DECAY_TAU_MINUTES);
    activeReportCount += 1;
  }

  const eventBoost =
    typeof input.eventBoost === "number" && Number.isFinite(input.eventBoost)
      ? input.eventBoost
      : 0;

  const score = clamp(Math.round(baseScore + reportDelta + eventBoost), 0, 100);

  return {
    score,
    label: getCrowdLabel(score),
    baseScore,
    reportDelta: Number(reportDelta.toFixed(2)),
    activeReportCount,
    hourIST,
    isWeekend,
  };
}
