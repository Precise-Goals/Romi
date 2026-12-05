import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { verifyBearerOrSession } from "@/lib/firebase/admin";
import { exportUserData } from "@/lib/repositories/users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    const bundle = await exportUserData(auth.uid);

    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="romi-data-export.json"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("ProfileExportAPI:GET", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
