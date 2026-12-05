import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { verifyBearerOrSession } from "@/lib/firebase/admin";
import {
  appendTripPoint,
  deleteTrip,
  endTrip,
  getTripWithPoints,
  listUserTrips,
  startTrip,
  type TripRecord,
} from "@/lib/repositories/trips";
import { idempotencyKeySchema, latLngSchema } from "@/lib/validators/common";

const tripStatusParamSchema = z.enum([
  "active",
  "completed",
  "cancelled",
  "planned",
]);

const plannedStopSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  name: z.string().trim().min(1).max(120),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  category: z.string().trim().min(1).max(64).optional(),
});

const startTripSchema = z.object({
  title: z.string().trim().min(1, "Trip title is required").max(120),
  modes: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
  stationsTouched: z
    .array(z.string().trim().min(1).max(128))
    .max(50)
    .optional(),
  plannedStops: z.array(plannedStopSchema).max(30).optional(),
});

const endTripPatchSchema = z.object({
  tripId: z.string().trim().min(1, "tripId is required").max(128),
  action: z.literal("end"),
  modes: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
  stationsTouched: z
    .array(z.string().trim().min(1).max(128))
    .max(50)
    .optional(),
  fallbackDistanceKm: z.number().finite().min(0).max(1000).optional(),
});

const breadcrumbPatchSchema = latLngSchema.extend({
  tripId: z.string().trim().min(1, "tripId is required").max(128),
  action: z.enum(["breadcrumb", "point"]).optional(),
  accuracyM: z.number().finite().min(0).max(10_000).optional(),
  ts: z.string().datetime().optional(),
});

const patchTripSchema = z.union([endTripPatchSchema, breadcrumbPatchSchema]);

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
    const auth = await verifyBearerOrSession(request);
    const tripId = request.nextUrl.searchParams.get("tripId")?.trim();

    if (tripId) {
      const detail = await getTripWithPoints(auth.uid, tripId);
      return NextResponse.json(detail, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const rawStatus = request.nextUrl.searchParams.get("status")?.trim();
    let parsedStatus: z.infer<typeof tripStatusParamSchema> | undefined;
    if (rawStatus) {
      const statusResult = tripStatusParamSchema.safeParse(rawStatus);
      if (!statusResult.success) {
        throw new AppError(
          "VALIDATION_ERROR",
          400,
          "status must be one of active, completed, cancelled, planned",
        );
      }
      parsedStatus = statusResult.data;
    }

    const rawLimit = request.nextUrl.searchParams.get("limit")?.trim();
    let limit: number | undefined;
    if (rawLimit) {
      const num = Number(rawLimit);
      if (!Number.isInteger(num) || num < 1 || num > 200) {
        throw new AppError(
          "VALIDATION_ERROR",
          400,
          "limit must be an integer between 1 and 200",
        );
      }
      limit = num;
    }

    let trips: TripRecord[];
    if (parsedStatus === "planned") {
      const allTrips = await listUserTrips(auth.uid, {
        ...(limit !== undefined ? { limit } : {}),
      });
      trips = allTrips.filter(
        (t) =>
          (t.status as string) === "planned" ||
          (t.status === "active" &&
            Array.isArray(t.plannedStops) &&
            t.plannedStops.length > 0),
      );
    } else {
      trips = await listUserTrips(auth.uid, {
        ...(parsedStatus ? { status: parsedStatus } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
    }

    return NextResponse.json(
      { trips },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("TripsAPI:GET", err, { requestId });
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

    const parsed = startTripSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid trip payload",
        parsed.error.flatten(),
      );
    }

    const trip = await startTrip({
      uid: auth.uid,
      title: parsed.data.title,
      ...(parsed.data.modes ? { modes: parsed.data.modes } : {}),
      ...(parsed.data.stationsTouched
        ? { stationsTouched: parsed.data.stationsTouched }
        : {}),
      ...(parsed.data.plannedStops
        ? { plannedStops: parsed.data.plannedStops }
        : {}),
      idempotencyKey,
    });

    return NextResponse.json(
      { trip },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("TripsAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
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

    const parsed = patchTripSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid trip update payload",
        parsed.error.flatten(),
      );
    }

    const data = parsed.data;
    if (data.action === "end") {
      const trip = await endTrip({
        uid: auth.uid,
        tripId: data.tripId,
        ...(data.modes ? { modes: data.modes } : {}),
        ...(data.stationsTouched
          ? { stationsTouched: data.stationsTouched }
          : {}),
        ...(data.fallbackDistanceKm !== undefined
          ? { fallbackDistanceKm: data.fallbackDistanceKm }
          : {}),
        idempotencyKey,
      });

      return NextResponse.json(
        {
          trip,
          distanceKm: trip.distanceKm,
          co2SavedG: trip.co2SavedGrams,
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const point = await appendTripPoint({
      uid: auth.uid,
      tripId: data.tripId,
      lat: data.lat,
      lng: data.lng,
      ...(data.ts ? { ts: data.ts } : {}),
    });

    return NextResponse.json(
      {
        point,
        ...(data.accuracyM !== undefined ? { accuracyM: data.accuracyM } : {}),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("TripsAPI:PATCH", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    let tripId = request.nextUrl.searchParams.get("tripId")?.trim() ?? "";

    if (!tripId) {
      try {
        const body = (await request.json()) as { tripId?: unknown };
        if (typeof body?.tripId === "string") {
          tripId = body.tripId.trim();
        }
      } catch {
        // Ignore empty/non-JSON DELETE body when tripId is checked below
      }
    }

    if (!tripId || tripId.length > 128) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        "tripId parameter is required",
      );
    }

    await deleteTrip(auth.uid, tripId);

    return NextResponse.json(
      { deleted: true, tripId },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("TripsAPI:DELETE", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
