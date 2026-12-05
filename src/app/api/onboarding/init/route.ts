import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { getAdminDb, verifyBearerOrSession } from "@/lib/firebase/admin";
import { withIdempotency } from "@/lib/repositories/users";
import { localUserStore } from "@/lib/store/localStore";
import { idempotencyKeySchema } from "@/lib/validators/common";

const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const MAX_ROMI_ID_ATTEMPTS = 5;

function generateRomiIdCandidate(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += CROCKFORD_BASE32[bytes[i]! % 32];
  }
  return `ROMI-PUN-${suffix}`;
}

function sanitizeResumeData(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const allowedKeys = [
    "fullName",
    "firstName",
    "email",
    "authProvider",
    "phone",
    "permanentAddress",
    "dob",
    "panMasked",
    "verifiedTravellerBadge",
    "designation",
    "designationDetail",
    "workplace",
    "trustedContact",
    "consentGiven",
    "preferredLanguage",
  ] as const;

  const resumeData: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (raw[key] !== undefined) {
      resumeData[key] = raw[key];
    }
  }
  return resumeData;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const auth = await verifyBearerOrSession(request);
    if (auth.source !== "bearer") {
      throw new AppError(
        "UNAUTHORIZED",
        401,
        "Firebase Bearer ID token is required to initialize onboarding",
      );
    }

    const rawIdempotencyKey = request.headers.get("x-idempotency-key");
    const parsedKey = idempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!parsedKey.success) {
      throw new AppError(
        "MISSING_IDEMPOTENCY_KEY",
        400,
        "Valid X-Idempotency-Key header (8-128 characters) is required",
      );
    }

    let result: unknown;
    try {
      result = await withIdempotency(
        auth.uid,
        parsedKey.data,
        "POST:/api/onboarding/init",
        async () => {
          const db = getAdminDb();
          const userRef = db.collection("users").doc(auth.uid);
          const nowIso = new Date().toISOString();

          return db.runTransaction(async (tx) => {
            const userSnap = await tx.get(userRef);
            if (userSnap.exists) {
              const existing = (userSnap.data() ?? {}) as Record<
                string,
                unknown
              >;
              if (typeof existing.romiId === "string" && existing.romiId) {
                return {
                  uid: auth.uid,
                  romiId: existing.romiId,
                  currentPhase:
                    typeof existing.currentPhase === "number"
                      ? existing.currentPhase
                      : 1,
                  onboardingStatus:
                    typeof existing.onboardingStatus === "string"
                      ? existing.onboardingStatus
                      : "in_progress",
                  updatedAt:
                    typeof existing.updatedAt === "string"
                      ? existing.updatedAt
                      : nowIso,
                  resumeData: sanitizeResumeData(existing),
                };
              }
            }

            let reservedRomiId: string | null = null;
            let romiIdRef: FirebaseFirestore.DocumentReference | null = null;

            for (let attempt = 0; attempt < MAX_ROMI_ID_ATTEMPTS; attempt++) {
              const candidate = generateRomiIdCandidate();
              const candidateRef = db.collection("romi_ids").doc(candidate);
              const candidateSnap = await tx.get(candidateRef);
              if (!candidateSnap.exists) {
                reservedRomiId = candidate;
                romiIdRef = candidateRef;
                break;
              }
            }

            if (!reservedRomiId || !romiIdRef) {
              throw new AppError(
                "ROMI_ID_COLLISION",
                503,
                "Unable to reserve a unique Romi ID, please retry",
              );
            }

            tx.set(romiIdRef, {
              uid: auth.uid,
              romiId: reservedRomiId,
              createdAt: nowIso,
            });

            const initialUserDoc: Record<string, unknown> = {
              uid: auth.uid,
              romiId: reservedRomiId,
              currentPhase: 1,
              onboardingStatus: "in_progress",
              preferredLanguage: "en",
              createdAt: nowIso,
              updatedAt: nowIso,
            };

            if (auth.email) {
              initialUserDoc.email = auth.email;
            }

            tx.set(userRef, initialUserDoc, { merge: true });

            return {
              uid: auth.uid,
              romiId: reservedRomiId,
              currentPhase: 1,
              onboardingStatus: "in_progress",
              updatedAt: nowIso,
              resumeData: sanitizeResumeData(initialUserDoc),
            };
          });
        },
      );
    } catch (dbErr: unknown) {
      const errMsg = dbErr instanceof Error ? dbErr.message : String(dbErr);
      // Fallback gracefully when Firestore API is disabled or not yet provisioned in Google Cloud
      if (
        errMsg.includes("PERMISSION_DENIED") ||
        errMsg.includes("Cloud Firestore API has not been used") ||
        errMsg.includes("disabled")
      ) {
        logError("OnboardingInitAPI:FirestoreDisabledFallback", dbErr);
        const existing = localUserStore.getUser(auth.uid);
        const nowIso = new Date().toISOString();
        if (existing?.romiId) {
          result = {
            uid: auth.uid,
            romiId: existing.romiId,
            currentPhase: existing.currentPhase ?? 1,
            onboardingStatus: existing.onboardingStatus ?? "in_progress",
            updatedAt: existing.updatedAt ?? nowIso,
            resumeData: sanitizeResumeData(existing as unknown as Record<string, unknown>),
          };
        } else {
          let reservedRomiId = "";
          for (let attempt = 0; attempt < MAX_ROMI_ID_ATTEMPTS; attempt++) {
            const candidate = generateRomiIdCandidate();
            if (!localUserStore.hasRomiId(candidate)) {
              reservedRomiId = candidate;
              break;
            }
          }
          if (!reservedRomiId) {
            reservedRomiId = `ROMI-PUN-${Date.now().toString(36).toUpperCase()}`;
          }
          localUserStore.reserveRomiId(reservedRomiId, auth.uid, nowIso);
          const initial = localUserStore.setUser(auth.uid, {
            romiId: reservedRomiId,
            currentPhase: 1,
            onboardingStatus: "in_progress",
            preferredLanguage: "en",
            createdAt: nowIso,
            updatedAt: nowIso,
            email: auth.email,
          });
          result = {
            uid: auth.uid,
            romiId: reservedRomiId,
            currentPhase: 1,
            onboardingStatus: "in_progress",
            updatedAt: nowIso,
            resumeData: sanitizeResumeData(initial as unknown as Record<string, unknown>),
          };
        }
      } else {
        throw dbErr;
      }
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("OnboardingInitAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
