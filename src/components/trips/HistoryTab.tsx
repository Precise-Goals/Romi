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
        <GlassSurface variant="surface" className="p-6 text-center space-y-3">
          <RouteIcon
            className="mx-auto h-8 w-8 text-[var(--saffron)]"
            strokeWidth={1.75}
          />
          <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
            No trips recorded yet
          </h2>
          <p className="text-[14px] text-[var(--ink-muted)]">
            Start a Pune Metro or walking journey from the Plan tab to track
            distance and CO₂ saved.
          </p>
          <GlassButton variant="primary" size="md" onClick={onSwitchToPlan}>
            Plan Your First Trip
          </GlassButton>
        </GlassSurface>
      )}

      {!loading && trips.length > 0 && (
        <ul className="space-y-3">
          {trips.map((trip) => {
            const attachedIssues = issuesByTrip[trip.id] ?? [];
            const isConfirming = confirmDeleteId === trip.id;

            return (
              <li key={trip.id}>
                <GlassSurface variant="surface" className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                            trip.status === "completed"
                              ? "bg-[var(--ok)]/15 text-[var(--ok)]"
                              : trip.status === "active"
                                ? "bg-[var(--saffron)]/18 text-[var(--saffron)]"
                                : "bg-[var(--ink-muted)]/15 text-[var(--ink-muted)]"
                          }`}
                        >
                          {trip.status}
                        </span>
                        <span className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {new Date(trip.startedAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <h3 className="mt-1 text-[16px] font-semibold text-[var(--ink-primary)]">
                        {trip.title}
                      </h3>
                    </div>

                    {!isConfirming ? (
                      <GlassButton
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${trip.title}`}
                        onClick={() => setConfirmDeleteId(trip.id)}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                      </GlassButton>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <GlassButton
                          variant="danger"
                          size="md"
                          loading={deletingId === trip.id}
                          onClick={() => handleDeleteTrip(trip.id)}
                        >
                          Delete
                        </GlassButton>
                        <GlassButton
                          variant="ghost"
                          size="md"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </GlassButton>
                      </div>
                    )}
                  </div>

                  {/* Modes + Metrics */}
                  <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
                    {trip.modes.map((mode) => (
                      <span
                        key={mode}
                        className="rounded-[var(--radius-pill)] border border-[var(--glass-border)] bg-[var(--glass-elevated)] px-2.5 py-0.5 uppercase text-[var(--ink-primary)]"
                      >
                        {mode}
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] tabular-nums">
                      <RouteIcon className="h-3.5 w-3.5" />
                      {trip.distanceKm.toFixed(2)} km
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] tabular-nums">
                      <Clock className="h-3.5 w-3.5" />
                      {trip.durationMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--ok)] tabular-nums">
                      <Leaf className="h-3.5 w-3.5" />
                      {trip.co2SavedGrams} g CO₂ saved
                    </span>
                  </div>

                  {/* Attached issues */}
                  {attachedIssues.length > 0 && (
                    <div className="rounded-[var(--radius-control)] border border-[var(--danger)]/25 bg-[var(--danger)]/8 p-2.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#991B1B] dark:text-[#FECACA]">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {attachedIssues.length} safety{" "}
                        {attachedIssues.length === 1 ? "issue" : "issues"}{" "}
                        attached
                      </p>
                      {attachedIssues.map((issue) => (
                        <p
                          key={issue.id}
                          className="text-[12px] text-[var(--ink-primary)] truncate"
                        >
                          [{issue.category} · {issue.severity}] {issue.note}
                        </p>
                      ))}
                    </div>
                  )}
                </GlassSurface>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
