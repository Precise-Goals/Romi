import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { verifyBearerOrSession } from "@/lib/firebase/admin";
import { clearSessionCookieHeader } from "@/lib/firebase/session";
import {
  deleteUserAccountData,
  getUserProfile,
  listTrustedContacts,
} from "@/lib/repositories/users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    const [profile, trustedContacts] = await Promise.all([
      getUserProfile(auth.uid),
      listTrustedContacts(auth.uid),
    ]);

    return NextResponse.json(
      { profile, trustedContacts },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("ProfileAPI:GET", err, { requestId });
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
    const result = await deleteUserAccountData(auth.uid);

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": clearSessionCookieHeader(),
      },
    });
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("ProfileAPI:DELETE", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
