"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { ArrowRight, Compass, ShieldCheck, TrainFront } from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSkeleton,
  GlassSurface,
  OfflineBanner,
} from "@/components/glass";
import { getFirebaseAuth } from "@/lib/firebase/client";

type BootStatus = "checking" | "ready" | "redirecting" | "error";

interface BootError {
  code: string;
  message: string;
}

function BootEntryContent() {
  const router = useRouter();
  const [status, setStatus] = useState<BootStatus>("checking");
  const [bootError, setBootError] = useState<BootError | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retryBoot = useCallback(() => {
    setBootError(null);
    setStatus("checking");
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    const attachAuthListener = () => {
      if (!active) return;
      try {
        const auth = getFirebaseAuth();
        unsubscribe = onAuthStateChanged(
          auth,
          (user) => {
            if (!active) return;

            if (user && !user.isAnonymous) {
              setStatus("redirecting");
              router.replace("/home");
              return;
            }

            setStatus("ready");
          },
          (error) => {
            if (!active) return;
            console.error(
              "[Romi:Boot]",
              JSON.stringify({
                code: "AUTH_STATE_ERROR",
                message: error.message,
              }),
            );
            setBootError({
              code: "AUTH_STATE_ERROR",
              message:
                "Could not verify your session state. You can retry or continue to onboarding.",
            });
            setStatus("error");
          },
        );
      } catch (err) {
        if (!active) return;
        const message =
          err instanceof Error
            ? err.message
            : "Firebase client initialization failed.";
        console.error(
          "[Romi:Boot]",
          JSON.stringify({ code: "AUTH_INIT_FAILED", message }),
        );
        setBootError({
          code: "AUTH_INIT_FAILED",
          message,
        });
        setStatus("error");
      }
    };

    void Promise.resolve().then(attachAuthListener);

    return () => {
      active = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [router, attempt]);

  return (
    <div className="w-full max-w-md space-y-4 animate-romi-fade-up">
      <OfflineBanner />

      <GlassSurface variant="elevated" className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--saffron)] text-[#11101C]"
            >
              <TrainFront className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div>
              <span className="block text-[18px] font-extrabold tracking-[-0.02em] text-[var(--ink-primary)]">
                Romi
              </span>
              <span className="block text-[12px] font-medium text-[var(--ink-muted)]">
                Pune + PCMC Companion
              </span>
            </div>
          </div>

          <div
            aria-label="Pune Metro Lines"
            className="flex items-center gap-1.5"
          >
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--metro-purple)]/15 px-2.5 py-1 text-[11px] font-semibold text-[#5B1896] dark:text-[#E9D5FF]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--metro-purple)]"
              />
              Purple
            </span>
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--metro-aqua)]/15 px-2.5 py-1 text-[11px] font-semibold text-[#0E647A] dark:text-[#BAE6FD]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--metro-aqua)]"
              />
              Aqua
            </span>
          </div>
        </div>

        <h1 className="mt-6 text-[28px] font-extrabold leading-[1.15] tracking-[-0.025em] text-[var(--ink-primary)]">
          Every station is a doorway to Pune.
        </h1>

        <p className="mt-3 text-[15px] leading-[1.5] text-[var(--ink-muted)]">
          Navigate Pune Metro, suburban rail, and PMPML hubs with live walking
          reach, station safety scores, and Saathi voice guidance.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--glass-border)] pt-5">
          <div className="flex items-start gap-2.5">
            <Compass
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--saffron)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                Station-first map
              </p>
              <p className="text-[12px] leading-[1.4] text-[var(--ink-muted)] tabular-nums">
                5, 10 &amp; 15 min walks
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                Safety ready
              </p>
              <p className="text-[12px] leading-[1.4] text-[var(--ink-muted)] tabular-nums">
                112 &amp; live SOS link
              </p>
            </div>
          </div>
        </div>

        {status === "checking" || status === "redirecting" ? (
          <div className="mt-6 space-y-3" aria-live="polite">
            <GlassSkeleton
              variant="banner"
              label={
                status === "redirecting"
                  ? "Opening your Pune home view"
                  : "Checking your Romi session"
              }
            />
            <p className="text-center text-[12px] font-medium text-[var(--ink-muted)]">
              {status === "redirecting"
                ? "Signed in — opening Home..."
                : "Checking session state..."}
            </p>
          </div>
        ) : null}

        {status === "error" && bootError ? (
          <div className="mt-6">
            <ErrorBanner
              code={bootError.code}
              title="Session check unavailable"
              message={bootError.message}
              onRetry={retryBoot}
            />
          </div>
        ) : null}

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/start"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--saffron)] px-5 py-3 text-[15px] font-semibold text-[#11101C] shadow-[0_8px_22px_-6px_rgba(255,122,0,0.48)] transition-[transform,filter] duration-[140ms] ease-[var(--ease-decel)] hover:brightness-105 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saffron)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
          >
            <span>Get started in Pune</span>
            <ArrowRight
              className="h-4 w-4"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Link>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/home"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] liquid-glass px-4 py-2.5 text-[14px] font-medium text-[var(--ink-primary)] transition-[transform,background-color] duration-[140ms] ease-[var(--ease-decel)] hover:bg-[var(--glass-elevated)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saffron)]"
            >
              Home
            </Link>
            <GlassButton
              variant="ghost"
              size="md"
              onClick={() => router.push("/explore")}
              className="text-[14px]"
            >
              Explore map
            </GlassButton>
          </div>
        </div>
      </GlassSurface>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="relative flex min-h-dvh-safe flex-col items-center justify-center overflow-hidden px-4 py-8 pt-safe pb-safe-dock">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[var(--saffron)]/14 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-0 h-64 w-64 rounded-full bg-[var(--metro-aqua)]/12 blur-3xl"
      />

      <Suspense
        fallback={
          <div className="w-full max-w-md">
            <GlassSkeleton
              variant="card"
              lines={4}
              label="Loading Romi Pune entry"
            />
          </div>
        }
      >
        <BootEntryContent />
      </Suspense>
    </main>
  );
}
