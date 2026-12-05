"use client";

import { Suspense, useState } from "react";
import {
  CheckCircle2,
  Download,
  PhoneCall,
  Share2,
  ShieldAlert,
  Users,
} from "lucide-react";
import { ErrorBanner, GlassSkeleton } from "@/components/glass";
import { HeatmapView } from "@/components/safety/HeatmapView";
import { IssueForm } from "@/components/safety/IssueForm";
import { SafetyLeaderboard } from "@/components/safety/SafetyLeaderboard";
import { SosButton } from "@/components/safety/SosButton";
import { getFirebaseAuth } from "@/lib/firebase/client";

function SafetyContent() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const exportProfileData = async () => {
    setExportError(null);
    try {
      const auth = getFirebaseAuth();
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) throw new Error("Sign in required to export DPDP profile data.");

      const res = await fetch("/api/profile/export", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Export HTTP ${res.status}`);
      const blob = new Blob([await res.text()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "romi-dpdp-export.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Export failed";
      console.error("[Romi:Export]", msg);
      setExportError(msg);
    }
  };

  const handleShareLiveTracking = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Romi Pune Live Route Tracking",
          text: "I am traveling on the Pune transit network. Follow my live route status via Romi:",
          url: window.location.origin + "/trips",
        });
        setShareStatus("Shared successfully");
      } catch {
        // User cancelled or share aborted
      }
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(window.location.origin + "/trips");
      setShareStatus("Link copied to clipboard");
      setTimeout(() => setShareStatus(null), 3000);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 pb-28 animate-romi-fade-up">
      {/* Top Header Card */}
      <header className="flex flex-col gap-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400">
            Pune Safety &amp; Emergency Hub
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            Personal Safety
          </h1>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 px-3.5 py-1.5 text-[12px] font-semibold text-neutral-800 dark:text-neutral-200 shadow-sm backdrop-blur-md">
          <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
          <span>Active Transit Shield</span>
        </div>
      </header>

      {/* Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Full-width Stark Monochromatic SOS Button Card */}
        <div className="col-span-1 md:col-span-2">
          <SosButton />
        </div>

        {/* Bento Tile 1: Emergency Contacts & Dispatch */}
        <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
                <h2 className="text-[17px] font-bold text-neutral-900 dark:text-neutral-100">
                  Emergency Contacts
                </h2>
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Direct Dial
              </span>
            </div>
            <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
              Direct access to emergency control lines and live trip sharing with trusted contacts.
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/40 p-3.5">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                    Pune Emergency Dispatch
                  </p>
                  <p className="text-[12px] text-neutral-500">Toll-free 24/7 central line</p>
                </div>
                <a
                  href="tel:112"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm"
                  aria-label="Call 112"
                >
                  <PhoneCall className="h-4 w-4" strokeWidth={2} />
                </a>
              </div>

              <div className="flex items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/40 p-3.5">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                    Share Live Tracking
                  </p>
                  <p className="text-[12px] text-neutral-500">Send active journey route</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleShareLiveTracking()}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm transition active:scale-95"
                  aria-label="Share tracking link"
                >
                  <Share2 className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              {shareStatus && (
                <p className="text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 pt-1">
                  {shareStatus}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Bento Tile 2: Safety Readiness Checklist */}
        <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
                <h2 className="text-[17px] font-bold text-neutral-900 dark:text-neutral-100">
                  Safety Readiness
                </h2>
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Verified
              </span>
            </div>

            <ul className="space-y-2.5 pt-1 text-[13px]">
              <li className="flex items-center gap-2.5 text-neutral-800 dark:text-neutral-200">
                <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100 shrink-0" strokeWidth={2} />
                <span>5-second SOS alert countdown armed</span>
              </li>
              <li className="flex items-center gap-2.5 text-neutral-800 dark:text-neutral-200">
                <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100 shrink-0" strokeWidth={2} />
                <span>Station safe zones &amp; concourses mapped</span>
              </li>
              <li className="flex items-center gap-2.5 text-neutral-800 dark:text-neutral-200">
                <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100 shrink-0" strokeWidth={2} />
                <span>DPDP PAN cryptographic privacy enabled</span>
              </li>
              <li className="flex items-center gap-2.5 text-neutral-800 dark:text-neutral-200">
                <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100 shrink-0" strokeWidth={2} />
                <span>Instant single-tap 112 emergency dial</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bento Tile 3: Issue Form (Col span 2) */}
        <div className="col-span-1 md:col-span-2">
          <IssueForm onSubmitted={() => setRefreshKey((k) => k + 1)} />
        </div>

        {/* Bento Tile 4: Heatmap View (Col span 2) */}
        <div className="col-span-1 md:col-span-2">
          <HeatmapView refreshKey={refreshKey} />
        </div>

        {/* Bento Tile 5: Safety Leaderboard (Col span 2) */}
        <div className="col-span-1 md:col-span-2">
          <SafetyLeaderboard />
        </div>

        {/* Bento Tile 6: DPDP Privacy & Controls Card */}
        <div className="col-span-1 md:col-span-2 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md space-y-3.5">
          <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            DPDP Privacy &amp; Data Controls
          </h2>
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
            Export your trips, crowd reports, and profile metadata. Under Digital Personal Data Protection guidelines, your PAN ciphertext is isolated and never exposed in plaintext.
          </p>
          {exportError && (
            <ErrorBanner code="EXPORT_ERROR" message={exportError} />
          )}
          <button
            type="button"
            onClick={() => void exportProfileData()}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-5 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition active:scale-95 shadow-sm"
          >
            <Download className="h-4 w-4" strokeWidth={2} />
            Export My Romi Data
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SafetyPage() {
  return (
    <main className="px-4 pt-4">
      <Suspense fallback={<GlassSkeleton variant="card" className="h-72 w-full rounded-[28px]" />}>
        <SafetyContent />
      </Suspense>
    </main>
  );
}
