"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  Leaf,
  LocateFixed,
  MapPin,
  Navigation,
  Radio,
  Share2,
  Smartphone,
} from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSkeleton,
  GlassSurface,
  OfflineBanner,
} from "@/components/glass";
import { getFirebaseAuth } from "@/lib/firebase/client";
import type { TripRecord } from "@/lib/repositories/trips";

export interface LiveTabProps {
  activeTrip: TripRecord | null;
  loading?: boolean;
  onTripUpdated: (trip: TripRecord) => void;
  onTripEnded: (trip: TripRecord) => void;
  onSwitchToPlan: () => void;
  onSwitchToHistory: () => void;
}

interface UiError {
  code: string;
  message: string;
  requestId?: string;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

const BREADCRUMB_INTERVAL_MS = 20_000;

async function getBearerHeaders(): Promise<Record<string, string>> {
  try {
    const user = getFirebaseAuth().currentUser;
    if (!user) return {};
    const token = await user.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export function LiveTab({
  activeTrip,
  loading = false,
  onTripUpdated,
  onTripEnded,
  onSwitchToPlan,
  onSwitchToHistory,
}: LiveTabProps) {
  const [wakeLockEnabled, setWakeLockEnabled] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(true);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const [sampling, setSampling] = useState(false);
  const [lastAccuracyM, setLastAccuracyM] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const [endedSummary, setEndedSummary] = useState<TripRecord | null>(null);

  const [sharing, setSharing] = useState(false);
  const [liveShareUrl, setLiveShareUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [error, setError] = useState<UiError | null>(null);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      setWakeLockSupported(false);
      setWakeLockActive(false);
      return;
    }

    try {
      const navWithWakeLock = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!navWithWakeLock.wakeLock) {
        setWakeLockSupported(false);
        return;
      }
      const sentinel = await navWithWakeLock.wakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current && !wakeLockRef.current.released) {
      await wakeLockRef.current.release().catch(() => {});
    }
    wakeLockRef.current = null;
    setWakeLockActive(false);
  }, []);

  useEffect(() => {
    if (!activeTrip || activeTrip.status !== "active" || !wakeLockEnabled) {
      void Promise.resolve().then(() => releaseWakeLock());
      return;
    }

    void Promise.resolve().then(() => requestWakeLock());

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && wakeLockEnabled) {
        void Promise.resolve().then(() => requestWakeLock());
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      void releaseWakeLock();
    };
  }, [activeTrip, releaseWakeLock, requestWakeLock, wakeLockEnabled]);

  const sendBreadcrumb = useCallback(async () => {
    if (!activeTrip || activeTrip.status !== "active") return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError({
        code: "GEOLOCATION_UNSUPPORTED",
        message: "Browser geolocation is unavailable for live breadcrumbs.",
      });
      return;
    }

    setSampling(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 10_000,
        });
      });

      const ts = new Date().toISOString();
      const authHeaders = await getBearerHeaders();
      const res = await fetch("/api/trips", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          tripId: activeTrip.id,
          action: "breadcrumb",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
          ts,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        point?: { lat: number; lng: number; ts: string };
        error?: { code?: string; message?: string; requestId?: string };
      };

      if (!res.ok) {
        setError({
          code: data.error?.code ?? `HTTP_${res.status}`,
          message: data.error?.message ?? "Failed to record GPS breadcrumb.",
          requestId: data.error?.requestId,
        });
        return;
      }

      setError(null);
      setLastAccuracyM(Math.round(pos.coords.accuracy));
      if (data.point) {
        onTripUpdated({
          ...activeTrip,
          pointCount: (activeTrip.pointCount ?? 0) + 1,
          lastLocation: {
            lat: data.point.lat,
            lng: data.point.lng,
            ts: data.point.ts,
          },
        });
      }
    } catch (err) {
      const message =
        err instanceof GeolocationPositionError
          ? err.message
          : "Could not sample GPS position for breadcrumb.";
      console.error("[Romi:LiveTab:Breadcrumb]", message);
      setError({
        code: "BREADCRUMB_FAILED",
        message,
      });
    } finally {
      setSampling(false);
    }
  }, [activeTrip, onTripUpdated]);

  useEffect(() => {
    if (!activeTrip || activeTrip.status !== "active") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void sendBreadcrumb();
      }
    }, BREADCRUMB_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [activeTrip, sendBreadcrumb]);

  const handleShareLiveLink = useCallback(async () => {
    if (!activeTrip) return;
    setSharing(true);
    setError(null);
    try {
      let targetUrl = liveShareUrl;
      if (!targetUrl) {
        const lat = activeTrip.lastLocation?.lat ?? 18.5204;
        const lng = activeTrip.lastLocation?.lng ?? 73.8567;
        const authHeaders = await getBearerHeaders();
        const idempotencyKey =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `share-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        const res = await fetch("/api/sos", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Idempotency-Key": idempotencyKey,
            ...authHeaders,
          },
          body: JSON.stringify({
            lat,
            lng,
            tripId: activeTrip.id,
            note: `Live trip share: ${activeTrip.title}`,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          livePath?: string;
          liveUrl?: string;
          error?: { code?: string; message?: string; requestId?: string };
        };

        if (!res.ok || !(data.livePath || data.liveUrl)) {
          setError({
            code: data.error?.code ?? `HTTP_${res.status}`,
            message:
              data.error?.message ?? "Could not create a live share link.",
            requestId: data.error?.requestId,
          });
          return;
        }

        const path = data.livePath ?? data.liveUrl ?? "";
        targetUrl =
          typeof window !== "undefined"
            ? `${window.location.origin}${path}`
            : path;
        setLiveShareUrl(targetUrl);
      }

      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator
          .share({
            title: `Romi Live Trip: ${activeTrip.title}`,
            text: "Follow my live Pune trip status on Romi:",
            url: targetUrl,
          })
          .catch(() => {});
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(targetUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch (err) {
      console.error("[Romi:LiveTab:Share]", err);
      setError({
        code: "SHARE_LINK_FAILED",
        message: "Could not share live trip link.",
      });
    } finally {
      setSharing(false);
    }
  }, [activeTrip, liveShareUrl]);

  const handleEndTrip = useCallback(async () => {
    if (!activeTrip) return;
    setEnding(true);
    setError(null);
    try {
      const authHeaders = await getBearerHeaders();
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `end-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await fetch("/api/trips", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": idempotencyKey,
          ...authHeaders,
        },
        body: JSON.stringify({
          tripId: activeTrip.id,
          action: "end",
          modes: activeTrip.modes,
          stationsTouched: activeTrip.stationsTouched,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        trip?: TripRecord;
        error?: { code?: string; message?: string; requestId?: string };
      };

      if (!res.ok || !data.trip) {
        setError({
          code: data.error?.code ?? `HTTP_${res.status}`,
          message: data.error?.message ?? "Failed to end live trip.",
          requestId: data.error?.requestId,
        });
        return;
      }

      await releaseWakeLock();
      setEndedSummary(data.trip);
      onTripEnded(data.trip);
    } catch (err) {
      console.error("[Romi:LiveTab:EndTrip]", err);
      setError({
        code: "END_TRIP_FAILED",
        message: "Network error while ending your trip. Please retry.",
      });
    } finally {
      setEnding(false);
    }
  }, [activeTrip, onTripEnded, releaseWakeLock]);

  if (loading) {
    return <GlassSkeleton variant="card" lines={5} label="Loading live trip" />;
  }

  if (endedSummary) {
    return (
      <GlassSurface variant="elevated" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
            <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Trip Completed
            </p>
            <h2 className="text-[18px] font-bold text-neutral-900 dark:text-neutral-100">
              {endedSummary.title}
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 p-3">
            <p className="text-[11px] font-medium uppercase text-neutral-500 dark:text-neutral-400">
              Distance
            </p>
            <p className="mt-0.5 text-[18px] font-bold tabular-nums text-neutral-900 dark:text-neutral-100">
              {endedSummary.distanceKm.toFixed(2)} km
            </p>
          </div>
          <div className="rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 p-3">
            <p className="text-[11px] font-medium uppercase text-neutral-500 dark:text-neutral-400">
              Duration
            </p>
            <p className="mt-0.5 text-[18px] font-bold tabular-nums text-neutral-900 dark:text-neutral-100">
              {endedSummary.durationMinutes} min
            </p>
          </div>
          <div className="rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 p-3">
            <p className="text-[11px] font-medium uppercase text-neutral-500 dark:text-neutral-400">
              CO₂ Saved
            </p>
            <p className="mt-0.5 text-[18px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
              {endedSummary.co2SavedGrams} g
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <GlassButton
            variant="primary"
            size="md"
            onClick={() => {
              setEndedSummary(null);
              onSwitchToHistory();
            }}
            className="flex-1"
          >
            View History
          </GlassButton>
          <GlassButton
            variant="ghost"
            size="md"
            onClick={() => {
              setEndedSummary(null);
              onSwitchToPlan();
            }}
            className="flex-1"
          >
            Plan Another
          </GlassButton>
        </div>
      </GlassSurface>
    );
  }

  if (!activeTrip) {
    return (
      <GlassSurface variant="surface" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-8 text-center space-y-3">
        <Navigation
          className="mx-auto h-8 w-8 text-neutral-900 dark:text-neutral-100"
          strokeWidth={1.75}
        />
        <h2 className="text-[18px] font-semibold text-neutral-900 dark:text-neutral-100">
          No active live trip
        </h2>
        <p className="text-[14px] text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
          Plan a Pune Metro or walking journey first, then confirm to start
          live GPS breadcrumb tracking.
        </p>
        <div className="pt-2">
          <GlassButton variant="primary" size="md" onClick={onSwitchToPlan}>
            Go to Plan
          </GlassButton>
        </div>
      </GlassSurface>
    );
  }

  return (
    <div className="space-y-4">
      <OfflineBanner message="Offline: GPS breadcrumbs will pause until connectivity returns." />

      {error && (
        <ErrorBanner
          code={error.code}
          message={error.message}
          requestId={error.requestId}
          onRetry={sendBreadcrumb}
          retrying={sampling}
        />
      )}

      <GlassSurface variant="elevated" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-0.5 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100">
              <Radio className="h-3.5 w-3.5 animate-pulse" strokeWidth={1.75} />
              Live Tracking
            </span>
            <h2 className="mt-2 text-[18px] font-bold text-neutral-900 dark:text-neutral-100 truncate">
              {activeTrip.title}
            </h2>
            <p className="text-[12px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              Started {new Date(activeTrip.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              {" · "}
              {activeTrip.pointCount} breadcrumbs
            </p>
          </div>
          <GlassButton
            variant="ghost"
            size="md"
            loading={sampling}
            onClick={sendBreadcrumb}
            leftIcon={<LocateFixed className="h-4 w-4" strokeWidth={1.75} />}
          >
            Ping
          </GlassButton>
        </div>

        {/* Wake Lock + Breadcrumb telemetry */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setWakeLockEnabled((v) => !v)}
            className="flex min-h-[44px] items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3.5 py-2 text-left"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
              <Smartphone className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
              Screen Wake Lock
            </span>
            <span className="text-[12px] font-semibold text-neutral-500 dark:text-neutral-400">
              {!wakeLockSupported
                ? "Unsupported"
                : wakeLockActive
                  ? "On"
                  : wakeLockEnabled
                    ? "Standby"
                    : "Off"}
            </span>
          </button>

          <div className="flex min-h-[44px] items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3.5 py-2">
            <span className="flex items-center gap-2 text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
              <Clock className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
              Sampler (20s)
            </span>
            <span className="text-[12px] font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">
              {activeTrip.lastLocation
                ? `${activeTrip.lastLocation.lat.toFixed(4)}, ${activeTrip.lastLocation.lng.toFixed(4)}`
                : "Awaiting fix"}
              {lastAccuracyM !== null ? ` (±${lastAccuracyM}m)` : ""}
            </span>
          </div>
        </div>

        {/* Stop Timeline */}
        <div className="space-y-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Stop Timeline
          </h3>
          {activeTrip.plannedStops.length > 0 ? (
            <ol className="space-y-2">
              {activeTrip.plannedStops.map((stop, index) => (
                <li
                  key={`${stop.name}-${index}`}
                  className="flex items-center gap-3 rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3 py-2.5"
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800 text-[12px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {stop.name}
                    </p>
                    {stop.category && (
                      <p className="text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        {stop.category}
                      </p>
                    )}
                  </div>
                  <MapPin className="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
              No intermediate stops added. Breadcrumbs are recorded every 20 seconds.
            </p>
          )}
        </div>

        {/* Share live link */}
        {liveShareUrl && (
          <div className="flex items-center justify-between gap-2 rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3 py-2">
            <span className="truncate text-[12px] font-medium text-neutral-900 dark:text-neutral-100 tabular-nums">
              {liveShareUrl}
            </span>
            <GlassButton
              variant="ghost"
              size="md"
              onClick={async () => {
                if (navigator.clipboard) {
                  await navigator.clipboard.writeText(liveShareUrl);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                }
              }}
              leftIcon={<Copy className="h-3.5 w-3.5" />}
            >
              {copiedLink ? "Copied" : "Copy"}
            </GlassButton>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5 pt-1">
          <GlassButton
            variant="ghost"
            size="md"
            loading={sharing}
            onClick={handleShareLiveLink}
            className="flex-1"
            leftIcon={<Share2 className="h-4 w-4" strokeWidth={1.75} />}
          >
            {copiedLink ? "Link Copied" : "Share Live Link"}
          </GlassButton>

          <GlassButton
            variant="danger"
            size="md"
            loading={ending}
            onClick={handleEndTrip}
            className="flex-1"
            leftIcon={<Flag className="h-4 w-4" strokeWidth={1.75} />}
          >
            End Trip
          </GlassButton>
        </div>

        <p className="flex items-center gap-1.5 text-[12px] text-neutral-500 dark:text-neutral-400">
          <Leaf className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
          CO₂ savings are calculated against a 120 g/km car baseline on completion.
        </p>
      </GlassSurface>
    </div>
  );
}
