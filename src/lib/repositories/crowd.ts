import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  computeCrowdScore,
  crowdLevelToWeight,
  type CrowdReportInput,
  type CrowdScoreResult,
  type CrowdStationType,
} from "@/lib/crowd";
import { withIdempotency } from "@/lib/repositories/users";

export const CROWD_REPORT_TTL_MINUTES = 45;

export interface CrowdReportRecord {
  id: string;
  stationId: string;
  userId: string;
  level: number;
  weight: number;
  createdAt: string;
  expiresAt: string;
}

export interface SubmitCrowdReportInput {
  uid: string;
  stationId: string;
  stationType?: CrowdStationType;
  level: number;
  trustWeight?: number;
  idempotencyKey?: string | null;
}

export interface SubmitCrowdReportResult {
  report: CrowdReportRecord;
  crowd: CrowdScoreResult;
}

function parseTimestamp(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (typeof raw === "number") return new Date(raw).toISOString();
  if (
    raw &&
    typeof raw === "object" &&
    "toDate" in raw &&
    typeof (raw as { toDate: unknown }).toDate === "function"
  ) {
    return (raw as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date(0).toISOString();
}

export async function getActiveCrowdReports(
  stationId: string,
  nowMs: number = Date.now(),
): Promise<CrowdReportInput[]> {
  const db = getAdminDb();
  const cutoffIso = new Date(
    nowMs - CROWD_REPORT_TTL_MINUTES * 60_000,
  ).toISOString();

  const snap = await db
    .collection("crowd_reports")
    .where("stationId", "==", stationId)
    .where("createdAt", ">", cutoffIso)
    .orderBy("createdAt", "desc")
    .limit(100)
    .get();

  const reports: CrowdReportInput[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() as Record<string, unknown>;
    const reportedAt = parseTimestamp(data.createdAt);
    const level = typeof data.level === "number" ? data.level : undefined;
    const weight = typeof data.weight === "number" ? data.weight : undefined;
    reports.push({
      reportedAt,
      ...(weight !== undefined ? { weight } : {}),
      ...(level !== undefined ? { level } : {}),
    });
  }

  return reports;
}

export async function getStationCrowdScore(
  stationId: string,
  stationType: CrowdStationType = "metro",
  nowMs: number = Date.now(),
): Promise<CrowdScoreResult> {
  const reports = await getActiveCrowdReports(stationId, nowMs);
  return computeCrowdScore({
    stationType,
    timestamp: nowMs,
    reports,
  });
}

export async function submitCrowdReport(
  input: SubmitCrowdReportInput,
): Promise<SubmitCrowdReportResult> {
  return withIdempotency(
    input.uid,
    input.idempotencyKey,
    "POST:/api/crowd",
    async () => {
      const db = getAdminDb();
      const nowMs = Date.now();
      const createdAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(
        nowMs + CROWD_REPORT_TTL_MINUTES * 60_000,
      ).toISOString();

      const safeLevel = Math.max(0, Math.min(100, Math.round(input.level)));
      const weight = crowdLevelToWeight(safeLevel, input.trustWeight ?? 1);

      const docRef = db.collection("crowd_reports").doc();
      const record: CrowdReportRecord = {
        id: docRef.id,
        stationId: input.stationId,
        userId: input.uid,
        level: safeLevel,
        weight,
        createdAt,
        expiresAt,
      };

      await docRef.set(record);

      const crowd = await getStationCrowdScore(
        input.stationId,
        input.stationType ?? "metro",
        nowMs,
      );

      return { report: record, crowd };
    },
  );
}
