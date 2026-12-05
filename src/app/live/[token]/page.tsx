"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MapPin, ShieldAlert } from "lucide-react";
import { ErrorBanner, GlassSkeleton, GlassSurface } from "@/components/glass";

interface LiveSosPayload {
  active: boolean;
  lat: number;
  lng: number;
  updatedAt?: string;
  expiresAt?: string;
}

function LiveTrackerContent() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [data, setData] = useState<LiveSosPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sos/live?token=${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      const json = (await res.json()) as LiveSosPayload & {
        error?: { code: string; message: string };
      };
      if (!res.ok) {
        throw new Error(
          json.error?.message ?? `Live SOS HTTP ${res.status}`,
        );
      }
      setData(json);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Live SOS link is expired or unavailable.";
      console.error("[Romi:LiveTracker]", message);
      setError({ code: "LIVE_SOS_UNAVAILABLE", message });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
    const id = window.setInterval(() => {
      void load();
    }, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-4 py-8">
      <GlassSurface variant="elevated" className="space-y-4 p-6">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-6 w-6 text-[var(--danger)]" />
          <div>
            <h1 className="text-[20px] font-bold text-[var(--ink-primary)]">
              Romi Live Safety Tracker
            </h1>
            <p className="text-[12px] text-[var(--ink-muted)]">
              Expiring SOS location feed
            </p>
          </div>
        </div>

        {loading && !data ? (
          <GlassSkeleton variant="card" className="h-28 w-full" />
        ) : error ? (
          <ErrorBanner
            code={error.code}
            message={error.message}
            onRetry={() => void load()}
          />
        ) : data ? (
          <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase text-[var(--ink-muted)]">
                Status
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                  data.active
                    ? "bg-[var(--danger)]/15 text-[var(--danger)]"
                    : "bg-[var(--ink-muted)]/15 text-[var(--ink-muted)]"
                }`}
              >
                {data.active ? "ACTIVE SOS" : "ENDED"}
              </span>
            </div>

            <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink-primary)] tabular-nums">
              <MapPin className="h-4 w-4 text-[var(--saffron)]" />
              {data.lat.toFixed(5)}, {data.lng.toFixed(5)}
            </div>

            {data.updatedAt && (
              <p className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                Updated: {new Date(data.updatedAt).toLocaleString()}
              </p>
            )}
          </div>
        ) : null}
      </GlassSurface>
    </main>
  );
}

export default function LiveTokenPage() {
  return (
    <Suspense fallback={<GlassSkeleton variant="card" className="m-6 h-48" />}>
      <LiveTrackerContent />
    </Suspense>
  );
}
