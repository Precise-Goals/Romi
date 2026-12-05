import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { AppError } from "@/lib/errors";
import { withIdempotency } from "@/lib/repositories/users";

export const ISSUE_CATEGORIES = [
  "harassment",
  "overcrowding",
  "theft",
  "infrastructure",
  "overcharging",
  "accident",
  "cleanliness",
  "other",
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const ISSUE_SEVERITIES = ["low", "medium", "high"] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

const SEVERITY_WEIGHT_MAP: Record<IssueSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export interface IssueRecord {
  id: string;
  userId: string;
  tripId: string | null;
  stationId: string | null;
  category: IssueCategory;
  severity: IssueSeverity;
  severityWeight: number;
  note: string;
  photoStoragePath: string | null;
  lat: number;
  lng: number;
  anonymous: boolean;
  createdAt: string;
}

export interface CoarsePublicIssueRecord {
  id: string;
  stationId: string | null;
  category: IssueCategory;
  severity: IssueSeverity;
  severityWeight: number;
  coarseLat: number;
  coarseLng: number;
  createdAt: string;
}

export interface CreateIssueInput {
  uid: string;
  tripId?: string | null;
  stationId?: string | null;
  category: IssueCategory;
  severity: IssueSeverity;
  note: string;
  photoStoragePath?: string | null;
  lat: number;
  lng: number;
  anonymous?: boolean;
  idempotencyKey?: string | null;
}

/**
 * Rounds a WGS84 coordinate to a ~200m public grid (0.002 deg).
 */
export function roundCoarseCoord(val: number): number {
  return Math.round(val * 500) / 500;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates that an uploaded Storage object belongs to the authenticated user's prefix.
 */
export function validatePhotoStoragePath(
  uid: string,
  photoStoragePath: string,
): string {
  const trimmed = photoStoragePath.trim();
  const pattern = new RegExp(
    `^issues/${escapeRegex(uid)}/[A-Za-z0-9_-]+\\.(jpg|jpeg|png|webp)$`,
  );
  if (!pattern.test(trimmed)) {
    throw new AppError(
      "INVALID_PHOTO_PATH",
      400,
      "photoStoragePath must belong to the authenticated user under issues/{uid}/",
    );
  }
  return trimmed;
}

export async function createIssue(
  input: CreateIssueInput,
): Promise<{ issue: IssueRecord; coarse: CoarsePublicIssueRecord }> {
  const validatedPhotoPath = input.photoStoragePath
    ? validatePhotoStoragePath(input.uid, input.photoStoragePath)
    : null;

  return withIdempotency(
    input.uid,
    input.idempotencyKey,
    "POST:/api/issues",
    async () => {
      const db = getAdminDb();
      const issueRef = db.collection("issues").doc();
      const coarseRef = db.collection("public_issues_coarse").doc(issueRef.id);
      const createdAt = new Date().toISOString();
      const severityWeight = SEVERITY_WEIGHT_MAP[input.severity];

      const issue: IssueRecord = {
        id: issueRef.id,
        userId: input.uid,
        tripId: input.tripId ?? null,
        stationId: input.stationId ?? null,
        category: input.category,
        severity: input.severity,
        severityWeight,
        note: input.note.trim(),
        photoStoragePath: validatedPhotoPath,
        lat: input.lat,
        lng: input.lng,
        anonymous: Boolean(input.anonymous),
        createdAt,
      };

      const coarse: CoarsePublicIssueRecord = {
        id: issueRef.id,
        stationId: input.stationId ?? null,
        category: input.category,
        severity: input.severity,
        severityWeight,
        coarseLat: roundCoarseCoord(input.lat),
        coarseLng: roundCoarseCoord(input.lng),
        createdAt,
      };

      const batch = db.batch();
      batch.set(issueRef, issue);
      batch.set(coarseRef, coarse);
      await batch.commit();

      return { issue, coarse };
    },
  );
}

export async function listUserIssues(
  uid: string,
  limit: number = 50,
): Promise<IssueRecord[]> {
  const db = getAdminDb();
  const snap = await db
    .collection("issues")
    .where("userId", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(Math.max(1, Math.min(200, limit)))
    .get();

  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<IssueRecord, "id">),
  }));
}

export async function listCoarseHeatmapIssues(
  options: {
    stationId?: string;
    limit?: number;
  } = {},
): Promise<CoarsePublicIssueRecord[]> {
  const db = getAdminDb();
  const limit = Math.max(1, Math.min(500, options.limit ?? 200));

  let query: FirebaseFirestore.Query = db.collection("public_issues_coarse");
  if (options.stationId) {
    query = query.where("stationId", "==", options.stationId);
  }

  const snap = await query.orderBy("createdAt", "desc").limit(limit).get();

  return snap.docs.map((doc) => {
    const data = doc.data() as Record<string, unknown>;
    return {
      id: doc.id,
      stationId: (data.stationId as string | null | undefined) ?? null,
      category: data.category as IssueCategory,
      severity: data.severity as IssueSeverity,
      severityWeight:
        typeof data.severityWeight === "number" ? data.severityWeight : 1,
      coarseLat: Number(data.coarseLat),
      coarseLng: Number(data.coarseLng),
      createdAt: String(data.createdAt ?? ""),
    };
  });
}

export async function getWeightedIssues90d(
  stationId: string,
  nowMs: number = Date.now(),
): Promise<number> {
  const db = getAdminDb();
  const cutoffIso = new Date(nowMs - 90 * 24 * 60 * 60 * 1000).toISOString();

  const snap = await db
    .collection("public_issues_coarse")
    .where("stationId", "==", stationId)
    .where("createdAt", ">=", cutoffIso)
    .orderBy("createdAt", "desc")
    .limit(200)
    .get();

  let weightedSum = 0;
  for (const doc of snap.docs) {
    const data = doc.data() as Record<string, unknown>;
    if (typeof data.severityWeight === "number") {
      weightedSum += data.severityWeight;
    } else if (data.severity === "high") {
      weightedSum += 3;
    } else if (data.severity === "medium") {
      weightedSum += 2;
    } else {
      weightedSum += 1;
    }
  }

  return weightedSum;
}
