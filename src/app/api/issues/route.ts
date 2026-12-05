import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { verifyBearerOrSession } from "@/lib/firebase/admin";
import {
  createIssue,
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  listCoarseHeatmapIssues,
  listUserIssues,
  type IssueSeverity,
} from "@/lib/repositories/issues";
import { idempotencyKeySchema, latLngSchema } from "@/lib/validators/common";

const severityInputSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.enum(ISSUE_SEVERITIES),
]);

const createIssueSchema = latLngSchema.extend({
  category: z.enum(ISSUE_CATEGORIES),
  severity: severityInputSchema,
  note: z.string().trim().min(1, "Issue note is required").max(1000),
  stationId: z.string().trim().min(1).max(128).nullable().optional(),
  tripId: z.string().trim().min(1).max(128).nullable().optional(),
  photoStoragePath: z.string().nullable().optional(),
  anonymous: z.boolean().optional(),
});

function normalizeSeverity(
  input: z.infer<typeof severityInputSchema>,
): IssueSeverity {
  if (input === 1 || input === "low") return "low";
  if (input === 2 || input === "medium") return "medium";
  return "high";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertOwnedPhotoStoragePath(
  uid: string,
  photoStoragePath: string,
): string {
  const pattern = new RegExp(
    `^issues/${escapeRegex(uid)}/[A-Za-z0-9_-]+\\.(jpg|jpeg|png|webp)$`,
  );
  if (!pattern.test(photoStoragePath)) {
    throw new AppError(
      "FORBIDDEN_STORAGE_PATH",
      403,
      "photoStoragePath must match issues/{uid}/{file}.(jpg|jpeg|png|webp)",
    );
  }
  return photoStoragePath;
}

function readOptionalIdempotencyKey(request: NextRequest): string | null {
  const raw = request.headers.get("x-idempotency-key");
  if (raw === null) return null;
  const parsed = idempotencyKeySchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_IDEMPOTENCY_KEY",
      400,
      parsed.error.issues[0]?.message ?? "Invalid X-Idempotency-Key header",
    );
  }
  return parsed.data;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const rawScope = request.nextUrl.searchParams.get("scope")?.trim();
    const scope = rawScope || "mine";

    if (scope !== "mine" && scope !== "heatmap") {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        "scope must be 'mine' or 'heatmap'",
      );
    }

    const stationId = request.nextUrl.searchParams.get("stationId")?.trim();
    const rawLimit = request.nextUrl.searchParams.get("limit")?.trim();
    let limit: number | undefined;
    if (rawLimit) {
      const num = Number(rawLimit);
      if (!Number.isInteger(num) || num < 1 || num > 500) {
        throw new AppError(
          "VALIDATION_ERROR",
          400,
          "limit must be an integer between 1 and 500",
        );
      }
      limit = num;
    }

    if (scope === "heatmap") {
      const issues = await listCoarseHeatmapIssues({
        ...(stationId ? { stationId } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });

      const sanitized = issues.map((item) => ({
        id: item.id,
        stationId: item.stationId,
        category: item.category,
        severity: item.severity,
        severityWeight: item.severityWeight,
        coarseLat: item.coarseLat,
        coarseLng: item.coarseLng,
        createdAt: item.createdAt,
      }));

      return NextResponse.json(
        { scope: "heatmap", issues: sanitized },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const auth = await verifyBearerOrSession(request);
    const issues = await listUserIssues(auth.uid, limit);

    return NextResponse.json(
      { scope: "mine", issues },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("IssuesAPI:GET", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    const idempotencyKey = readOptionalIdempotencyKey(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("INVALID_JSON", 400, "Request body must be valid JSON");
    }

    const parsed = createIssueSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid issue payload",
        parsed.error.flatten(),
      );
    }

    const data = parsed.data;
    const validatedPhotoPath =
      data.photoStoragePath !== undefined && data.photoStoragePath !== null
        ? assertOwnedPhotoStoragePath(auth.uid, data.photoStoragePath)
        : null;

    const result = await createIssue({
      uid: auth.uid,
      category: data.category,
      severity: normalizeSeverity(data.severity),
      note: data.note,
      lat: data.lat,
      lng: data.lng,
      stationId: data.stationId ?? null,
      tripId: data.tripId ?? null,
      photoStoragePath: validatedPhotoPath,
      anonymous: Boolean(data.anonymous),
      idempotencyKey,
    });

    return NextResponse.json(
      {
        issue: result.issue,
        coarse: result.coarse,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("IssuesAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
