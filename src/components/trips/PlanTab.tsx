"use client";

import { useCallback, useState } from "react";
import {
  ArrowRight,
  Clock,
  Footprints,
  Leaf,
  LocateFixed,
  MapPin,
  Plus,
  Route as RouteIcon,
  Search,
  TrainFront,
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
import type { TripRecord } from "@/lib/repositories/trips";

export interface PlaceCandidate {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address?: string | null;
  line?: string | null;
}

export interface PlannedRouteLegClient {
  mode: "walk" | "metro";
  from: { name: string; lat: number; lng: number; stationId?: string };
  to: { name: string; lat: number; lng: number; stationId?: string };
  distanceMeters: number;
  durationMinutes: number;
  lineName?: string;
  stationIds?: string[];
}

export interface PlannedRouteClient {
  strategy: "walk_only" | "metro_multimodal";
  totalMinutes: number;
  totalDistanceKm: number;
  interchanges: number;
  estimatedFareInr: number;
  co2SavedGrams: number;
  modes: Array<"walk" | "metro">;
  legs: PlannedRouteLegClient[];
}

export interface PlanTabProps {
  onTripStarted: (trip: TripRecord) => void;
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

export function PlanTab({ onTripStarted }: PlanTabProps) {
  const [originQuery, setOriginQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [origin, setOrigin] = useState<PlaceCandidate | null>(null);
  const [destination, setDestination] = useState<PlaceCandidate | null>(null);
  const [originResults, setOriginResults] = useState<PlaceCandidate[]>([]);
  const [destResults, setDestResults] = useState<PlaceCandidate[]>([]);
  const [searchingField, setSearchingField] = useState<
    "origin" | "destination" | "stop" | null
  >(null);

  const [stopQuery, setStopQuery] = useState("");
  const [stopResults, setStopResults] = useState<PlaceCandidate[]>([]);
  const [plannedStops, setPlannedStops] = useState<PlaceCandidate[]>([]);

  const [preferMetro, setPreferMetro] = useState(true);
  const [planning, setPlanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [route, setRoute] = useState<PlannedRouteClient | null>(null);
  const [error, setError] = useState<UiError | null>(null);

  const searchPlaces = useCallback(
    async (query: string, target: "origin" | "destination" | "stop") => {
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        if (target === "origin") setOriginResults([]);
        else if (target === "destination") setDestResults([]);
        else setStopResults([]);
        return;
      }

      setSearchingField(target);
      setError(null);
      try {
        const res = await fetch(
          `/api/places?q=${encodeURIComponent(trimmed)}&limit=6`,
          { cache: "no-store" },
        );
        const data = (await res.json().catch(() => ({}))) as {
          items?: PlaceCandidate[];
          places?: PlaceCandidate[];
          error?: { code?: string; message?: string; requestId?: string };
        };

        if (!res.ok) {
          setError({
            code: data.error?.code ?? `HTTP_${res.status}`,
            message:
              data.error?.message ??
              "Could not search Pune stations and places.",
            requestId: data.error?.requestId,
          });
          return;
        }

        const list = data.items ?? data.places ?? [];
        if (target === "origin") setOriginResults(list);
        else if (target === "destination") setDestResults(list);
        else setStopResults(list);
      } catch (err) {
        console.error("[Romi:PlanTab:Places]", err);
        setError({
          code: "PLACES_FETCH_FAILED",
          message: "Unable to reach Pune places search. Please retry.",
        });
      } finally {
        setSearchingField(null);
      }
    },
    [],
  );

  const useCurrentLocationAsOrigin = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError({
        code: "GEOLOCATION_UNSUPPORTED",
        message: "Location services are not supported in this browser.",
      });
      return;
    }

    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const current: PlaceCandidate = {
          id: "current-location",
          name: "Current Location",
          category: "gps",
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setOrigin(current);
        setOriginQuery("Current Location");
        setOriginResults([]);
        setLocating(false);
      },
      (geoErr) => {
        console.error("[Romi:PlanTab:Geolocation]", geoErr.message);
        setError({
          code: "GEOLOCATION_DENIED",
          message:
            geoErr.message ||
            "Could not read your GPS position. Allow location permission or search a station.",
        });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    );
  }, []);

  const handlePlanRoute = useCallback(async () => {
    if (!origin || !destination) {
      setError({
        code: "MISSING_ENDPOINTS",
        message: "Select both an origin and a destination in Pune.",
      });
      return;
    }

    setPlanning(true);
    setError(null);
    setRoute(null);
    try {
      const modes: Array<"walk" | "metro"> = preferMetro
        ? ["walk", "metro"]
        : ["walk"];
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: { lat: origin.lat, lng: origin.lng },
          to: { lat: destination.lat, lng: destination.lng },
          modes,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        route?: PlannedRouteClient;
        error?: { code?: string; message?: string; requestId?: string };
      } & Partial<PlannedRouteClient>;

      if (!res.ok) {
        setError({
          code: data.error?.code ?? `HTTP_${res.status}`,
          message:
            data.error?.message ??
            "Route calculation failed. Please check connectivity and retry.",
          requestId: data.error?.requestId,
        });
        return;
      }

      const resolved = data.route ?? (data.legs ? (data as PlannedRouteClient) : null);
      if (!resolved) {
        setError({
          code: "INVALID_ROUTE_RESPONSE",
          message: "Route service returned an unexpected payload.",
        });
        return;
      }

      setRoute(resolved);
    } catch (err) {
      console.error("[Romi:PlanTab:Route]", err);
      setError({
        code: "ROUTE_FETCH_FAILED",
        message: "Network error while planning your Pune route.",
      });
    } finally {
      setPlanning(false);
    }
  }, [destination, origin, preferMetro]);

  const handleStartTrip = useCallback(async () => {
    if (!origin || !destination) return;

    setStarting(true);
    setError(null);
    try {
      const authHeaders = await getBearerHeaders();
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `trip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const stationsTouched = Array.from(
        new Set(
          (route?.legs ?? [])
            .flatMap((leg) => [
              leg.from.stationId,
              leg.to.stationId,
              ...(leg.stationIds ?? []),
            ])
            .filter((id): id is string => Boolean(id)),
        ),
      );

      const stops = [
        {
          id: origin.id,
          name: origin.name,
          lat: origin.lat,
          lng: origin.lng,
          category: origin.category,
        },
        ...plannedStops.map((s) => ({
          id: s.id,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          category: s.category,
        })),
        {
          id: destination.id,
          name: destination.name,
          lat: destination.lat,
          lng: destination.lng,
          category: destination.category,
        },
      ];

      const res = await fetch("/api/trips", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": idempotencyKey,
          ...authHeaders,
        },
        body: JSON.stringify({
          title: `${origin.name} → ${destination.name}`,
          modes: route?.modes ?? (preferMetro ? ["walk", "metro"] : ["walk"]),
          stationsTouched,
          plannedStops: stops,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        trip?: TripRecord;
        error?: { code?: string; message?: string; requestId?: string };
      };

      if (!res.ok || !data.trip) {
        setError({
          code: data.error?.code ?? `HTTP_${res.status}`,
          message:
            data.error?.message ??
            "Could not start trip. Please sign in and retry.",
          requestId: data.error?.requestId,
        });
        return;
      }

      onTripStarted(data.trip);
    } catch (err) {
      console.error("[Romi:PlanTab:StartTrip]", err);
      setError({
        code: "START_TRIP_FAILED",
        message: "Failed to start trip. Check your connection and retry.",
      });
    } finally {
      setStarting(false);
    }
  }, [destination, onTripStarted, origin, plannedStops, preferMetro, route]);

  return (
    <div className="space-y-4">
      <OfflineBanner message="You are offline. Live route planning requires connectivity, while cached Metro maps remain available." />

      {error && (
        <ErrorBanner
          code={error.code}
          message={error.message}
          requestId={error.requestId}
          onRetry={origin && destination ? handlePlanRoute : undefined}
          retrying={planning}
        />
      )}

      <GlassSurface variant="surface" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-neutral-900 dark:text-neutral-100">
              Plan Pune Journey
            </h2>
            <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
              Station-first multimodal routing via Pune Metro &amp; walking
            </p>
          </div>
          <GlassButton
            variant="ghost"
            size="md"
            loading={locating}
            onClick={useCurrentLocationAsOrigin}
            aria-label="Use current GPS location as origin"
            leftIcon={<LocateFixed className="h-4 w-4" strokeWidth={1.75} />}
          >
            GPS
          </GlassButton>
        </div>

        {/* Origin */}
        <div className="space-y-1.5">
          <label
            htmlFor="plan-origin"
            className="block text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
          >
            Origin
          </label>
          <div className="flex gap-2">
            <input
              id="plan-origin"
              type="text"
              value={originQuery}
              onChange={(e) => {
                setOriginQuery(e.target.value);
                setOrigin(null);
              }}
              placeholder="Search Pune station or landmark..."
              className="min-h-[44px] flex-1 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3.5 text-[15px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
            />
            <GlassButton
              variant="ghost"
              size="icon"
              loading={searchingField === "origin"}
              onClick={() => searchPlaces(originQuery, "origin")}
              aria-label="Search origin"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </GlassButton>
          </div>
          {originResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Origin suggestions"
              className="mt-1 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-lg"
            >
              {originResults.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOrigin(place);
                      setOriginQuery(place.name);
                      setOriginResults([]);
                    }}
                    className="flex w-full min-h-[44px] items-center justify-between px-3.5 py-2 text-left text-[14px] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                  >
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {place.name}
                    </span>
                    <span className="text-[12px] font-medium uppercase text-neutral-500 dark:text-neutral-400">
                      {place.category}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Destination */}
        <div className="space-y-1.5">
          <label
            htmlFor="plan-dest"
            className="block text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
          >
            Destination
          </label>
          <div className="flex gap-2">
            <input
              id="plan-dest"
              type="text"
              value={destQuery}
              onChange={(e) => {
                setDestQuery(e.target.value);
                setDestination(null);
              }}
              placeholder="Where in Pune are you headed?"
              className="min-h-[44px] flex-1 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3.5 text-[15px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
            />
            <GlassButton
              variant="ghost"
              size="icon"
              loading={searchingField === "destination"}
              onClick={() => searchPlaces(destQuery, "destination")}
              aria-label="Search destination"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </GlassButton>
          </div>
          {destResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Destination suggestions"
              className="mt-1 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-lg"
            >
              {destResults.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setDestination(place);
                      setDestQuery(place.name);
                      setDestResults([]);
                    }}
                    className="flex w-full min-h-[44px] items-center justify-between px-3.5 py-2 text-left text-[14px] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                  >
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {place.name}
                    </span>
                    <span className="text-[12px] font-medium uppercase text-neutral-500 dark:text-neutral-400">
                      {place.category}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Optional Intermediate Stop */}
        <div className="space-y-1.5">
          <label
            htmlFor="plan-stop"
            className="block text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
          >
            Add Stop (Optional)
          </label>
          <div className="flex gap-2">
            <input
              id="plan-stop"
              type="text"
              value={stopQuery}
              onChange={(e) => setStopQuery(e.target.value)}
              placeholder="Add café, pharmacy, or station stop..."
              className="min-h-[44px] flex-1 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 px-3.5 text-[15px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
            />
            <GlassButton
              variant="ghost"
              size="icon"
              loading={searchingField === "stop"}
              onClick={() => searchPlaces(stopQuery, "stop")}
              aria-label="Search intermediate stop"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </GlassButton>
          </div>
          {stopResults.length > 0 && (
            <ul className="mt-1 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-lg">
              {stopResults.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPlannedStops((prev) =>
                        prev.some((p) => p.id === place.id)
                          ? prev
                          : [...prev, place],
                      );
                      setStopQuery("");
                      setStopResults([]);
                    }}
                    className="flex w-full min-h-[44px] items-center justify-between px-3.5 py-2 text-left text-[14px] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                  >
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {place.name}
                    </span>
                    <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
                      Add
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {plannedStops.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {plannedStops.map((stop) => (
                <span
                  key={stop.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 px-3 py-1 text-[12px] font-medium text-neutral-900 dark:text-neutral-100"
                >
                  <MapPin className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                  {stop.name}
                  <button
                    type="button"
                    aria-label={`Remove ${stop.name}`}
                    onClick={() =>
                      setPlannedStops((prev) =>
                        prev.filter((item) => item.id !== stop.id),
                      )
                    }
                    className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Mode preference */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            role="switch"
            aria-checked={preferMetro}
            onClick={() => setPreferMetro((v) => !v)}
            className="flex min-h-[44px] items-center gap-2.5 rounded-2xl px-2 text-[14px] font-medium text-neutral-900 dark:text-neutral-100"
          >
            <span
              className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${
                preferMetro ? "bg-black dark:bg-white" : "bg-neutral-200 dark:bg-neutral-700"
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full transition-transform ${
                  preferMetro
                    ? "translate-x-5 bg-white dark:bg-black"
                    : "translate-x-0 bg-white dark:bg-neutral-400"
                }`}
              />
            </span>
            Prefer Pune Metro + Walk
          </button>

          <GlassButton
            variant="primary"
            size="md"
            loading={planning}
            disabled={!origin || !destination}
            onClick={handlePlanRoute}
            leftIcon={<RouteIcon className="h-4 w-4" strokeWidth={1.75} />}
          >
            Plan Route
          </GlassButton>
        </div>
      </GlassSurface>

      {planning && <GlassSkeleton variant="card" lines={4} label="Planning route" />}

      {!planning && !route && !error && (
        <GlassSurface variant="surface" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-6 text-center space-y-1.5">
          <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
            Ready when you are
          </p>
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
            Pick an origin and destination (e.g., Shivajinagar to Vanaz) to see
            Metro interchanges, walking legs, and CO₂ savings.
          </p>
        </GlassSurface>
      )}

      {route && (
        <GlassSurface variant="elevated" className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {route.strategy === "metro_multimodal"
                  ? "Metro + Walk Itinerary"
                  : "Direct Walk"}
              </p>
              <h3 className="text-[20px] font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {route.totalMinutes} min · {route.totalDistanceKm.toFixed(2)} km
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {route.estimatedFareInr > 0 && (
                <span className="rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-3 py-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  ₹{route.estimatedFareInr}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-3 py-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                <Leaf className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
                {route.co2SavedGrams} g CO₂ saved
              </span>
            </div>
          </div>

          <ol className="space-y-2.5">
            {route.legs.map((leg, idx) => (
              <li
                key={`${leg.mode}-${idx}`}
                className="flex items-start gap-3 rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 p-3.5"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
                >
                  {leg.mode === "metro" ? (
                    <TrainFront className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Footprints className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                      {leg.from.name} → {leg.to.name}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                      <Clock className="h-3.5 w-3.5" />
                      {leg.durationMinutes} min
                    </span>
                  </div>
                  <p className="text-[12px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {leg.mode === "metro"
                      ? `${leg.lineName ?? "Pune Metro"} · ${leg.stationIds?.length ?? 0} stops`
                      : `Walk ${(leg.distanceMeters / 1000).toFixed(2)} km`}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <GlassButton
            variant="primary"
            size="lg"
            loading={starting}
            onClick={handleStartTrip}
            className="w-full"
            rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.75} />}
          >
            Confirm &amp; Start Live Trip
          </GlassButton>
        </GlassSurface>
      )}
    </div>
  );
}
