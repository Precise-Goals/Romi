"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { ErrorBanner, GlassSkeleton, GlassSurface } from "@/components/glass";
import { getFirebaseAuth } from "@/lib/firebase/client";

interface CoarseIssue {
  id: string;
  category: string;
  severity: number | string;
  stationId?: string | null;
  coarseLat?: number;
  coarseLng?: number;
  createdAt?: string;
}

export function HeatmapView({ refreshKey = 0 }: { refreshKey?: number }) {
  const [issues, setIssues] = useState<CoarseIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let token: string | null = null;
      try {
        const auth = getFirebaseAuth();
        token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      } catch {
        token = null;
      }

      const res = await fetch("/api/issues?view=heatmap", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = (await res.json()) as {
        heatmap?: CoarseIssue[];
        issues?: CoarseIssue[];
        error?: { code: string; message: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? `Issues HTTP ${res.status}`);
      }
      setIssues(data.heatmap ?? data.issues ?? []);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not load issue heatmap.";
      console.error(
        "[Romi:Heatmap]",
        JSON.stringify({ code: "HEATMAP_LOAD_FAILED", message }),
      );
      setError({ code: "HEATMAP_LOAD_FAILED", message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadIssues());
  }, [loadIssues, refreshKey]);

  return (
    <div className="space-y-4 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md">
      <div>
        <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
          Recent Pune Issue Heatmap (~200m Coarse)
        </h2>
        <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
          Anonymized community safety reports across Pune stations
        </p>
      </div>

      {loading ? (
        <GlassSkeleton variant="card" className="h-28 w-full" />
      ) : error ? (
        <ErrorBanner
          code={error.code}
          message={error.message}
          onRetry={() => void loadIssues()}
        />
      ) : issues.length === 0 ? (
        <p className="text-[13px] text-[var(--ink-muted)]">
          No recent coarse community issues recorded in Firestore yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {issues.slice(0, 8).map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/50 px-4 py-3 text-[13px]"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 text-neutral-700 dark:text-neutral-300" strokeWidth={2} />
                <span className="font-semibold text-neutral-900 dark:text-neutral-100 capitalize">
                  {item.category}
                </span>
                {item.stationId && (
                  <span className="text-[12px] text-neutral-500">
                    · {item.stationId}
                  </span>
                )}
              </div>
              <span className="text-[12px] font-semibold text-neutral-600 dark:text-neutral-400 tabular-nums">
                Severity {item.severity}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
