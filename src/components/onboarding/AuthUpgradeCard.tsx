"use client";

import { useState } from "react";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  linkWithRedirect,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  type AuthCredential,
  type User,
} from "firebase/auth";
import { CheckCircle2, Lock, Mail, ShieldAlert } from "lucide-react";
import { ErrorBanner, GlassButton, GlassSurface } from "@/components/glass";
import { logError } from "@/lib/errors";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { emailSchema, type AuthProvider } from "@/lib/validators/onboarding";

export interface AuthUpgradeCardProps {
  email: string;
  authProvider?: AuthProvider;
  authLinked?: boolean;
  isOffline: boolean;
  onEmailChange: (email: string) => void;
  onLinked: (payload: { email: string; authProvider: AuthProvider }) => void;
  onExistingAccountResumed: (user: User) => Promise<void> | void;
}

interface PendingRecovery {
  email: string;
  provider: AuthProvider;
  password?: string;
  credential?: AuthCredential;
  anonymousUser: User;
}

function isIosStandalonePwa(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return isIos && isStandalone;
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "AUTH_LINK_FAILED";
}

function getFirebaseErrorMessage(err: unknown): string {
  const code = getFirebaseErrorCode(err);
  switch (code) {
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect password for this existing account.";
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing.";
    case "auth/network-request-failed":
      return "Network error while verifying account. Check your connection.";
    default:
      return err instanceof Error
        ? err.message
        : "Unable to link your account right now.";
  }
}

export function AuthUpgradeCard({
  email,
  authProvider,
  authLinked = false,
  isOffline,
  onEmailChange,
  onLinked,
  onExistingAccountResumed,
}: AuthUpgradeCardProps) {
  const [password, setPassword] = useState("");
  const [linkingMode, setLinkingMode] = useState<AuthProvider | null>(null);
  const [errorState, setErrorState] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [recovery, setRecovery] = useState<PendingRecovery | null>(null);
  const [resuming, setResuming] = useState(false);

  const handleEmailLink = async () => {
    setErrorState(null);

    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setErrorState({
        code: "INVALID_EMAIL",
        message:
          parsedEmail.error.issues[0]?.message ?? "Enter a valid email address",
      });
      return;
    }

    if (password.length < 6) {
      setErrorState({
        code: "WEAK_PASSWORD",
        message: "Create a password of at least 6 characters.",
      });
      return;
    }

    const auth = getFirebaseAuth();
    const currentUser = auth.currentUser;
    const normalizedEmail = parsedEmail.data;

    setLinkingMode("email");
    try {
      if (currentUser) {
        const credential = EmailAuthProvider.credential(normalizedEmail, password);
        await linkWithCredential(currentUser, credential);
        onEmailChange(normalizedEmail);
        onLinked({ email: normalizedEmail, authProvider: "email" });
      } else {
        // Direct sign up or sign in when anonymous session is not active
        try {
          const userCred = await createUserWithEmailAndPassword(
            auth,
            normalizedEmail,
            password,
          );
          onEmailChange(normalizedEmail);
          onLinked({ email: normalizedEmail, authProvider: "email" });
          await onExistingAccountResumed(userCred.user);
        } catch (createErr) {
          const createCode = getFirebaseErrorCode(createErr);
          if (
            createCode === "auth/email-already-in-use" ||
            createCode === "auth/credential-already-in-use"
          ) {
            const loginCred = await signInWithEmailAndPassword(
              auth,
              normalizedEmail,
              password,
            );
            onEmailChange(normalizedEmail);
            onLinked({ email: normalizedEmail, authProvider: "email" });
            await onExistingAccountResumed(loginCred.user);
          } else {
            throw createErr;
          }
        }
      }
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      logError("AuthUpgrade:EmailLink", err, { code });

      if (
        code === "auth/credential-already-in-use" ||
        code === "auth/email-already-in-use"
      ) {
        const credential = EmailAuthProvider.credential(normalizedEmail, password);
        setRecovery({
          email: normalizedEmail,
          provider: "email",
          password,
          credential,
          anonymousUser: currentUser!,
        });
      } else {
        setErrorState({
          code,
          message: getFirebaseErrorMessage(err),
        });
      }
    } finally {
      setLinkingMode(null);
    }
  };

  const handleGoogleLink = async () => {
    setErrorState(null);
    const auth = getFirebaseAuth();
    const currentUser = auth.currentUser;

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    setLinkingMode("google");
    try {
      if (!currentUser) {
        const cred = await signInWithPopup(auth, provider);
        const linkedEmail = cred.user.email ?? email;
        if (linkedEmail) {
          onEmailChange(linkedEmail);
        }
        onLinked({
          email: linkedEmail,
          authProvider: "google",
        });
        await onExistingAccountResumed(cred.user);
        return;
      }

      if (isIosStandalonePwa()) {
        await linkWithRedirect(currentUser, provider);
        return;
      }

      const cred = await linkWithPopup(currentUser, provider);
      const linkedEmail = cred.user.email ?? email;
      if (linkedEmail) {
        onEmailChange(linkedEmail);
      }
      onLinked({
        email: linkedEmail,
        authProvider: "google",
      });
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      logError("AuthUpgrade:GoogleLink", err, { code });

      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        try {
          if (currentUser) {
            await linkWithRedirect(currentUser, provider);
          } else {
            await signInWithRedirect(auth, provider);
          }
          return;
        } catch (redirectErr) {
          logError("AuthUpgrade:GoogleRedirect", redirectErr);
          setErrorState({
            code: getFirebaseErrorCode(redirectErr),
            message: getFirebaseErrorMessage(redirectErr),
          });
          return;
        }
      }

      if (code === "auth/credential-already-in-use") {
        const pendingCred = GoogleAuthProvider.credentialFromError(
          err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
        );
        if (currentUser) {
          setRecovery({
            email: email || "your Google account",
            provider: "google",
            credential: pendingCred ?? undefined,
            anonymousUser: currentUser,
          });
        }
        return;
      }

      setErrorState({
        code,
        message: getFirebaseErrorMessage(err),
      });
    } finally {
      setLinkingMode(null);
    }
  };

  const handleConfirmResumeExisting = async () => {
    if (!recovery) return;
    setErrorState(null);
    setResuming(true);

    const auth = getFirebaseAuth();
    try {
      let existingUser: User | null = null;

      if (recovery.provider === "email" && recovery.password) {
        const result = await signInWithEmailAndPassword(
          auth,
          recovery.email,
          recovery.password,
        );
        existingUser = result.user;
      } else if (recovery.credential) {
        const result = await signInWithCredential(auth, recovery.credential);
        existingUser = result.user;
      } else {
        const provider = new GoogleAuthProvider();
        if (isIosStandalonePwa()) {
          await signInWithRedirect(auth, provider);
          return;
        }
        const result = await signInWithPopup(auth, provider);
        existingUser = result.user;
      }

      if (
        recovery.anonymousUser.isAnonymous &&
        existingUser &&
        recovery.anonymousUser.uid !== existingUser.uid
      ) {
        await deleteUser(recovery.anonymousUser).catch((cleanupErr) => {
          logError("AuthUpgrade:AnonymousCleanup", cleanupErr);
        });
      }

      if (existingUser) {
        setRecovery(null);
        await onExistingAccountResumed(existingUser);
      }
    } catch (err) {
      logError("AuthUpgrade:ResumeExisting", err);
      setErrorState({
        code: getFirebaseErrorCode(err),
        message: getFirebaseErrorMessage(err),
      });
    } finally {
      setResuming(false);
    }
  };

  if (authLinked) {
    return (
      <GlassSurface variant="control" className="p-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--ok)]/16 text-[#15803D] dark:text-[#86EFAC]"
          >
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Account secured via{" "}
              {authProvider === "google" ? "Google" : "Email & Password"}
            </p>
            <p className="truncate text-[13px] text-[var(--ink-muted)]">
              {email}
            </p>
          </div>
        </div>
      </GlassSurface>
    );
  }

  return (
    <div className="space-y-4">
      {errorState && (
        <ErrorBanner
          code={errorState.code}
          message={errorState.message}
          title="Account linking failed"
        />
      )}

      <div className="space-y-3">
        <label className="block space-y-1.5">
          <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
            Email address
          </span>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="aarav.kulkarni@example.com"
              className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] pl-10 pr-3.5 text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--saffron)] focus:outline-none"
            />
          </div>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
            Create password
          </span>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="min-h-[46px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] pl-10 pr-3.5 text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--saffron)] focus:outline-none"
            />
          </div>
        </label>

        <GlassButton
          variant="primary"
          size="lg"
          disabled={isOffline || linkingMode !== null}
          loading={linkingMode === "email"}
          onClick={handleEmailLink}
          className="w-full"
        >
          Link Email &amp; Continue
        </GlassButton>
      </div>

      <div className="relative flex items-center py-1">
        <div className="h-px flex-1 bg-[var(--ink-primary)]/12" />
        <span className="px-3 text-[12px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
          or
        </span>
        <div className="h-px flex-1 bg-[var(--ink-primary)]/12" />
      </div>

      <GlassButton
        variant="ghost"
        size="lg"
        disabled={isOffline || linkingMode !== null}
        loading={linkingMode === "google"}
        onClick={handleGoogleLink}
        className="w-full"
      >
        Continue with Google
      </GlassButton>

      {isOffline && (
        <p className="text-[12px] font-medium text-[var(--ink-muted)]">
          Connect to the internet to verify and link your account.
        </p>
      )}

      {recovery && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 backdrop-blur-sm sm:items-center"
        >
          <GlassSurface
            variant="sheet"
            className="w-full max-w-md space-y-4 p-5"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--saffron)]/20 text-[#9A3412] dark:text-[#FED7AA]"
              >
                <ShieldAlert className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <div className="space-y-1">
                <h2
                  id="recovery-modal-title"
                  className="text-[18px] font-semibold text-[var(--ink-primary)]"
                >
                  Account already exists
                </h2>
                <p className="text-[14px] leading-[1.45] text-[var(--ink-muted)]">
                  Account exists for{" "}
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {recovery.email}
                  </span>
                  . Sign in to resume your saved profile?
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <GlassButton
                variant="ghost"
                size="md"
                disabled={resuming}
                onClick={() => setRecovery(null)}
              >
                Cancel
              </GlassButton>
              <GlassButton
                variant="primary"
                size="md"
                loading={resuming}
                onClick={handleConfirmResumeExisting}
              >
                Sign in &amp; Resume
              </GlassButton>
            </div>
          </GlassSurface>
        </div>
      )}
    </div>
  );
}
