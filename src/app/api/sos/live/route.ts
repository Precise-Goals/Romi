import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { getLiveSosByToken } from "@/lib/repositories/sos";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const token = request.nextUrl.searchParams.get("token")?.trim() ?? "";
    if (!token || token.length > 256) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        "token query parameter is required",
      );
    }

    const live = await getLiveSosByToken(token);
    if (!live) {
      throw new AppError(
        "SOS_NOT_FOUND_OR_EXPIRED",
        404,
        "Live SOS link is inactive, expired, or unavailable",
      );
    }

    return NextResponse.json(
      {
        active: live.active,
        lat: live.lat,
        lng: live.lng,
        updatedAt: live.updatedAt,
        expiresAt: live.expiresAt,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SosLiveAPI:GET", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
}
