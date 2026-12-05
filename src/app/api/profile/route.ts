import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { getAdminDb, verifyBearerOrSession } from "@/lib/firebase/admin";
import { clearSessionCookieHeader } from "@/lib/firebase/session";
import {
  deleteUserAccountData,
  getUserProfile,
  listTrustedContacts,
} from "@/lib/repositories/users";
import {
  isFirestoreUnavailableError,
  localUserStore,
} from "@/lib/store/localStore";

const patchProfileSchema = z
  .object({
    preferredLanguage: z.enum(["en", "hi", "mr"]).optional(),
    homeStation: z.string().trim().min(1).max(120).optional(),
    workplace: z.string().trim().min(1).max(160).optional(),
    designation: z.string().trim().min(1).max(120).optional(),
  })
  .refine(
    (data) =>
      data.preferredLanguage !== undefined ||
      data.homeStation !== undefined ||
      data.workplace !== undefined ||
      data.designation !== undefined,
    { message: "At least one profile field must be provided" },
  );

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

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    const body = (await request.json().catch(() => null)) as unknown;
    const parsed = patchProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid profile update", {
        issues: parsed.error.issues,
      });
    }

    const nowIso = new Date().toISOString();
    const updates: Record<string, unknown> = {
      ...parsed.data,
      updatedAt: nowIso,
    };

    try {
      const db = getAdminDb();
      await db.collection("users").doc(auth.uid).set(updates, { merge: true });
    } catch (dbErr) {
      if (!isFirestoreUnavailableError(dbErr)) {
        throw dbErr;
      }
      localUserStore.setUser(auth.uid, updates);
    }

    const profile = await getUserProfile(auth.uid);
    return NextResponse.json(
      { profile },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("ProfileAPI:PATCH", err, { requestId });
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
