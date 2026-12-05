"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { GlassSkeleton, GlassSurface } from "@/components/glass";
import { HistoryTab } from "@/components/trips/HistoryTab";
import { LiveTab } from "@/components/trips/LiveTab";
import { PlanTab } from "@/components/trips/PlanTab";
import { getFirebaseAuth } from "@/lib/firebase/client";
import type { TripRecord } from "@/lib/repositories/trips";

type TripTabKey = "plan" | "live" | "history";

function TripsContent() {
  const [activeTab, setActiveTab] = useState<TripTabKey>("plan");
  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [loadingTrip, setLoadingTrip] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const fetchActiveTrip = useCallback(async () => {
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user) {
        setActiveTrip(null);
        return;
      }
      const token = await user.getIdToken();
      const res = await fetch("/api/trips?status=active", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setActiveTrip(null);
        return;
      }
      const data = (await res.json()) as { trips?: TripRecord[] };
      const current = (data.trips ?? []).find((t) => t.status === "active") ?? null;
      setActiveTrip(current);
    } catch {
      setActiveTrip(null);
    } finally {
      setLoadingTrip(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => fetchActiveTrip());
  }, [fetchActiveTrip]);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 pb-28">
      <GlassSurface variant="elevated" className="p-2">
        <div role="tablist" aria-label="Trip sections" className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "plan", label: "Plan" },
              { id: "live", label: "Live" },
              { id: "history", label: "History" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] rounded-[var(--radius-control)] text-[14px] font-semibold transition ${
                activeTab === tab.id
                  ? "bg-[var(--saffron)] text-[#11101C]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </GlassSurface>

      {activeTab === "plan" && (
        <PlanTab
          onTripStarted={(trip) => {
            setActiveTrip(trip);
            setActiveTab("live");
          }}
        />
      )}
      {activeTab === "live" && (
        <LiveTab
          activeTrip={activeTrip}
          loading={loadingTrip}
          onTripUpdated={(trip) => setActiveTrip(trip)}
          onTripEnded={() => {
            setActiveTrip(null);
            setRefreshSignal((s) => s + 1);
            setActiveTab("history");
          }}
          onSwitchToPlan={() => setActiveTab("plan")}
          onSwitchToHistory={() => setActiveTab("history")}
        />
      )}
      {activeTab === "history" && (
        <HistoryTab
          onSwitchToPlan={() => setActiveTab("plan")}
          refreshSignal={refreshSignal}
        />
      )}
    </div>
  );
}

export default function TripsPage() {
  return (
    <main className="px-4 pt-4">
      <Suspense fallback={<GlassSkeleton variant="card" className="h-72 w-full" />}>
        <TripsContent />
      </Suspense>
    </main>
  );
}
