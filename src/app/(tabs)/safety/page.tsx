"use client";

import { Suspense, useState } from "react";
import { Download } from "lucide-react";
import { ErrorBanner, GlassButton, GlassSkeleton, GlassSurface } from "@/components/glass";
import { HeatmapView } from "@/components/safety/HeatmapView";
import { IssueForm } from "@/components/safety/IssueForm";
import { SafetyLeaderboard } from "@/components/safety/SafetyLeaderboard";
import { SosButton } from "@/components/safety/SosButton";
import { getFirebaseAuth } from "@/lib/firebase/client";

function SafetyContent() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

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

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 pb-28">
      <SosButton />
      <IssueForm onSubmitted={() => setRefreshKey((k) => k + 1)} />
      <HeatmapView refreshKey={refreshKey} />
      <SafetyLeaderboard />

      <GlassSurface variant="surface" className="space-y-3 p-5">
        <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
          DPDP Privacy & Data Controls
        </h2>
        <p className="text-[12px] text-[var(--ink-muted)]">
          Export your trips, reports, and profile metadata (encrypted PAN
          ciphertext is never exposed).
        </p>
        {exportError && (
          <ErrorBanner code="EXPORT_ERROR" message={exportError} />
        )}
        <GlassButton
          variant="ghost"
          onClick={() => void exportProfileData()}
          className="min-h-[44px]"
        >
          <Download className="h-4 w-4" />
          Export My Romi Data
        </GlassButton>
      </GlassSurface>
    </div>
  );
}

export default function SafetyPage() {
  return (
    <main className="px-4 pt-4">
      <Suspense fallback={<GlassSkeleton variant="card" className="h-72 w-full" />}>
        <SafetyContent />
      </Suspense>
    </main>
  );
}
