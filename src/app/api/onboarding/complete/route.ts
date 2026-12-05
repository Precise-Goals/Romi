import { NextResponse, type NextRequest } from "next/server";
import { encryptPan, maskPan } from "@/lib/crypto";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { getAdminDb, verifyBearerOrSession } from "@/lib/firebase/admin";
import {
  isFirestoreUnavailableError,
  localUserStore,
} from "@/lib/store/localStore";
import {
  buildSessionCookieHeader,
  signSessionToken,
} from "@/lib/firebase/session";
import {
  completeOnboardingSchema,
  extractFirstName,
} from "@/lib/validators/onboarding";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppError("INVALID_JSON", 400, "Invalid JSON request body");
    }

    const parsed = completeOnboardingSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const message = firstIssue?.message ?? "Invalid onboarding payload";
      const code = message.startsWith("UNDERAGE_BLOCKED")
        ? "UNDERAGE_BLOCKED"
        : message.startsWith("SELF_TRUSTED_CONTACT")
          ? "SELF_TRUSTED_CONTACT"
          : "VALIDATION_ERROR";
      throw new AppError(code, 400, message, parsed.error.issues);
    }

    const data = parsed.data;
    const nowIso = new Date().toISOString();

    let existingRomiId: string | undefined = auth.romiId;
    let dbFailed = false;

    try {
      const db = getAdminDb();
      const userRef = db.collection("users").doc(auth.uid);
      const userSnap = await userRef.get();
      const existing = userSnap.exists
        ? ((userSnap.data() ?? {}) as Record<string, unknown>)
        : null;

      if (existing && typeof existing.romiId === "string" && existing.romiId) {
        existingRomiId = existing.romiId;
      }
    } catch (dbErr) {
      dbFailed = true;
      logError("OnboardingCompleteAPI:FirestorePrecheckFallback", dbErr);
      const localDoc = localUserStore.getUser(auth.uid);
      if (localDoc?.romiId) {
        existingRomiId = localDoc.romiId;
      }
    }

    const romiId = existingRomiId ?? `ROMI-PUN-${Date.now().toString(36).toUpperCase()}`;

    let panMasked: string | undefined;
    let verifiedTravellerBadge = false;

    if (data.pan) {
      const encryptedPan = encryptPan(data.pan);
      panMasked = maskPan(data.pan);
      verifiedTravellerBadge = true;

      if (!dbFailed) {
        try {
          const db = getAdminDb();
          const userRef = db.collection("users").doc(auth.uid);
          await userRef
            .collection("private")
            .doc("kyc")
            .set(
              {
                ...encryptedPan,
                panMasked,
                updatedAt: nowIso,
              },
              { merge: true },
            );
        } catch {
          // ignore kyc save failure in fallback mode
        }
      }
    }

    const profileUpdate: Record<string, unknown> = {
      uid: auth.uid,
      romiId,
      fullName: data.fullName,
      firstName: extractFirstName(data.fullName),
      email: data.email,
      authProvider: data.authProvider,
      phone: data.phone,
      permanentAddress: data.permanentAddress,
      dob: data.dob,
      designation: data.designation.type,
      ...(data.designation.detail
        ? { designationDetail: data.designation.detail }
        : {}),
      ...(data.workplace ? { workplace: data.workplace } : {}),
      verifiedTravellerBadge,
      ...(panMasked ? { panMasked } : {}),
      consentGiven: true,
      consentGivenAt: nowIso,
      onboardingStatus: "complete",
      currentPhase: 10,
      updatedAt: nowIso,
    };

    if (!dbFailed) {
      try {
        const db = getAdminDb();
        const userRef = db.collection("users").doc(auth.uid);
        await userRef.set(profileUpdate, { merge: true });

        if (data.trustedContact) {
          const contactsCol = userRef.collection("trusted_contacts");
          const existingContacts = await contactsCol
            .where("phone", "==", data.trustedContact.phone)
            .limit(1)
            .get();

          if (existingContacts.empty) {
            const contactRef = contactsCol.doc();
            await contactRef.set({
              id: contactRef.id,
              name: data.trustedContact.name,
              phone: data.trustedContact.phone,
              relationship: data.trustedContact.relationship,
              createdAt: nowIso,
            });
          }
        }
      } catch (dbErr) {
        if (!isFirestoreUnavailableError(dbErr)) {
          throw dbErr;
        }
        logError("OnboardingCompleteAPI:FirestoreWriteFallback", dbErr);
      }
    }

    // Always update local store
    localUserStore.setUser(auth.uid, {
      ...profileUpdate,
      trustedContact: data.trustedContact
        ? {
            id: "tc-" + Date.now(),
            name: data.trustedContact.name,
            phone: data.trustedContact.phone,
            relationship: data.trustedContact.relationship,
            createdAt: nowIso,
          }
        : undefined,
    });

    const sessionToken = await signSessionToken({
      uid: auth.uid,
      romiId,
      onboardingComplete: true,
    });

    return NextResponse.json(
      {
        ok: true,
        uid: auth.uid,
        romiId,
        onboardingStatus: "complete",
        verifiedTravellerBadge,
        ...(panMasked ? { panMasked } : {}),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": buildSessionCookieHeader(sessionToken),
        },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("OnboardingCompleteAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
