import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { fetchOrsIsochrone } from "@/lib/routing/ors";
import { latLngSchema } from "@/lib/validators/common";

const isochroneSchema = z.object({
  lat: latLngSchema.shape.lat,
  lng: latLngSchema.shape.lng,
  minutes: z
    .array(z.number().int().min(1).max(60))
    .min(1)
    .max(5)
    .default([5, 10, 15]),
});

async function handleIsochrone(
  payload: unknown,
  signal: AbortSignal,
  requestId?: string,
): Promise<NextResponse> {
  const parsed = isochroneSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new AppError(
      "VALIDATION_ERROR",
      400,
      parsed.error.issues[0]?.message ?? "Invalid isochrone parameters",
    );
    logError("IsochroneAPI", err, { requestId });
    return errorResponse(err, requestId);
  }

  const isochrone = await fetchOrsIsochrone({
    origin: { lat: parsed.data.lat, lng: parsed.data.lng },
    minutes: parsed.data.minutes,
    signal,
  });

  return NextResponse.json(isochrone, {
    status: 200,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("VALIDATION_ERROR", 400, "Request body must be valid JSON");
    }
    return await handleIsochrone(body, request.signal, requestId);
  } catch (err) {
    logError("IsochroneAPI:POST", err, { requestId });
    return errorResponse(err, requestId);
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const sp = request.nextUrl.searchParams;
    const lat = Number(sp.get("lat"));
    const lng = Number(sp.get("lng"));
    const rawMinutes = sp.get("minutes");

    const minutes = rawMinutes
      ? rawMinutes
          .split(",")
          .map((m) => Number(m.trim()))
          .filter((n) => Number.isFinite(n))
      : undefined;

    return await handleIsochrone(
      {
        lat,
        lng,
        ...(minutes ? { minutes } : {}),
      },
      request.signal,
      requestId,
    );
  } catch (err) {
    logError("IsochroneAPI:GET", err, { requestId });
    return errorResponse(err, requestId);
  }
}
