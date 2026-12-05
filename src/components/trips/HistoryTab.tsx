"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clock,
  Leaf,
  Route as RouteIcon,
  Trash2,
} from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSkeleton,
  GlassSurface,
  OfflineBanner,
} from "@/components/glass";
import { getFirebaseAuth } from "@/lib/firebase/client";
import type { IssueRecord } from "@/lib/repositories/issues";
import type { TripRecord } from "@/lib/repositories/trips";

export interface HistoryTabProps {
  onSwitchToPlan: () => void;
  refreshSignal?: number;
}

interface UiError {
  code: string;
  message: string;
  requestId?: string;
}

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

export function HistoryTab({
  onSwitchToPlan,
  refreshSignal = 0,
}: HistoryTabProps) {
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [issuesByTrip, setIssuesByTrip] = useState<Record<string, IssueRecord[]>>({});
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const authHeaders = await getBearerHeaders();
      const [tripsRes, issuesRes] = await Promise.all([
        fetch("/api/trips?limit=50", {
          headers: authHeaders,
          cache: "no-store",
        }),
        fetch("/api/issues?scope=mine&limit=100", {
          headers: authHeaders,
          cache: "no-store",
        }),
      ]);

      const tripsData = (await tripsRes.json().catch(() => ({}))) as {
        trips?: TripRecord[];
        error?: { code?: string; message?: string; requestId?: string };
      };

      if (!tripsRes.ok) {
        setError({
          code: tripsData.error?.code ?? `HTTP_${tripsRes.status}`,
          message:
            tripsData.error?.message ??
            "Could not load your Pune trip history.",
          requestId: tripsData.error?.requestId,
        });
        return;
      }

      setTrips(tripsData.trips ?? []);

      if (issuesRes.ok) {
        const issuesData = (await issuesRes.json().catch(() => ({}))) as {
          issues?: IssueRecord[];
        };
        const grouped: Record<string, IssueRecord[]> = {};
        for (const issue of issuesData.issues ?? []) {
          if (issue.tripId) {
            const bucket = (grouped[issue.tripId] ??= []);
            bucket.push(issue);
          }
        }
        setIssuesByTrip(grouped);
      }
    } catch (err) {
      console.error("[Romi:HistoryTab:Load]", err);
      setError({
        code: "HISTORY_LOAD_FAILED",
        message: "Network error while loading trip history.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadHistory());
  }, [loadHistory, refreshSignal]);

  const handleDeleteTrip = useCallback(async (tripId: string) => {
    setDeletingId(tripId);
    setError(null);
    try {
      const authHeaders = await getBearerHeaders();
      const res = await fetch(
        `/api/trips?tripId=${encodeURIComponent(tripId)}`,
        {
          method: "DELETE",
          headers: authHeaders,
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        deleted?: boolean;
        error?: { code?: string; message?: string; requestId?: string };
      };

      if (!res.ok) {
        setError({
          code: data.error?.code ?? `HTTP_${res.status}`,
          message: data.error?.message ?? "Failed to delete trip.",
          requestId: data.error?.requestId,
        });
        return;
      }

      setTrips((prev) => prev.filter((t) => t.id !== tripId));
      setConfirmDeleteId(null);
    } catch (err) {
      console.error("[Romi:HistoryTab:Delete]", err);
      setError({
        code: "TRIP_DELETE_FAILED",
        message: "Could not delete trip. Please retry.",
      });
    } finally {
      setDeletingId(null);
    }
  }, []);

  return (
    <div className="space-y-4">
      <OfflineBanner message="You are offline. Reconnect to sync your Firestore trip history." />

      {error && (
        <ErrorBanner
          code={error.code}
          message={error.message}
          requestId={error.requestId}
          onRetry={loadHistory}
          retrying={loading}
        />
      )}

      {loading && (
        <div className="space-y-3">
          <GlassSkeleton variant="card" lines={3} label="Loading trip history" />
          <GlassSkeleton variant="card" lines={3} label="Loading trip history" />
        </div>
      )}

      {!loading && !error && trips.length === 0 && (
        <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-8 text-center space-y-3 shadow-sm backdrop-blur-md">
          <RouteIcon
            className="mx-auto h-8 w-8 text-neutral-900 dark:text-neutral-100"
            strokeWidth={2}
          />
          <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            No trips recorded yet
          </h2>
          <p className="text-[14px] text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
            Start a Pune Metro or walking journey from the Plan tab to track
            distance and CO₂ saved.
          </p>
          <button
            type="button"
            onClick={onSwitchToPlan}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black dark:border-white bg-black dark:bg-white px-5 text-[14px] font-bold text-white dark:text-black shadow-sm transition active:scale-95"
          >
            Plan Your First Trip
          </button>
        </div>
      )}

      {!loading && trips.length > 0 && (
        <ul className="space-y-3">
          {trips.map((trip) => {
            const attachedIssues = issuesByTrip[trip.id] ?? [];
            const isConfirming = confirmDeleteId === trip.id;

            return (
              <li key={trip.id}>
                <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-5 space-y-3.5 shadow-sm backdrop-blur-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                            trip.status === "completed"
                              ? "bg-black text-white dark:bg-white dark:text-black border border-black dark:border-white"
                              : trip.status === "active"
                                ? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black border border-neutral-700"
                                : "border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200"
                          }`}
                        >
                          {trip.status}
                        </span>
                        <span className="text-[12px] text-neutral-500 tabular-nums">
                          {new Date(trip.startedAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-[16px] font-bold text-neutral-900 dark:text-neutral-100">
                        {trip.title}
                      </h3>
                    </div>

                    {!isConfirming ? (
                      <button
                        type="button"
                        aria-label={`Delete ${trip.title}`}
                        onClick={() => setConfirmDeleteId(trip.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={2} />
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingId === trip.id}
                          onClick={() => handleDeleteTrip(trip.id)}
                          className="rounded-full border border-black dark:border-white bg-black dark:bg-white px-3 py-1 text-[12px] font-bold text-white dark:text-black shadow-sm"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-3 py-1 text-[12px] font-semibold text-neutral-700 dark:text-neutral-300"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Modes + Metrics */}
                  <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
                    {trip.modes.map((mode) => (
                      <span
                        key={mode}
                        className="rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-0.5 uppercase text-[11px] font-bold text-neutral-800 dark:text-neutral-200"
                      >
                        {mode}
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1 text-neutral-500 tabular-nums">
                      <RouteIcon className="h-3.5 w-3.5" />
                      {trip.distanceKm.toFixed(2)} km
                    </span>
                    <span className="inline-flex items-center gap-1 text-neutral-500 tabular-nums">
                      <Clock className="h-3.5 w-3.5" />
                      {trip.durationMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                      <Leaf className="h-3.5 w-3.5" />
                      {trip.co2SavedGrams} g CO₂ saved
                    </span>
                  </div>

                  {/* Attached issues */}
                  {attachedIssues.length > 0 && (
                    <div className="rounded-[18px] border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 p-3 space-y-1">
                      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {attachedIssues.length} safety{" "}
                        {attachedIssues.length === 1 ? "issue" : "issues"}{" "}
                        attached
                      </p>
                      {attachedIssues.map((issue) => (
                        <p
                          key={issue.id}
                          className="text-[12px] text-neutral-700 dark:text-neutral-300 truncate"
                        >
                          [{issue.category} · {issue.severity}] {issue.note}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
