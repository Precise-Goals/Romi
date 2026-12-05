import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { planMultimodalRoute, type RouteMode } from "@/lib/routing/planner";
import { latLngSchema } from "@/lib/validators/common";

const routeRequestSchema = z.object({
  from: latLngSchema,
  to: latLngSchema,
  modes: z.array(z.enum(["walk", "metro"])).min(1).max(2).optional(),
});

async function handleRoutePlan(
  payload: unknown,
  signal: AbortSignal,
  requestId?: string,
): Promise<NextResponse> {
  const parsed = routeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new AppError(
      "VALIDATION_ERROR",
      400,
      parsed.error.issues[0]?.message ?? "Invalid route request parameters",
    );
    logError("RouteAPI", err, { requestId });
    return errorResponse(err, requestId);
  }

  const route = await planMultimodalRoute({
    from: parsed.data.from,
    to: parsed.data.to,
    modes: parsed.data.modes,
    signal,
  });

  return NextResponse.json(
    { route },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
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
    return await handleRoutePlan(body, request.signal, requestId);
  } catch (err) {
    logError("RouteAPI:POST", err, { requestId });
    return errorResponse(err, requestId);
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const sp = request.nextUrl.searchParams;
    const fromLat = Number(sp.get("fromLat"));
    const fromLng = Number(sp.get("fromLng"));
    const toLat = Number(sp.get("toLat"));
    const toLng = Number(sp.get("toLng"));
    const rawModes = sp.get("modes");

    const modes: RouteMode[] | undefined = rawModes
      ? (rawModes
          .split(",")
          .map((m) => m.trim().toLowerCase())
          .filter(Boolean) as RouteMode[])
      : undefined;

    return await handleRoutePlan(
      {
        from: { lat: fromLat, lng: fromLng },
        to: { lat: toLat, lng: toLng },
        ...(modes ? { modes } : {}),
      },
      request.signal,
      requestId,
    );
  } catch (err) {
    logError("RouteAPI:GET", err, { requestId });
    return errorResponse(err, requestId);
  }
}
