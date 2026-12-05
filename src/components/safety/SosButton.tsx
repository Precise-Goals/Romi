"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PhoneCall, ShieldAlert, X } from "lucide-react";
import { ErrorBanner } from "@/components/glass";
import { getFirebaseAuth } from "@/lib/firebase/client";

interface ActiveSosResult {
  sosId?: string;
  liveToken?: string;
  liveUrl?: string;
}

export function SosButton({ trustedPhones = [] }: { trustedPhones?: string[] }) {
  const holdTimerRef = useRef<number | null>(null);
  const countdownRef = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [activeSos, setActiveSos] = useState<ActiveSosResult | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (countdownRef.current !== null) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const dispatchSos = useCallback(async () => {
    setSending(true);
    setError(null);
    try {
      const coords = await new Promise<{ lat: number; lng: number }>((resolve) => {
        if (!navigator.geolocation) {
          resolve({ lat: 18.5204, lng: 73.8567 });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => resolve({ lat: 18.5204, lng: 73.8567 }),
          { enableHighAccuracy: true, timeout: 4000 },
        );
      });

      const auth = getFirebaseAuth();
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) {
        throw new Error("Sign in required to persist live SOS token.");
      }

      const res = await fetch("/api/sos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ lat: coords.lat, lng: coords.lng }),
      });

      const data = (await res.json()) as {
        sos?: { id?: string; liveToken?: string };
        liveToken?: string;
        error?: { code: string; message: string };
      };

      if (!res.ok) {
        throw new Error(data.error?.message ?? `SOS HTTP ${res.status}`);
      }

      const liveToken = data.liveToken ?? data.sos?.liveToken;
      setActiveSos({
        sosId: data.sos?.id,
        liveToken,
        liveUrl: liveToken ? `/live/${liveToken}` : undefined,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not send SOS event.";
      console.error("[Romi:SOS]", JSON.stringify({ code: "SOS_ERROR", message }));
      setError({ code: "SOS_ERROR", message });
    } finally {
      setSending(false);
    }
  }, []);

  const beginCountdown = useCallback(() => {
    setHolding(false);
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate([120, 60, 120]);
    }
    setCountdown(5);
    let remaining = 5;
    countdownRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearTimers();
        setCountdown(null);
        void dispatchSos();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }, [clearTimers, dispatchSos]);

  const startHold = () => {
    if (countdown !== null || sending) return;
    setHolding(true);
    holdTimerRef.current = window.setTimeout(beginCountdown, 2000);
  };

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHolding(false);
  };

  const cancelCountdown = () => {
    clearTimers();
    setCountdown(null);
  };

  const smsHref =
    trustedPhones.length > 0 && activeSos?.liveUrl
      ? `sms:${trustedPhones.join(",")}?body=${encodeURIComponent(
          `Romi SOS alert. Track my live location: ${window.location.origin}${activeSos.liveUrl}`,
        )}`
      : null;

  return (
    <div className="space-y-4 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            Emergency SOS
          </h2>
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
            Hold for 2 seconds to initiate 5-second countdown
          </p>
        </div>
        <a
          href="tel:112"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black dark:border-white bg-black dark:bg-white px-4 text-[13px] font-bold text-white dark:text-black shadow-sm transition active:scale-95"
        >
          <PhoneCall className="h-4 w-4" strokeWidth={2} />
          Call 112
        </a>
      </div>

      {countdown !== null ? (
        <div className="flex items-center justify-between rounded-[28px] border-2 border-black dark:border-white bg-neutral-100 dark:bg-neutral-800 p-5">
          <span className="text-[16px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            Sending SOS alert in {countdown}s...
          </span>
          <button
            type="button"
            onClick={cancelCountdown}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-3.5 py-1.5 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 shadow-sm"
          >
            <X className="h-4 w-4" strokeWidth={2} />
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          disabled={sending}
          className={`flex min-h-[80px] w-full items-center justify-center gap-3 rounded-[28px] border-2 border-black dark:border-white text-[16px] font-bold tracking-wide transition-all active:scale-[0.98] ${
            holding
              ? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black"
              : "bg-black text-white dark:bg-white dark:text-black shadow-md hover:opacity-95"
          }`}
        >
          <ShieldAlert className="h-6 w-6" strokeWidth={2} />
          <span>
            {sending
              ? "Activating live SOS token..."
              : holding
                ? "Keep holding..."
                : "Hold 2s for Instant SOS"}
          </span>
        </button>
      )}

      {error && <ErrorBanner code={error.code} message={error.message} />}

      {activeSos && (
        <div className="space-y-3 rounded-[24px] border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 p-4 text-[13px]">
          <p className="font-semibold text-neutral-900 dark:text-neutral-100">
            Live SOS Broadcast Active — share live tracking or notify services:
          </p>
          <div className="flex flex-wrap gap-2">
            {activeSos.liveUrl && (
              <Link
                href={activeSos.liveUrl}
                className="inline-flex min-h-[44px] items-center rounded-[20px] bg-black dark:bg-white px-4 font-semibold text-white dark:text-black shadow-sm"
              >
                Open Live Tracker
              </Link>
            )}
            {smsHref && (
              <a
                href={smsHref}
                className="inline-flex min-h-[44px] items-center rounded-[20px] border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-4 font-semibold text-neutral-900 dark:text-neutral-100"
              >
                SMS Trusted Contacts
              </a>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5 pt-1 text-center text-[12px] font-semibold">
        <a
          href="tel:100"
          className="flex min-h-[46px] items-center justify-center rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
        >
          Police 100
        </a>
        <a
          href="tel:108"
          className="flex min-h-[46px] items-center justify-center rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
        >
          Ambulance 108
        </a>
        <a
          href="tel:1091"
          className="flex min-h-[46px] items-center justify-center rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
        >
          Women 1091
        </a>
      </div>
    </div>
  );
}
