"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import {
  Compass,
  Footprints,
  History as HistoryIcon,
  Navigation,
  Radio,
  TrainFront,
} from "lucide-react";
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
    <div className="mx-auto w-full max-w-4xl space-y-6 pb-28 animate-romi-fade-up">
      {/* Bento Overview Header */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <GlassSurface
          variant="elevated"
          className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-4 flex items-center gap-3.5"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
            <TrainFront className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Network
            </p>
            <p className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100 truncate">
              Pune Metro Line 1 &amp; 2
            </p>
          </div>
        </GlassSurface>

        <GlassSurface
          variant="elevated"
          className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-4 flex items-center gap-3.5"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
            <Radio className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Live Tracker
            </p>
            <p className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100 truncate">
              {activeTrip ? "Trip in Progress" : "GPS Standby"}
            </p>
          </div>
        </GlassSurface>

        <GlassSurface
          variant="elevated"
          className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-4 flex items-center gap-3.5"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
            <Footprints className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Carbon Saved
            </p>
            <p className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100 truncate">
              120g/km Car Offset
            </p>
          </div>
        </GlassSurface>
      </section>

      {/* Bento Tab Switcher */}
      <GlassSurface
        variant="elevated"
        className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-1.5"
      >
        <div role="tablist" aria-label="Trip sections" className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: "plan", label: "Plan", icon: Compass },
              { id: "live", label: "Live", icon: Navigation },
              { id: "history", label: "History", icon: HistoryIcon },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold transition-all duration-200 ${
                  isSelected
                    ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                    : "text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={isSelected ? 2 : 1.75} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </GlassSurface>

      {/* Tab Panels */}
      <div className="transition-all duration-300">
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
    </div>
  );
}

export default function TripsPage() {
  return (
    <main className="px-4 pt-4">
      <Suspense fallback={<GlassSkeleton variant="card" className="h-72 w-full rounded-[28px]" />}>
        <TripsContent />
      </Suspense>
    </main>
  );
}
