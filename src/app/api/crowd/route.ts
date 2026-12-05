import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCrowdLabel, type CrowdStationType } from "@/lib/crowd";
import { findNearestEmergency, getStationById } from "@/lib/data/puneData";
import { AppError, errorResponse, logError } from "@/lib/errors";
import {
  isFirebaseAdminConfigured,
  verifyBearerOrSession,
} from "@/lib/firebase/admin";
import {
  getStationCrowdScore,
  submitCrowdReport,
} from "@/lib/repositories/crowd";
import { getWeightedIssues90d } from "@/lib/repositories/issues";
import { computeSafetyScore } from "@/lib/safetyScore";
import { idempotencyKeySchema } from "@/lib/validators/common";

const CROWD_STATION_TYPES = ["metro", "rail", "bus", "hub"] as const;

const submitCrowdSchema = z.object({
  stationId: z.string().trim().min(1, "stationId is required").max(128),
  level: z
    .number()
    .finite()
    .min(0, "level must be between 0 and 100")
    .max(100, "level must be between 0 and 100"),
  stationType: z.enum(CROWD_STATION_TYPES).optional(),
});

function resolveStationType(
  category: string,
  override?: CrowdStationType,
): CrowdStationType {
  if (override) return override;
  if (category === "metro" || category === "rail" || category === "bus") {
    return category;
  }
  return "hub";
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
    const stationId = request.nextUrl.searchParams.get("stationId")?.trim() ?? "";
    if (!stationId || stationId.length > 128) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        "stationId query parameter is required",
      );
    }

    const stationTypeParam = request.nextUrl.searchParams
      .get("stationType")
      ?.trim();
    let stationTypeOverride: CrowdStationType | undefined;
    if (stationTypeParam) {
      const parsedType = z.enum(CROWD_STATION_TYPES).safeParse(stationTypeParam);
      if (!parsedType.success) {
        throw new AppError(
          "VALIDATION_ERROR",
          400,
          "stationType must be one of metro, rail, bus, hub",
        );
      }
      stationTypeOverride = parsedType.data;
    }

    if (!isFirebaseAdminConfigured()) {
      logError(
        "CrowdAPI",
        new Error("Firebase Admin credentials are not configured"),
        { stationId, requestId },
      );
      throw new AppError(
        "FIREBASE_ADMIN_UNCONFIGURED",
        503,
        "Firebase Admin credentials are not configured",
      );
    }

    const station = await getStationById(stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        404,
        `Station "${stationId}" not found`,
      );
    }

    const stationType = resolveStationType(station.category, stationTypeOverride);
    const nowMs = Date.now();

    const [crowd, weightedIssues90d, nearestPolice, nearestHospitals] =
      await Promise.all([
        getStationCrowdScore(station.id, stationType, nowMs),
        getWeightedIssues90d(station.id, nowMs),
        findNearestEmergency({
          lat: station.lat,
          lng: station.lng,
          types: ["police"],
          limit: 1,
        }),
        findNearestEmergency({
          lat: station.lat,
          lng: station.lng,
          types: ["hospital", "clinic"],
          limit: 1,
        }),
      ]);

    const nearestPoliceMeters =
      nearestPolice[0]?.distanceMeters ?? Number.POSITIVE_INFINITY;
    const nearestHospitalMeters =
      nearestHospitals[0]?.distanceMeters ?? Number.POSITIVE_INFINITY;

    const safety = computeSafetyScore({
      weightedIssues90d,
      crowdLevel: crowd.score,
      hourIST: crowd.hourIST,
      nearestPoliceMeters,
      nearestHospitalMeters,
    });

    return NextResponse.json(
      {
        stationId: station.id,
        stationName: station.name,
        stationType,
        crowd: {
          ...crowd,
          label: getCrowdLabel(crowd.score),
        },
        safety,
        weightedIssues90d,
        nearestPoliceMeters: Number.isFinite(nearestPoliceMeters)
          ? nearestPoliceMeters
          : null,
        nearestHospitalMeters: Number.isFinite(nearestHospitalMeters)
          ? nearestHospitalMeters
          : null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("CrowdAPI:GET", err, { requestId });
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

    const parsed = submitCrowdSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid crowd report payload",
        parsed.error.flatten(),
      );
    }

    const station = await getStationById(parsed.data.stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        404,
        `Station "${parsed.data.stationId}" not found`,
      );
    }

    const stationType = resolveStationType(
      station.category,
      parsed.data.stationType,
    );

    const result = await submitCrowdReport({
      uid: auth.uid,
      stationId: station.id,
      stationType,
      level: parsed.data.level,
      idempotencyKey,
    });

    return NextResponse.json(
      {
        report: result.report,
        crowd: result.crowd,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("CrowdAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
