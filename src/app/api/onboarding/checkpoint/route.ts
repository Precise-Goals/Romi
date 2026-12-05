import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { getAdminDb, verifyBearerOrSession } from "@/lib/firebase/admin";
import { localUserStore } from "@/lib/store/localStore";
import {
  checkpointPatchSchema,
  classifyAgeCompliance,
  extractFirstName,
} from "@/lib/validators/onboarding";

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppError("INVALID_JSON", 400, "Invalid JSON request body");
    }

    const parsed = checkpointPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const message = firstIssue?.message ?? "Invalid onboarding checkpoint";
      const code = message.startsWith("PAN_NOT_ALLOWED_IN_CHECKPOINT")
        ? "PAN_NOT_ALLOWED_IN_CHECKPOINT"
        : message.startsWith("SELF_TRUSTED_CONTACT")
          ? "SELF_TRUSTED_CONTACT"
          : "VALIDATION_ERROR";
      throw new AppError(code, 400, message, parsed.error.issues);
    }

    const data = parsed.data;
    const nowIso = new Date().toISOString();

    let outcome: unknown;
    try {
      const db = getAdminDb();
      const userRef = db.collection("users").doc(auth.uid);

      outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const existing = snap.exists
          ? ((snap.data() ?? {}) as Record<string, unknown>)
          : {};

        if (existing.onboardingStatus === "complete") {
          throw new AppError(
            "ONBOARDING_ALREADY_COMPLETE",
            409,
            "Onboarding is already complete",
          );
        }

        if (
          data.expectedUpdatedAt !== undefined &&
          existing.updatedAt !== undefined &&
          String(existing.updatedAt) !== String(data.expectedUpdatedAt)
        ) {
          throw new AppError(
            "STALE_DRAFT_CONFLICT",
            409,
            "Onboarding profile was updated in another tab. Reload the latest draft.",
          );
        }

        const patchFields: Record<string, unknown> = {
          uid: auth.uid,
          updatedAt: nowIso,
        };

        if (data.fullName !== undefined) {
          patchFields.fullName = data.fullName;
          patchFields.firstName = extractFirstName(data.fullName);
        }
        if (data.email !== undefined) {
          patchFields.email = data.email;
        }
        if (data.authProvider !== undefined) {
          patchFields.authProvider = data.authProvider;
        }
        if (data.phone !== undefined) {
          patchFields.phone = data.phone;
        }
        if (data.permanentAddress !== undefined) {
          patchFields.permanentAddress = data.permanentAddress;
        }
        if (data.designation !== undefined) {
          patchFields.designation = data.designation.type;
          if (data.designation.detail !== undefined) {
            patchFields.designationDetail = data.designation.detail;
          }
        }
        if (data.workplace !== undefined) {
          patchFields.workplace = data.workplace;
        }
        if (data.trustedContact !== undefined) {
          patchFields.trustedContact = data.trustedContact;
        }
        if (data.consentGiven !== undefined) {
          patchFields.consentGiven = data.consentGiven;
        }

        let resolvedStatus =
          data.onboardingStatus ??
          (typeof existing.onboardingStatus === "string"
            ? existing.onboardingStatus
            : "in_progress");
        let resolvedPhase =
          data.currentPhase ??
          (typeof existing.currentPhase === "number" ? existing.currentPhase : 1);

        if (data.dob !== undefined) {
          patchFields.dob = data.dob;
          const compliance = classifyAgeCompliance(data.dob);
          if (compliance === "blocked_underage") {
            resolvedStatus = "blocked_underage";
            resolvedPhase = Math.min(resolvedPhase, 5);
          } else if (resolvedStatus === "blocked_underage") {
            resolvedStatus = "in_progress";
          }
        }

        patchFields.onboardingStatus = resolvedStatus;
        patchFields.currentPhase = resolvedPhase;

        tx.set(userRef, patchFields, { merge: true });

        return {
          ok: true,
          uid: auth.uid,
          currentPhase: resolvedPhase,
          onboardingStatus: resolvedStatus,
          updatedAt: nowIso,
        };
      });
    } catch (dbErr: unknown) {
      const errMsg = dbErr instanceof Error ? dbErr.message : String(dbErr);
      if (
        errMsg.includes("PERMISSION_DENIED") ||
        errMsg.includes("Cloud Firestore API has not been used") ||
        errMsg.includes("disabled")
      ) {
        logError("OnboardingCheckpointAPI:FirestoreDisabledFallback", dbErr);
        const existing = localUserStore.getUser(auth.uid) ?? { uid: auth.uid };
        let resolvedStatus = data.onboardingStatus ?? existing.onboardingStatus ?? "in_progress";
        let resolvedPhase = data.currentPhase ?? existing.currentPhase ?? 1;

        if (data.dob !== undefined) {
          const compliance = classifyAgeCompliance(data.dob);
          if (compliance === "blocked_underage") {
            resolvedStatus = "blocked_underage";
            resolvedPhase = Math.min(resolvedPhase, 5);
          }
        }

        localUserStore.setUser(auth.uid, {
          ...(data.fullName !== undefined ? { fullName: data.fullName, firstName: extractFirstName(data.fullName) } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(data.authProvider !== undefined ? { authProvider: data.authProvider } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.permanentAddress !== undefined ? { permanentAddress: data.permanentAddress } : {}),
          ...(data.dob !== undefined ? { dob: data.dob } : {}),
          ...(data.designation !== undefined ? { designation: data.designation.type, designationDetail: data.designation.detail } : {}),
          ...(data.workplace !== undefined ? { workplace: data.workplace } : {}),
          ...(data.trustedContact !== undefined ? { trustedContact: { id: "tc-" + Date.now(), name: data.trustedContact.name, phone: data.trustedContact.phone, relationship: data.trustedContact.relationship, createdAt: nowIso } } : {}),
          ...(data.consentGiven !== undefined ? { consentGiven: data.consentGiven } : {}),
          onboardingStatus: resolvedStatus,
          currentPhase: resolvedPhase,
          updatedAt: nowIso,
        });

        outcome = {
          ok: true,
          uid: auth.uid,
          currentPhase: resolvedPhase,
          onboardingStatus: resolvedStatus,
          updatedAt: nowIso,
        };
      } else {
        throw dbErr;
      }
    }

    return NextResponse.json(outcome, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("OnboardingCheckpointAPI:PATCH", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
