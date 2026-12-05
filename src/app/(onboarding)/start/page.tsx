"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getRedirectResult,
  onAuthStateChanged,
  signInAnonymously,
  type User,
} from "firebase/auth";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSkeleton,
  GlassSurface,
  OfflineBanner,
} from "@/components/glass";
import { AuthUpgradeCard } from "@/components/onboarding/AuthUpgradeCard";
import { PhaseStage } from "@/components/onboarding/PhaseStage";
import { ProgressRail } from "@/components/onboarding/ProgressRail";
import { RomiPassCard } from "@/components/onboarding/RomiPassCard";
import { useOffline } from "@/hooks/useOffline";
import { logError } from "@/lib/errors";
import { getFirebaseAuth } from "@/lib/firebase/client";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingDraft,
} from "@/lib/onboarding/draftStore";
import {
  classifyAgeCompliance,
  completeOnboardingSchema,
  DESIGNATION_OPTIONS,
  designationSchema,
  dobSchema,
  extractFirstName,
  fullNameSchema,
  indianMobileSchema,
  panSchema,
  permanentAddressSchema,
  trustedContactSchema,
  workplaceSchema,
  type AuthProvider,
  type DesignationType,
} from "@/lib/validators/onboarding";

const PHASE_TITLES: Record<number, string> = {
  1: "Your Name",
  2: "Email & Account Security",
  3: "Mobile Number",
  4: "Permanent Address",
  5: "Date of Birth",
  6: "PAN Verification (Optional)",
  7: "Your Commute Profile",
  8: "Workplace or Institution",
  9: "DPDP Consent & Safety Contact",
  10: "Welcome to Romi",
};

interface ApiErrorState {
  code: string;
  message: string;
  requestId?: string;
}

interface InitApiResponse {
  uid: string;
  romiId: string;
  currentPhase: number;
  onboardingStatus: "in_progress" | "blocked_underage" | "complete";
  updatedAt?: string;
  resumeData?: Partial<OnboardingDraft> & {
    designation?: string;
    designationDetail?: string;
    panMasked?: string;
    verifiedTravellerBadge?: boolean;
  };
}

function OnboardingSkeleton() {
  return (
    <main className="min-h-dvh-safe mx-auto flex w-full max-w-lg flex-col justify-between px-4 py-6">
      <div className="space-y-6">
        <GlassSkeleton variant="line" className="h-4 w-32" />
        <GlassSkeleton variant="card" className="h-72 w-full" />
      </div>
      <GlassSkeleton variant="card" className="h-12 w-full" />
    </main>
  );
}

function getOrCreateInitIdempotencyKey(uid: string): string {
  const storageKey = `romi_init_idem_${uid}`;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const created =
      typeof window.crypto?.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `init-${uid}-${Date.now()}`;
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return typeof window.crypto?.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `init-${uid}-${Date.now()}`;
  }
}

function OnboardingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isOffline, checkConnectivity } = useOffline();

  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [navigatingHome, setNavigatingHome] = useState(false);
  const [apiError, setApiError] = useState<ApiErrorState | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [romiId, setRomiId] = useState<string>("");
  const [phase, setPhase] = useState<number>(1);
  const [onboardingStatus, setOnboardingStatus] = useState<
    "in_progress" | "blocked_underage" | "complete"
  >("in_progress");
  const [updatedAt, setUpdatedAt] = useState<string | undefined>(undefined);

  // Persisted draft fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [authProvider, setAuthProvider] = useState<AuthProvider | undefined>(
    undefined,
  );
  const [authLinked, setAuthLinked] = useState(false);
  const [phone, setPhone] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [addressArea, setAddressArea] = useState("");
  const [addressCity, setAddressCity] = useState("Pune");
  const [addressState, setAddressState] = useState("Maharashtra");
  const [addressPin, setAddressPin] = useState("");
  const [dob, setDob] = useState("");
  const [designationType, setDesignationType] =
    useState<DesignationType>("Employee");
  const [designationDetail, setDesignationDetail] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [consentGiven, setConsentGiven] = useState(false);
  const [includeTrustedContact, setIncludeTrustedContact] = useState(false);
  const [trustedName, setTrustedName] = useState("");
  const [trustedPhone, setTrustedPhone] = useState("");
  const [trustedRelationship, setTrustedRelationship] = useState("");

  // Strictly in-memory PAN (never written to IndexedDB, localStorage, or checkpoints)
  const [pan, setPan] = useState("");
  const [panMaskedResult, setPanMaskedResult] = useState<string | undefined>(
    undefined,
  );
  const [verifiedTravellerBadge, setVerifiedTravellerBadge] = useState(false);

  const initInFlightRef = useRef(false);

  // Track mobile soft keyboard height via visualViewport
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) {
      return;
    }

    const vv = window.visualViewport;
    const updateOffset = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardOffset(offset);
    };

    updateOffset();
    vv.addEventListener("resize", updateOffset);
    vv.addEventListener("scroll", updateOffset);

    return () => {
      vv.removeEventListener("resize", updateOffset);
      vv.removeEventListener("scroll", updateOffset);
    };
  }, []);

  const hydrateFromInitAndDraft = useCallback(
    async (user: User) => {
      if (initInFlightRef.current) {
        return;
      }
      initInFlightRef.current = true;
      setApiError(null);
      setInitializing(true);

      try {
        const idToken = await user.getIdToken();
        const idempotencyKey = getOrCreateInitIdempotencyKey(user.uid);

        const res = await fetch("/api/onboarding/init", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "X-Idempotency-Key": idempotencyKey,
          },
          cache: "no-store",
        });

        const body = (await res.json()) as
          | InitApiResponse
          | { error?: ApiErrorState };

        if (!res.ok) {
          const errPayload =
            "error" in body && body.error
              ? body.error
              : {
                  code: "INIT_FAILED",
                  message: "Unable to initialize onboarding session.",
                };
          setApiError(errPayload);
          return;
        }

        const initData = body as InitApiResponse;
        if (initData.onboardingStatus === "complete") {
          await clearOnboardingDraft(user.uid);
          router.replace("/home");
          return;
        }

        const localDraft = await loadOnboardingDraft(user.uid);
        const guestDraft = await loadOnboardingDraft("romi_guest_session");
        const effectiveDraft = localDraft ?? guestDraft;

        if (guestDraft) {
          const migratedDraft: OnboardingDraft = {
            ...guestDraft,
            ...(localDraft ?? {}),
            uid: user.uid,
            romiId: initData.romiId || guestDraft.romiId,
            fullName: localDraft?.fullName || guestDraft.fullName,
            email: localDraft?.email || user.email || guestDraft.email,
            updatedAt: new Date().toISOString(),
          };
          await saveOnboardingDraft(migratedDraft);
          await clearOnboardingDraft("romi_guest_session");

          // Auto-checkpoint migrated guest fields to the backend
          try {
            const token = await user.getIdToken();
            const checkpointPayload: Record<string, unknown> = {
              currentPhase: migratedDraft.currentPhase || 2,
            };
            if (migratedDraft.fullName) checkpointPayload.fullName = migratedDraft.fullName;
            if (migratedDraft.email) checkpointPayload.email = migratedDraft.email;
            if (migratedDraft.phone) checkpointPayload.phone = migratedDraft.phone;
            if (migratedDraft.dob) checkpointPayload.dob = migratedDraft.dob;
            if (migratedDraft.permanentAddress?.line1) {
              checkpointPayload.permanentAddress = migratedDraft.permanentAddress;
            }
            if (migratedDraft.workplace) checkpointPayload.workplace = migratedDraft.workplace;

            await fetch("/api/onboarding/checkpoint", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(checkpointPayload),
            });
          } catch (cpErr) {
            logError("Onboarding:MigrateGuestCheckpoint", cpErr);
          }
        }

        const resume = initData.resumeData;

        setRomiId(initData.romiId);
        setOnboardingStatus(initData.onboardingStatus);
        setUpdatedAt(initData.updatedAt);

        const mergedFullName =
          resume?.fullName || effectiveDraft?.fullName || "";
        const mergedEmail =
          resume?.email || user.email || effectiveDraft?.email || "";
        const hasLinkedProvider = user.providerData.some(
          (p) => p.providerId === "password" || p.providerId === "google.com",
        );
        const detectedProvider: AuthProvider | undefined =
          resume?.authProvider ??
          effectiveDraft?.authProvider ??
          (user.providerData.some((p) => p.providerId === "google.com")
            ? "google"
            : user.providerData.some((p) => p.providerId === "password")
              ? "email"
              : undefined);

        setFullName(mergedFullName);
        setEmail(mergedEmail);
        setAuthProvider(detectedProvider);
        setAuthLinked(Boolean(hasLinkedProvider || effectiveDraft?.authLinked));
        setPhone(resume?.phone || effectiveDraft?.phone || "");
        setAddressLine1(
          resume?.permanentAddress?.line1 ||
            effectiveDraft?.permanentAddress?.line1 ||
            "",
        );
        setAddressArea(
          resume?.permanentAddress?.area ||
            effectiveDraft?.permanentAddress?.area ||
            "",
        );
        setAddressCity(
          resume?.permanentAddress?.city ||
            effectiveDraft?.permanentAddress?.city ||
            "Pune",
        );
        setAddressState(
          resume?.permanentAddress?.state ||
            effectiveDraft?.permanentAddress?.state ||
            "Maharashtra",
        );
        setAddressPin(
          resume?.permanentAddress?.pin ||
            effectiveDraft?.permanentAddress?.pin ||
            "",
        );
        setDob(resume?.dob || effectiveDraft?.dob || "");

        const resumedDesignation =
          resume?.designation ?? effectiveDraft?.designation?.type;
        if (
          resumedDesignation &&
          (DESIGNATION_OPTIONS as readonly string[]).includes(
            resumedDesignation,
          )
        ) {
          setDesignationType(resumedDesignation as DesignationType);
        }
        setDesignationDetail(
          resume?.designationDetail ?? localDraft?.designation?.detail ?? "",
        );
        setWorkplace(resume?.workplace ?? localDraft?.workplace ?? "");
        setConsentGiven(
          Boolean(resume?.consentGiven ?? localDraft?.consentGiven),
        );

        const resumedContact =
          resume?.trustedContact ?? localDraft?.trustedContact;
        if (resumedContact) {
          setIncludeTrustedContact(true);
          setTrustedName(resumedContact.name);
          setTrustedPhone(resumedContact.phone);
          setTrustedRelationship(resumedContact.relationship);
        }

        const requestedPhaseParam = Number(searchParams.get("phase"));
        const basePhase =
          localDraft && localDraft.currentPhase > initData.currentPhase
            ? localDraft.currentPhase
            : initData.currentPhase;
        const resolvedPhase =
          Number.isInteger(requestedPhaseParam) &&
          requestedPhaseParam >= 1 &&
          requestedPhaseParam <= 10
            ? requestedPhaseParam
            : basePhase;

        setPhase(
          initData.onboardingStatus === "blocked_underage"
            ? 5
            : Math.min(Math.max(resolvedPhase, 1), 10),
        );
      } catch (err) {
        logError("Onboarding:Init", err);
        setApiError({
          code: "INIT_NETWORK_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Failed to initialize onboarding. Please retry.",
        });
      } finally {
        setInitializing(false);
        initInFlightRef.current = false;
      }
    },
    [router, searchParams],
  );

  useEffect(() => {
    const auth = getFirebaseAuth();

    void getRedirectResult(auth).catch((err) => {
      logError("Onboarding:RedirectResult", err);
      setApiError({
        code: "REDIRECT_AUTH_ERROR",
        message: "Could not complete redirect sign-in. Please try again.",
      });
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        try {
          await signInAnonymously(auth);
        } catch (err: unknown) {
          const fbErr = err as { code?: string; message?: string };
          // If anonymous authentication is disabled on the Firebase project, allow the user
          // to continue smoothly to Phase 2 where they link/create Email or Google auth.
          if (
            fbErr?.code === "auth/admin-restricted-operation" ||
            fbErr?.code === "auth/operation-not-allowed"
          ) {
            console.info(
              "[Romi:Auth] Anonymous auth restricted; continuing with local onboarding session.",
            );
            const guestDraft = await loadOnboardingDraft("romi_guest_session");
            if (guestDraft) {
              if (guestDraft.fullName) setFullName(guestDraft.fullName);
              if (guestDraft.email) setEmail(guestDraft.email);
              if (guestDraft.phone) setPhone(guestDraft.phone);
              if (guestDraft.dob) setDob(guestDraft.dob);
              if (guestDraft.currentPhase && guestDraft.currentPhase > 1) {
                setPhase(guestDraft.currentPhase);
              }
            }
          } else {
            console.warn(
              "[Romi:Auth] Anonymous session check deferred:",
              fbErr?.message || err,
            );
          }
          setInitializing(false);
        }
        return;
      }

      setFirebaseUser(user);
      await hydrateFromInitAndDraft(user);
    });

    return () => unsubscribe();
  }, [hydrateFromInitAndDraft]);

  const ageCompliance = useMemo(() => {
    if (!dob || !dobSchema.safeParse(dob).success) {
      return null;
    }
    return classifyAgeCompliance(dob);
  }, [dob]);

  const persistLocalDraft = useCallback(
    async (nextPhase: number, status = onboardingStatus) => {
      const uid = firebaseUser?.uid ?? "romi_guest_session";
      const draft: OnboardingDraft = {
        uid,
        romiId,
        currentPhase: nextPhase,
        onboardingStatus: status,
        updatedAt,
        fullName,
        email,
        authProvider,
        authLinked,
        phone,
        permanentAddress: {
          line1: addressLine1,
          area: addressArea,
          city: addressCity,
          state: addressState,
          pin: addressPin,
        },
        dob,
        designation: {
          type: designationType,
          ...(designationDetail.trim()
            ? { detail: designationDetail.trim() }
            : {}),
        },
        ...(workplace.trim() ? { workplace: workplace.trim() } : {}),
        ...(includeTrustedContact && trustedName.trim()
          ? {
              trustedContact: {
                name: trustedName.trim(),
                phone: trustedPhone.trim(),
                relationship: trustedRelationship.trim(),
              },
            }
          : {}),
        consentGiven,
      };
      await saveOnboardingDraft(draft);
    },
    [
      addressArea,
      addressCity,
      addressLine1,
      addressPin,
      addressState,
      authLinked,
      authProvider,
      consentGiven,
      designationDetail,
      designationType,
      dob,
      email,
      firebaseUser,
      fullName,
      includeTrustedContact,
      onboardingStatus,
      phone,
      romiId,
      trustedName,
      trustedPhone,
      trustedRelationship,
      updatedAt,
      workplace,
    ],
  );

  const sendCheckpoint = useCallback(
    async (payload: Record<string, unknown>, nextPhase: number) => {
      await persistLocalDraft(nextPhase);

      if (isOffline || !firebaseUser) {
        return true;
      }

      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await fetch("/api/onboarding/checkpoint", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            ...payload,
            currentPhase: nextPhase,
            ...(updatedAt ? { expectedUpdatedAt: updatedAt } : {}),
          }),
          cache: "no-store",
        });

        const body = (await res.json()) as {
          updatedAt?: string;
          error?: ApiErrorState;
        };

        if (!res.ok) {
          setApiError(
            body.error ?? {
              code: "CHECKPOINT_FAILED",
              message: "Could not save progress to server.",
            },
          );
          return false;
        }

        if (body.updatedAt) {
          setUpdatedAt(body.updatedAt);
        }
        return true;
      } catch (err) {
        logError("Onboarding:Checkpoint", err);
        setApiError({
          code: "CHECKPOINT_NETWORK_ERROR",
          message:
            "Network error while saving progress. Your draft is saved locally.",
        });
        return false;
      }
    },
    [firebaseUser, isOffline, persistLocalDraft, updatedAt],
  );

  const handleCompleteOnboarding = useCallback(async () => {
    if (!firebaseUser) return;
    if (isOffline) {
      setFieldError("Connect to internet to verify & finish onboarding.");
      return;
    }

    const parsedTrusted = includeTrustedContact
      ? trustedContactSchema.safeParse({
          name: trustedName,
          phone: trustedPhone,
          relationship: trustedRelationship,
        })
      : null;

    if (parsedTrusted && !parsedTrusted.success) {
      setFieldError(
        parsedTrusted.error.issues[0]?.message ??
          "Check your trusted contact details",
      );
      return;
    }

    const payload = {
      fullName,
      email,
      authProvider: authProvider ?? "email",
      phone,
      permanentAddress: {
        line1: addressLine1,
        area: addressArea,
        city: addressCity,
        state: addressState,
        pin: addressPin,
      },
      dob,
      ...(pan.trim() ? { pan: pan.trim().toUpperCase() } : {}),
      designation: {
        type: designationType,
        ...(designationDetail.trim()
          ? { detail: designationDetail.trim() }
          : {}),
      },
      ...(workplace.trim() ? { workplace: workplace.trim() } : {}),
      ...(parsedTrusted?.success
        ? { trustedContact: parsedTrusted.data }
        : {}),
      consentGiven: true as const,
    };

    const validated = completeOnboardingSchema.safeParse(payload);
    if (!validated.success) {
      setFieldError(
        validated.error.issues[0]?.message ??
          "Please review your onboarding details.",
      );
      return;
    }

    setSaving(true);
    setApiError(null);
    setFieldError(null);

    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch("/api/onboarding/complete", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(validated.data),
        cache: "no-store",
      });

      const body = (await res.json()) as {
        romiId?: string;
        verifiedTravellerBadge?: boolean;
        panMasked?: string;
        error?: ApiErrorState;
      };

      if (!res.ok) {
        setApiError(
          body.error ?? {
            code: "COMPLETE_FAILED",
            message: "Unable to complete onboarding. Please retry.",
          },
        );
        return;
      }

      if (body.romiId) setRomiId(body.romiId);
      setVerifiedTravellerBadge(Boolean(body.verifiedTravellerBadge));
      setPanMaskedResult(body.panMasked);
      setOnboardingStatus("complete");
      setPan("");
      await clearOnboardingDraft(firebaseUser.uid);
      setPhase(10);
    } catch (err) {
      logError("Onboarding:Complete", err);
      setApiError({
        code: "COMPLETE_NETWORK_ERROR",
        message: "Network error while completing onboarding. Please retry.",
      });
    } finally {
      setSaving(false);
    }
  }, [
    addressArea,
    addressCity,
    addressLine1,
    addressPin,
    addressState,
    authProvider,
    designationDetail,
    designationType,
    dob,
    email,
    firebaseUser,
    fullName,
    includeTrustedContact,
    isOffline,
    pan,
    phone,
    trustedName,
    trustedPhone,
    trustedRelationship,
    workplace,
  ]);

  const handleNext = useCallback(async () => {
    setFieldError(null);
    setApiError(null);

    if (phase === 1) {
      const parsed = fullNameSchema.safeParse(fullName);
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ?? "Enter your full name",
        );
        return;
      }
      setSaving(true);
      const ok = await sendCheckpoint({ fullName: parsed.data }, 2);
      setSaving(false);
      if (ok) setPhase(2);
      return;
    }

    if (phase === 2) {
      if (!authLinked || !authProvider) {
        setFieldError(
          "Link your Email & Password or Google account before continuing.",
        );
        return;
      }
      setSaving(true);
      const ok = await sendCheckpoint({ email, authProvider }, 3);
      setSaving(false);
      if (ok) setPhase(3);
      return;
    }

    if (phase === 3) {
      const parsed = indianMobileSchema.safeParse(phone);
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ??
            "Enter a valid 10-digit Indian mobile number",
        );
        return;
      }
      setPhone(parsed.data);
      setSaving(true);
      const ok = await sendCheckpoint({ phone: parsed.data }, 4);
      setSaving(false);
      if (ok) setPhase(4);
      return;
    }

    if (phase === 4) {
      const parsed = permanentAddressSchema.safeParse({
        line1: addressLine1,
        area: addressArea,
        city: addressCity,
        state: addressState,
        pin: addressPin,
      });
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ?? "Enter your permanent address",
        );
        return;
      }
      setSaving(true);
      const ok = await sendCheckpoint({ permanentAddress: parsed.data }, 5);
      setSaving(false);
      if (ok) setPhase(5);
      return;
    }

    if (phase === 5) {
      const parsed = dobSchema.safeParse(dob);
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ?? "Enter a valid date of birth",
        );
        return;
      }
      const compliance = classifyAgeCompliance(parsed.data);
      if (compliance === "blocked_underage") {
        setOnboardingStatus("blocked_underage");
        setSaving(true);
        await sendCheckpoint(
          { dob: parsed.data, onboardingStatus: "blocked_underage" },
          5,
        );
        setSaving(false);
        setFieldError(
          "Romi requires travellers to be at least 13 years old under DPDP safety policy.",
        );
        return;
      }
      setOnboardingStatus("in_progress");
      setSaving(true);
      const ok = await sendCheckpoint(
        { dob: parsed.data, onboardingStatus: "in_progress" },
        6,
      );
      setSaving(false);
      if (ok) setPhase(6);
      return;
    }

    if (phase === 6) {
      if (pan.trim()) {
        const parsed = panSchema.safeParse(pan);
        if (!parsed.success) {
          setFieldError(
            parsed.error.issues[0]?.message ??
              "PAN must match format ABCDE1234F",
          );
          return;
        }
        setPan(parsed.data ?? "");
      }
      // PAN is never sent to checkpoint or IndexedDB
      setSaving(true);
      const ok = await sendCheckpoint({}, 7);
      setSaving(false);
      if (ok) setPhase(7);
      return;
    }

    if (phase === 7) {
      const parsed = designationSchema.safeParse({
        type: designationType,
        ...(designationDetail.trim()
          ? { detail: designationDetail.trim() }
          : {}),
      });
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ?? "Select your commute profile",
        );
        return;
      }
      setSaving(true);
      const ok = await sendCheckpoint({ designation: parsed.data }, 8);
      setSaving(false);
      if (ok) setPhase(8);
      return;
    }

    if (phase === 8) {
      const parsed = workplaceSchema.safeParse(
        workplace.trim() ? workplace.trim() : undefined,
      );
      if (!parsed.success) {
        setFieldError(
          parsed.error.issues[0]?.message ?? "Invalid workplace entry",
        );
        return;
      }
      setSaving(true);
      const ok = await sendCheckpoint(
        parsed.data ? { workplace: parsed.data } : {},
        9,
      );
      setSaving(false);
      if (ok) setPhase(9);
      return;
    }

    if (phase === 9) {
      if (!consentGiven) {
        setFieldError("Please accept the DPDP 2023 consent notice to finish.");
        return;
      }
      await handleCompleteOnboarding();
    }
  }, [
    addressArea,
    addressCity,
    addressLine1,
    addressPin,
    addressState,
    authLinked,
    authProvider,
    consentGiven,
    designationDetail,
    designationType,
    dob,
    email,
    fullName,
    handleCompleteOnboarding,
    pan,
    phase,
    phone,
    sendCheckpoint,
    workplace,
  ]);

  const handleBack = () => {
    setFieldError(null);
    setApiError(null);
    if (phase > 1 && phase < 10) {
      setPhase(phase - 1);
    }
  };

  const handleStageKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "TEXTAREA" || target.tagName === "BUTTON")
    ) {
      return;
    }
    if (phase < 10 && onboardingStatus !== "blocked_underage" && !saving) {
      e.preventDefault();
      void handleNext();
    }
  };

  if (initializing) {
    return <OnboardingSkeleton />;
  }

  const firstNamePreview = extractFirstName(fullName);

  return (
    <main className="min-h-dvh-safe mx-auto flex w-full max-w-lg flex-col justify-between px-4 pt-5">
      <div className="space-y-4 pb-28">
        <ProgressRail
          currentPhase={phase}
          phaseTitle={PHASE_TITLES[phase] ?? "Onboarding"}
          romiId={romiId || undefined}
        />

        <OfflineBanner
          isOffline={isOffline}
          message="You are offline. Account linking and final completion require internet, while your text progress stays saved locally."
          onRetry={checkConnectivity}
        />

        {apiError && (
          <ErrorBanner
            code={apiError.code}
            message={apiError.message}
            requestId={apiError.requestId}
            onRetry={() => {
              if (firebaseUser && !romiId) {
                void hydrateFromInitAndDraft(firebaseUser);
              } else {
                setApiError(null);
              }
            }}
          />
        )}

        <div onKeyDown={handleStageKeyDown}>
          {phase === 1 && (
            <PhaseStage
              phase={1}
              title="What should we call you?"
              subtitle="Personalize your Pune Metro & Saathi voice companion."
            >
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Full Name
                </span>
                <div className="relative">
                  <UserIcon
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Kulkarni"
                    className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] pl-10 pr-3.5 text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </div>
              </label>

              {firstNamePreview && (
                <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                  Namaskar,{" "}
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {firstNamePreview}
                  </span>
                  ! Let&apos;s set up your Pune pass.
                </p>
              )}
            </PhaseStage>
          )}

          {phase === 2 && (
            <PhaseStage
              phase={2}
              title="Secure your Romi pass"
              subtitle="Link an email or Google account so your trips and safety contacts stay backed up."
            >
              <AuthUpgradeCard
                email={email}
                authProvider={authProvider}
                authLinked={authLinked}
                isOffline={isOffline}
                onEmailChange={setEmail}
                onLinked={({ email: linkedEmail, authProvider: provider }) => {
                  setEmail(linkedEmail);
                  setAuthProvider(provider);
                  setAuthLinked(true);
                  setFieldError(null);
                }}
                onExistingAccountResumed={async (existingUser) => {
                  setFirebaseUser(existingUser);
                  await hydrateFromInitAndDraft(existingUser);
                }}
              />
            </PhaseStage>
          )}

          {phase === 3 && (
            <PhaseStage
              phase={3}
              title="Your mobile number"
              subtitle="Used for SOS alerts and emergency coordination in Pune."
            >
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Indian Mobile (+91)
                </span>
                <div className="relative flex items-center">
                  <span className="inline-flex min-h-[46px] items-center gap-1.5 rounded-l-[var(--radius-control)] border border-r-0 border-[var(--glass-border)] bg-[var(--glass-elevated)] px-3 text-[14px] font-semibold text-[var(--ink-primary)] tabular-nums">
                    <Phone className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={1.75} />
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={phone.replace(/^\+91/, "")}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9822012345"
                    className="min-h-[46px] w-full rounded-r-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] tabular-nums placeholder:text-[var(--ink-muted)]/70 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </div>
              </label>
            </PhaseStage>
          )}

          {phase === 4 && (
            <PhaseStage
              phase={4}
              title="Permanent address"
              subtitle="Helps Saathi tailor Pune & PCMC commute routes around your home."
            >
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    Address Line 1
                  </span>
                  <div className="relative">
                    <MapPin
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={addressLine1}
                      onChange={(e) => setAddressLine1(e.target.value)}
                      placeholder="Flat 402, Sahyadri Residency"
                      className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] pl-10 pr-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    Area / Locality
                  </span>
                  <input
                    type="text"
                    value={addressArea}
                    onChange={(e) => setAddressArea(e.target.value)}
                    placeholder="Kothrud"
                    className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      City
                    </span>
                    <input
                      type="text"
                      value={addressCity}
                      onChange={(e) => setAddressCity(e.target.value)}
                      className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      PIN Code
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={addressPin}
                      onChange={(e) => setAddressPin(e.target.value)}
                      placeholder="411038"
                      className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] tabular-nums focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    State
                  </span>
                  <input
                    type="text"
                    value={addressState}
                    onChange={(e) => setAddressState(e.target.value)}
                    className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </label>
              </div>
            </PhaseStage>
          )}

          {phase === 5 && (
            <PhaseStage
              phase={5}
              title="Date of birth"
              subtitle="Required for DPDP 2023 age compliance and minor safety."
            >
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Date of Birth
                </span>
                <div className="relative">
                  <Calendar
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => {
                      setDob(e.target.value);
                      if (onboardingStatus === "blocked_underage") {
                        setOnboardingStatus("in_progress");
                      }
                    }}
                    className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] pl-10 pr-3.5 text-[15px] text-[var(--ink-primary)] tabular-nums focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </div>
              </label>

              {ageCompliance === "blocked_underage" && (
                <GlassSurface
                  variant="control"
                  className="border-[var(--danger)]/45 p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert
                      className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]"
                      strokeWidth={1.75}
                    />
                    <p className="text-[13px] leading-[1.45] text-[var(--ink-primary)]">
                      Under DPDP 2023 safety rules, travellers must be at least
                      13 years old to use Romi.
                    </p>
                  </div>
                </GlassSurface>
              )}

              {ageCompliance === "minor_13_17" && (
                <GlassSurface
                  variant="control"
                  className="border-neutral-400 dark:border-neutral-600 p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck
                      className="mt-0.5 h-5 w-5 shrink-0 text-neutral-900 dark:text-neutral-100"
                      strokeWidth={1.75}
                    />
                    <p className="text-[13px] leading-[1.45] text-[var(--ink-primary)]">
                      Minor safety notice: we strongly recommend adding a parent
                      or guardian as your Trusted Contact in Step 9.
                    </p>
                  </div>
                </GlassSurface>
              )}
            </PhaseStage>
          )}

          {phase === 6 && (
            <PhaseStage
              phase={6}
              title="PAN verification (optional)"
              subtitle="Earn a Verified Traveller badge. Your PAN is held in memory only and encrypted server-side with AES-256-GCM."
            >
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  PAN Number
                </span>
                <input
                  type="text"
                  maxLength={10}
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] uppercase tracking-wider text-[var(--ink-primary)] tabular-nums placeholder:text-[var(--ink-muted)]/70 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                />
              </label>

              <p className="text-[12px] leading-[1.45] text-[var(--ink-muted)]">
                DPDP Disclosure: PAN is optional, never stored in browser
                storage, and encrypted immediately upon final submission.
              </p>

              <GlassButton
                variant="ghost"
                size="md"
                onClick={() => {
                  setPan("");
                  setFieldError(null);
                  setPhase(7);
                }}
              >
                Skip for now
              </GlassButton>
            </PhaseStage>
          )}

          {phase === 7 && (
            <PhaseStage
              phase={7}
              title="How do you commute?"
              subtitle="Choose the profile that best describes your daily travel."
            >
              <div className="flex flex-wrap gap-2">
                {DESIGNATION_OPTIONS.map((option) => {
                  const selected = designationType === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setDesignationType(option)}
                      className={`min-h-[44px] rounded-[var(--radius-pill)] px-4 py-2 text-[14px] font-semibold transition-colors ${
                        selected
                          ? "bg-black text-white dark:bg-white dark:text-black"
                          : "liquid-glass text-[var(--ink-primary)]"
                      }`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>

              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Role or Detail (optional)
                </span>
                <input
                  type="text"
                  value={designationDetail}
                  onChange={(e) => setDesignationDetail(e.target.value)}
                  placeholder="Software Engineer / B.Tech Student"
                  className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                />
              </label>
            </PhaseStage>
          )}

          {phase === 8 && (
            <PhaseStage
              phase={8}
              title="Workplace or campus (optional)"
              subtitle="Helps Saathi suggest your fastest Pune Metro interchange."
            >
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Organization / Institution
                </span>
                <input
                  type="text"
                  value={workplace}
                  onChange={(e) => setWorkplace(e.target.value)}
                  placeholder="Hinjawadi Phase 2 / COEP Tech"
                  className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 text-[15px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                />
              </label>

              <GlassButton
                variant="ghost"
                size="md"
                onClick={() => {
                  setWorkplace("");
                  setFieldError(null);
                  setPhase(9);
                }}
              >
                Skip for now
              </GlassButton>
            </PhaseStage>
          )}

          {phase === 9 && (
            <PhaseStage
              phase={9}
              title="DPDP consent & trusted contact"
              subtitle="Review your data rights and optionally add an SOS contact."
            >
              <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-3.5">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-black dark:accent-white"
                />
                <span className="text-[13px] leading-[1.45] text-[var(--ink-primary)]">
                  I consent under India&apos;s DPDP Act 2023 to Romi processing
                  my transit profile and safety preferences. I can export or
                  delete my data anytime in Safety &amp; Privacy.
                </span>
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={includeTrustedContact}
                  onChange={(e) => setIncludeTrustedContact(e.target.checked)}
                  className="h-4 w-4 accent-black dark:accent-white"
                />
                <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  Add a Trusted Contact for SOS live location sharing
                </span>
              </label>

              {includeTrustedContact && (
                <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-3.5">
                  <input
                    type="text"
                    value={trustedName}
                    onChange={(e) => setTrustedName(e.target.value)}
                    placeholder="Contact name (e.g. Meera Kulkarni)"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-elevated)] px-3 text-[14px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={trustedPhone}
                    onChange={(e) => setTrustedPhone(e.target.value)}
                    placeholder="+91 9822098765"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-elevated)] px-3 text-[14px] text-[var(--ink-primary)] tabular-nums focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={trustedRelationship}
                    onChange={(e) => setTrustedRelationship(e.target.value)}
                    placeholder="Relationship (e.g. Mother, Friend)"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-elevated)] px-3 text-[14px] text-[var(--ink-primary)] focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none"
                  />
                </div>
              )}

              {isOffline && (
                <p className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Connect to internet to verify &amp; finish onboarding.
                </p>
              )}
            </PhaseStage>
          )}

          {phase === 10 && (
            <PhaseStage
              phase={10}
              title={`Welcome to Romi, ${firstNamePreview || "Traveller"}!`}
              subtitle="Your Pune Passenger Pass is active."
            >
              <RomiPassCard
                romiId={romiId}
                fullName={fullName}
                designation={designationType}
                city={addressCity}
                verifiedTravellerBadge={verifiedTravellerBadge}
                panMasked={panMaskedResult}
                navigating={navigatingHome}
                onMeetSaathi={() => {
                  setNavigatingHome(true);
                  router.push("/home");
                }}
              />
            </PhaseStage>
          )}

          {fieldError && (
            <p
              role="alert"
              className="mt-3 rounded-[var(--radius-control)] bg-[var(--danger)]/12 px-3.5 py-2.5 text-[13px] font-semibold text-[#991B1B] dark:text-[#FECACA]"
            >
              {fieldError}
            </p>
          )}
        </div>
      </div>

      {phase < 10 && (
        <footer
          style={{
            paddingBottom: `calc(env(safe-area-inset-bottom, 0px) + ${12 + keyboardOffset}px)`,
          }}
          className="sticky bottom-0 z-20 -mx-4 border-t border-[var(--glass-border)] bg-[var(--glass-elevated)] px-4 pt-3 backdrop-blur-xl"
        >
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <GlassButton
              variant="ghost"
              size="lg"
              disabled={phase === 1 || saving}
              onClick={handleBack}
              leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} />}
            >
              Back
            </GlassButton>

            <GlassButton
              variant="primary"
              size="lg"
              loading={saving}
              disabled={
                onboardingStatus === "blocked_underage" ||
                (phase === 9 && isOffline)
              }
              onClick={() => void handleNext()}
              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.75} />}
              className="flex-1"
            >
              {phase === 9 ? "Finish & Create Pass" : "Next"}
            </GlassButton>
          </div>
        </footer>
      )}
    </main>
  );
}

export default function StartPage() {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <OnboardingFlow />
    </Suspense>
  );
}
