import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { verifyBearerOrSession } from "@/lib/firebase/admin";
import {
  createSosEvent,
  deactivateSosEvent,
  listUserSosEvents,
  updateSosLocation,
} from "@/lib/repositories/sos";
import { idempotencyKeySchema, latLngSchema } from "@/lib/validators/common";

const createSosSchema = latLngSchema.extend({
  tripId: z.string().trim().min(1).max(128).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

const patchSosDeactivateSchema = z.object({
  sosId: z.string().trim().min(1, "sosId is required").max(128),
  action: z.literal("deactivate"),
});

const patchSosLocationSchema = latLngSchema.extend({
  sosId: z.string().trim().min(1, "sosId is required").max(128),
  action: z.literal("location"),
});

const patchSosSchema = z.discriminatedUnion("action", [
  patchSosDeactivateSchema,
  patchSosLocationSchema,
]);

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
    const events = await listUserSosEvents(auth.uid);

    return NextResponse.json(
      { events },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SosAPI:GET", err, { requestId });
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

    const parsed = createSosSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid SOS payload",
        parsed.error.flatten(),
      );
    }

    const result = await createSosEvent({
      uid: auth.uid,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      tripId: parsed.data.tripId ?? null,
      note: parsed.data.note ?? null,
      idempotencyKey,
    });

    return NextResponse.json(
      {
        sosId: result.sosId,
        liveUrl: result.livePath,
        livePath: result.livePath,
        liveToken: result.liveToken,
        lat: result.lat,
        lng: result.lng,
        active: result.active,
        createdAt: result.createdAt,
        expiresAt: result.expiresAt,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SosAPI:POST", err, { requestId });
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("INVALID_JSON", 400, "Request body must be valid JSON");
    }

    const parsed = patchSosSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid SOS update payload",
        parsed.error.flatten(),
      );
    }

    const data = parsed.data;
    if (data.action === "deactivate") {
      const result = await deactivateSosEvent({
        uid: auth.uid,
        sosId: data.sosId,
      });
      return NextResponse.json(result, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const result = await updateSosLocation({
      uid: auth.uid,
      sosId: data.sosId,
      lat: data.lat,
      lng: data.lng,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SosAPI:PATCH", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
