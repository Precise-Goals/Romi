"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Accessibility,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Info,
  Mic,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSheet,
  GlassSkeleton,
  GlassSurface,
  type GlassSheetSnap,
} from "@/components/glass";
import {
  computeCrowdScore,
  getISTClock,
  type CrowdLabel,
} from "@/lib/crowd";
import type { EmergencyItem, PuneMobilityItem } from "@/lib/data/puneData";
import type { OrsIsochroneCollection } from "@/lib/routing/ors";
import { computeSafetyScore, type SafetyScoreResult } from "@/lib/safetyScore";

interface CrowdTelemetryResponse {
  crowd: {
    score: number;
    label: CrowdLabel;
    activeReportCount: number;
  };
  safety: SafetyScoreResult;
}

interface ApiErr {
  code: string;
  message: string;
  requestId?: string;
}

const CROWD_REPORT_OPTIONS = [
  { label: "Calm", level: 15 },
  { label: "Moderate", level: 45 },
  { label: "Busy", level: 72 },
  { label: "Packed", level: 92 },
] as const;

export interface StationSheetProps {
  item: PuneMobilityItem | null;
  onClose: () => void;
  isochroneActive: boolean;
  onIsochroneChange: (collection: OrsIsochroneCollection | null) => void;
}

export function StationSheet({
  item,
  onClose,
  isochroneActive,
  onIsochroneChange,
}: StationSheetProps) {
  const [snap, setSnap] = useState<GlassSheetSnap>("half");
  const touchStartYRef = useRef<number | null>(null);

  const [telemetry, setTelemetry] = useState<CrowdTelemetryResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [reportSubmitting, setReportSubmitting] = useState<number | null>(null);
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const [reportError, setReportError] = useState<ApiErr | null>(null);

  const [nearbyPois, setNearbyPois] = useState<PuneMobilityItem[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);

  const [emergencies, setEmergencies] = useState<EmergencyItem[]>([]);
  const [formulaOpen, setFormulaOpen] = useState(false);

  const [isoLoading, setIsoLoading] = useState(false);
  const [isoError, setIsoError] = useState<ApiErr | null>(null);

  const [tripAdded, setTripAdded] = useState(false);
  const [tripSaving, setTripSaving] = useState(false);

  const [clockMs] = useState(() => Date.now());

  useEffect(() => {
    if (!item) return;
    void Promise.resolve().then(() => {
      setSnap("half");
      setReportStatus(null);
      setReportError(null);
      setIsoError(null);
      setTripAdded(false);
      setFormulaOpen(false);
    });
  }, [item]);

  const loadStationDetails = useCallback(async (target: PuneMobilityItem) => {
    setTelemetryLoading(true);
    setNearbyLoading(true);
    try {
      const [crowdRes, nearbyRes, emergencyRes] = await Promise.all([
        fetch(`/api/crowd?stationId=${encodeURIComponent(target.id)}`, {
          cache: "no-store",
        }).catch(() => null),
        fetch(
          `/api/places?lat=${target.lat}&lng=${target.lng}&radius=1200&limit=8`,
        ).catch(() => null),
        fetch(
          `/api/places?emergency=true&categories=hospital,police&lat=${target.lat}&lng=${target.lng}&limit=6`,
        ).catch(() => null),
      ]);

      if (crowdRes?.ok) {
        const data = (await crowdRes.json()) as CrowdTelemetryResponse;
        setTelemetry(data);
      } else {
        setTelemetry(null);
      }

      if (nearbyRes?.ok) {
        const data = (await nearbyRes.json()) as { items?: PuneMobilityItem[] };
        setNearbyPois(
          (data.items ?? []).filter((p) => p.id !== target.id).slice(0, 6),
        );
      } else {
        setNearbyPois([]);
      }

      if (emergencyRes?.ok) {
        const data = (await emergencyRes.json()) as { items?: EmergencyItem[] };
        setEmergencies(data.items ?? []);
      } else {
        setEmergencies([]);
      }
    } finally {
      setTelemetryLoading(false);
      setNearbyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!item) return;
    void Promise.resolve().then(() => loadStationDetails(item));
  }, [item, loadStationDetails]);

  const nearestHospital = useMemo(
    () =>
      emergencies.find(
        (e) => e.category === "hospital" || e.category === "clinic",
      ) ?? null,
    [emergencies],
  );
  const nearestPolice = useMemo(
    () => emergencies.find((e) => e.category === "police") ?? null,
    [emergencies],
  );

  // Fallback deterministic baseline when Firestore crowd API is unconfigured
  const fallbackCrowd = useMemo(() => {
    if (!item) return null;
    const stationType =
      item.category === "rail"
        ? "rail"
        : item.category === "bus"
          ? "bus"
          : item.category === "metro"
            ? "metro"
            : "hub";
    return computeCrowdScore({ stationType, timestamp: clockMs });
  }, [item, clockMs]);

  const fallbackSafety = useMemo(() => {
    const crowdLevel = telemetry?.crowd.score ?? fallbackCrowd?.score ?? 40;
    const { hourIST } = getISTClock(clockMs);
    return computeSafetyScore({
      weightedIssues90d: 0,
      crowdLevel,
      hourIST,
      nearestPoliceMeters:
        nearestPolice?.distanceMeters ?? Number.POSITIVE_INFINITY,
      nearestHospitalMeters:
        nearestHospital?.distanceMeters ?? Number.POSITIVE_INFINITY,
    });
  }, [telemetry, fallbackCrowd, nearestPolice, nearestHospital, clockMs]);

  const activeCrowd = telemetry?.crowd ??
    (fallbackCrowd
      ? {
          score: fallbackCrowd.score,
          label: fallbackCrowd.label,
          activeReportCount: 0,
        }
      : null);

  const activeSafety = telemetry?.safety ?? fallbackSafety;

  const handleCrowdReport = async (level: number, label: string) => {
    if (!item) return;
    setReportSubmitting(level);
    setReportError(null);
    setReportStatus(null);
    try {
      const res = await fetch("/api/crowd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationId: item.id, level }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReportError(
          data?.error ?? {
            code: "CROWD_REPORT_FAILED",
            message: "Sign in to submit live crowd reports.",
          },
        );
        return;
      }
      setReportStatus(`Reported ${label} at ${item.name}`);
      await loadStationDetails(item);
    } catch {
      setReportError({
        code: "NETWORK_ERROR",
        message: "Could not submit crowd report.",
      });
    } finally {
      setReportSubmitting(null);
    }
  };

  const handleToggleIsochrone = async () => {
    if (!item) return;
    if (isochroneActive) {
      onIsochroneChange(null);
      setIsoError(null);
      return;
    }
    setIsoLoading(true);
    setIsoError(null);
    try {
      const res = await fetch("/api/isochrone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: item.lat,
          lng: item.lng,
          minutes: [5, 10, 15],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setIsoError(
          data?.error ?? {
            code: "ISOCHRONE_ERROR",
            message: "Unable to load 5/10/15 min walking isochrones.",
          },
        );
        return;
      }
      onIsochroneChange(data as OrsIsochroneCollection);
    } catch {
      setIsoError({
        code: "NETWORK_ERROR",
        message: "Failed to fetch walking isochrones.",
      });
    } finally {
      setIsoLoading(false);
    }
  };

  const handleAddToTrip = async () => {
    if (!item) return;
    setTripSaving(true);
    try {
      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Visit ${item.name}`,
          origin: { name: "Pune Center", lat: 18.5204, lng: 73.8567 },
          destination: {
            name: item.name,
            lat: item.lat,
            lng: item.lng,
            stationId: item.id,
          },
          modes: ["metro", "walk"],
          distanceKm: 2.5,
          durationMinutes: 18,
          estimatedFareInr: 15,
        }),
      });
      if (res.ok) {
        setTripAdded(true);
      }
    } finally {
      setTripSaving(false);
    }
  };

  const cycleSnap = (direction: "up" | "down") => {
    if (direction === "up") {
      setSnap((s) => (s === "peek" ? "half" : "full"));
    } else {
      setSnap((s) => (s === "full" ? "half" : "peek"));
    }
  };

  if (!item) return null;

  return (
    <GlassSheet
      open={Boolean(item)}
      onClose={onClose}
      snap={snap}
      title={item.name}
      description={
        item.line
          ? `${item.category.toUpperCase()} · ${item.line} line`
          : item.address || item.category.toUpperCase()
      }
    >
      {/* 3-snap drag/tap control bar */}
      <div
        onTouchStart={(e) => {
          touchStartYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          const startY = touchStartYRef.current;
          const endY = e.changedTouches[0]?.clientY;
          if (startY !== null && endY !== undefined) {
            const delta = endY - startY;
            if (delta < -35) cycleSnap("up");
            else if (delta > 35) cycleSnap("down");
          }
          touchStartYRef.current = null;
        }}
        className="mb-3 flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5">
          {(["peek", "half", "full"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSnap(s)}
              className={`min-h-[34px] rounded-[var(--radius-pill)] px-3 text-[12px] font-semibold capitalize transition-colors ${
                snap === s
                  ? "bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
                  : "liquid-glass text-[var(--ink-muted)]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/8 px-2.5 py-1 text-[12px] font-medium text-[var(--ink-muted)]">
          <Accessibility className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Wheelchair: {item.wheelchair}
        </span>
      </div>

      {/* Primary Actions */}
      <div className="mb-4 grid grid-cols-2 gap-2.5">
        <Link
          href={`/saathi?stationId=${encodeURIComponent(item.id)}&stationName=${encodeURIComponent(item.name)}`}
          className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[28px] bg-black text-white dark:bg-white dark:text-black border border-black dark:border-white px-4 py-2 text-[14px] font-semibold transition active:scale-95"
        >
          <Mic className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          Ask Saathi
        </Link>

        <GlassButton
          variant="secondary"
          size="md"
          rounded="card"
          loading={tripSaving}
          disabled={tripAdded}
          onClick={handleAddToTrip}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />}
          className="rounded-[28px] border border-neutral-200 dark:border-neutral-800"
        >
          {tripAdded ? "Saved to Trips" : "Add to trip"}
        </GlassButton>
      </div>

      {/* 5/10/15m ORS Isochrone Toggle */}
      <div className="mb-4 space-y-2">
        <GlassButton
          variant={isochroneActive ? "primary" : "ghost"}
          size="md"
          rounded="card"
          loading={isoLoading}
          onClick={handleToggleIsochrone}
          leftIcon={<Footprints className="h-4 w-4" strokeWidth={2} aria-hidden="true" />}
          className="w-full rounded-[28px] border border-neutral-200 dark:border-neutral-800"
        >
          {isochroneActive
            ? "Hide 5 / 10 / 15m walking reach"
            : "Show 5 / 10 / 15m walking reach"}
        </GlassButton>

        {isoError && (
          <ErrorBanner
            code={isoError.code}
            message={isoError.message}
            requestId={isoError.requestId}
            title="Isochrone unavailable"
            onRetry={handleToggleIsochrone}
          />
        )}
      </div>

      {/* Crowd Meter + 1-tap Report */}
      <div className="mb-4 space-y-3 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} aria-hidden="true" />
            <h3 className="text-[15px] font-bold text-neutral-900 dark:text-neutral-100">
              Crowd Meter
            </h3>
          </div>
          {telemetryLoading ? (
            <GlassSkeleton variant="line" className="w-20" />
          ) : activeCrowd ? (
            <span className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
              {activeCrowd.label} · {activeCrowd.score}/100
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {CROWD_REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              disabled={reportSubmitting !== null}
              onClick={() => handleCrowdReport(opt.level, opt.label)}
              className="flex min-h-[38px] items-center justify-center rounded-[18px] border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2 text-[12px] font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition"
            >
              {opt.label}
            </button>
          ))}
        </div>

        {reportStatus && (
          <p className="text-[12px] font-medium text-neutral-900 dark:text-neutral-100">
            {reportStatus}
          </p>
        )}
        {reportError && (
          <ErrorBanner
            code={reportError.code}
            message={reportError.message}
            requestId={reportError.requestId}
          />
        )}
      </div>

      {/* Safety Score + Formula Toggle */}
      <div className="mb-4 space-y-2.5 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} aria-hidden="true" />
            <h3 className="text-[15px] font-bold text-neutral-900 dark:text-neutral-100">
              Safety Score
            </h3>
          </div>
          <span className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {activeSafety.label} · {activeSafety.score}/100
          </span>
        </div>

        <button
          type="button"
          onClick={() => setFormulaOpen((o) => !o)}
          aria-expanded={formulaOpen}
          className="flex min-h-[38px] w-full items-center justify-between rounded-[20px] bg-neutral-200/50 dark:bg-neutral-700/50 px-3 py-1.5 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Safety score formula &amp; breakdown
          </span>
          {formulaOpen ? (
            <ChevronUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
        </button>

        {formulaOpen && (
          <div className="space-y-1.5 pt-1">
            {activeSafety.breakdown.map((row) => (
              <div
                key={row.key}
                className="flex items-start justify-between gap-2 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900 dark:text-neutral-100">{row.label}</p>
                  <p className="text-neutral-500 dark:text-neutral-400">{row.reason}</p>
                </div>
                <span className="shrink-0 font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {row.delta > 0 ? `+${row.delta}` : row.delta}
                </span>
              </div>
            ))}
            <p className="pt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              {activeSafety.disclaimer}
            </p>
          </div>
        )}
      </div>

      {/* Nearest Hospital & Police */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60 p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
            <Building2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} aria-hidden="true" />
            Nearest Hospital
          </div>
          {nearestHospital ? (
            <div className="mt-2 space-y-1">
              <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                {nearestHospital.name}
              </p>
              <p className="text-[12px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                {nearestHospital.distanceMeters} m · {nearestHospital.walkingMinutes} min walk
              </p>
              {nearestHospital.phone && (
                <a
                  href={`tel:${nearestHospital.phone}`}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 underline mt-1"
                >
                  <Phone className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  {nearestHospital.phone}
                </a>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-neutral-500 dark:text-neutral-400">
              No hospital data nearby.
            </p>
          )}
        </div>

        <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60 p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
            <ShieldAlert className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} aria-hidden="true" />
            Nearest Police
          </div>
          {nearestPolice ? (
            <div className="mt-2 space-y-1">
              <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                {nearestPolice.name}
              </p>
              <p className="text-[12px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                {nearestPolice.distanceMeters} m · {nearestPolice.walkingMinutes} min walk
              </p>
              {nearestPolice.phone && (
                <a
                  href={`tel:${nearestPolice.phone}`}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 underline mt-1"
                >
                  <Phone className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  {nearestPolice.phone}
                </a>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-neutral-500 dark:text-neutral-400">
              Call 112 in an emergency.
            </p>
          )}
        </div>
      </div>

      {/* Walking-time nearby POIs */}
      <section aria-label="Nearby places within walking distance">
        <h3 className="mb-2 text-[14px] font-semibold text-[var(--ink-primary)]">
          Walking-time nearby POIs
        </h3>
        {nearbyLoading ? (
          <GlassSkeleton variant="card" lines={2} label="Loading nearby POIs" />
        ) : nearbyPois.length === 0 ? (
          <p className="text-[13px] text-[var(--ink-muted)]">
            No nearby POIs within 1.2 km.
          </p>
        ) : (
          <ul className="space-y-2">
            {nearbyPois.map((poi) => (
              <li
                key={poi.id}
                className="flex items-center justify-between gap-3 rounded-[24px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/50 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                    {poi.name}
                  </p>
                  <p className="text-[12px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                    {poi.category}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                  {poi.walkingMinutes ?? 1} min
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </GlassSheet>
  );
}
