"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CalendarRange,
  Clock,
  CloudRain,
  Compass,
  Droplets,
  Hotel,
  Landmark,
  MapPin,
  Navigation,
  Shield,
  Sparkles,
  Sun,
  TrainFront,
  User,
  Wind,
} from "lucide-react";
import {
  ErrorBanner,
  GlassButton,
  GlassSheet,
  GlassSkeleton,
} from "@/components/glass";
import { computeCrowdScore, type CrowdLabel } from "@/lib/crowd";
import type { PuneMobilityItem } from "@/lib/data/puneData";
import { getFirebaseAuth } from "@/lib/firebase/client";

const PUNE_CENTER = { lat: 18.5204, lng: 73.8567 };

interface ProfileSummary {
  uid: string;
  romiId: string;
  firstName: string;
  fullName?: string;
  email?: string;
  designation?: string;
  workplace?: string;
  preferredLanguage?: "en" | "hi" | "mr";
  homeStation?: string | null;
}

interface WeatherResponse {
  location: { city: string; lat: number; lng: number };
  weather: {
    temperatureC: number;
    apparentTemperatureC: number;
    humidityPercent: number | null;
    precipitationMm: number;
    windSpeedKmh: number | null;
    condition: string;
    category: "clear" | "cloudy" | "fog" | "rain" | "storm";
    observedAt: string;
  };
  airQuality: {
    available: boolean;
    locationName?: string;
    pm25?: number;
    aqiCategory?: string;
  };
  advisories: {
    rain: boolean;
    heat: boolean;
  };
}

interface ApiErrorState {
  code: string;
  message: string;
  requestId?: string;
}

const QUICK_ACTIONS = [
  {
    label: "Nearest Metro",
    description: "Rapid lines & interchanges",
    href: "/explore?category=metro&nearest=1",
    icon: TrainFront,
  },
  {
    label: "Emergency Care",
    description: "Hospitals & trauma centers",
    href: "/explore?category=hospital&nearest=1",
    icon: Building2,
  },
  {
    label: "Police Stations",
    description: "Chowkis & safety posts",
    href: "/explore?category=police&nearest=1",
    icon: Shield,
  },
  {
    label: "Stay Near Me",
    description: "Hotels & transit stays",
    href: "/explore?category=stay&nearest=1",
    icon: Hotel,
  },
  {
    label: "Heritage & Culture",
    description: "Historic Pune landmarks",
    href: "/explore?category=tourist",
    icon: Landmark,
  },
  {
    label: "Saathi Plan",
    description: "Multimodal AI itinerary",
    href: "/saathi?prompt=Plan+a+day+in+Pune+by+Metro",
    icon: CalendarRange,
  },
] as const;

function crowdBadgeClass(label: CrowdLabel): string {
  switch (label) {
    case "Calm":
      return "border border-neutral-200 dark:border-neutral-800 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300";
    case "Moderate":
      return "border border-neutral-300 dark:border-neutral-700 bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-200";
    case "Busy":
      return "border border-neutral-700 dark:border-neutral-300 bg-neutral-800 text-neutral-100 dark:bg-neutral-200 dark:text-neutral-900";
    case "Packed":
      return "border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black font-semibold";
  }
}

export default function HomePage() {
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(PUNE_CENTER);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<ApiErrorState | null>(null);

  const [nearbyPlaces, setNearbyPlaces] = useState<PuneMobilityItem[]>([]);
  const [placesLoading, setPlacesLoading] = useState(true);
  const [placesError, setPlacesError] = useState<ApiErrorState | null>(null);

  const [tickerStations, setTickerStations] = useState<PuneMobilityItem[]>([]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
      },
      () => {
        // Keep Pune center when geolocation is declined or unavailable
      },
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 120_000 },
    );
  }, []);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const headers: Record<string, string> = {};
        const currentUser = getFirebaseAuth().currentUser;
        if (currentUser) {
          const token = await currentUser.getIdToken();
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch("/api/profile", {
          cache: "no-store",
          headers,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { profile?: ProfileSummary };
        if (active && data?.profile) {
          setProfile(data.profile);
        }
      } catch {
        // Non-blocking on Home if unauthenticated
      }
    };
    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const handleProfilePatch = async (patch: {
    preferredLanguage?: "en" | "hi" | "mr";
    homeStation?: string;
  }) => {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const currentUser = getFirebaseAuth().currentUser;
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers,
        body: JSON.stringify(patch),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { profile?: ProfileSummary };
      if (data?.profile) {
        setProfile(data.profile);
      }
    } catch {
      // Non-blocking quick preference update
    }
  };

  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(
        `/api/weather?lat=${coords.lat}&lng=${coords.lng}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (!res.ok) {
        setWeatherError(
          data?.error ?? {
            code: "WEATHER_FETCH_FAILED",
            message: "Unable to load live Pune weather.",
          },
        );
        return;
      }
      setWeather(data as WeatherResponse);
    } catch {
      setWeatherError({
        code: "NETWORK_ERROR",
        message: "Could not reach weather service. Check your connection.",
      });
    } finally {
      setWeatherLoading(false);
    }
  }, [coords.lat, coords.lng]);

  const loadNearbyPlaces = useCallback(async () => {
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const res = await fetch(
        `/api/places?categories=metro,tourist,food,hospital&lat=${coords.lat}&lng=${coords.lng}&radius=5000&limit=10`,
      );
      const data = await res.json();
      if (!res.ok) {
        setPlacesError(
          data?.error ?? {
            code: "PLACES_FETCH_FAILED",
            message: "Unable to load nearby Pune places.",
          },
        );
        return;
      }
      setNearbyPlaces((data.items ?? []) as PuneMobilityItem[]);
    } catch {
      setPlacesError({
        code: "NETWORK_ERROR",
        message: "Could not reach places service.",
      });
    } finally {
      setPlacesLoading(false);
    }
  }, [coords.lat, coords.lng]);

  useEffect(() => {
    void Promise.resolve().then(() => loadWeather());
  }, [loadWeather]);

  useEffect(() => {
    void Promise.resolve().then(() => loadNearbyPlaces());
  }, [loadNearbyPlaces]);

  useEffect(() => {
    let active = true;
    fetch("/api/places?categories=metro,rail&limit=10")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setTickerStations(data.items as PuneMobilityItem[]);
        }
      })
      .catch(() => {
        // Ticker degrades silently if stations fail
      });
    return () => {
      active = false;
    };
  }, []);

  const [renderNow] = useState(() => Date.now());
  const tickerEntries = useMemo(() => {
    return tickerStations.map((st) => {
      const stationType =
        st.category === "rail" ? "rail" : st.category === "bus" ? "bus" : "metro";
      const crowd = computeCrowdScore({
        stationType,
        timestamp: renderNow,
      });
      return {
        id: st.id,
        name: st.name,
        score: crowd.score,
        label: crowd.label,
      };
    });
  }, [tickerStations, renderNow]);

  const firstName = profile?.firstName?.trim() || "Puneri";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-safe pb-28">
      {/* Top Header Card */}
      <header className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-black dark:bg-white animate-pulse" />
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400">
              Pune &amp; PCMC · Live Mobility
            </p>
          </div>
          <h1 className="mt-1 text-[28px] font-bold tracking-[-0.03em] text-neutral-900 dark:text-neutral-50">
            Namaskar, {firstName}
          </h1>
        </div>

        <GlassButton
          variant="secondary"
          size="md"
          rounded="card"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open profile and Romi ID drawer"
          leftIcon={<User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          rightIcon={<ArrowUpRight className="h-3.5 w-3.5 text-neutral-400" />}
          className="shrink-0 rounded-[28px] border border-neutral-200 dark:border-neutral-800 tabular-nums shadow-sm"
        >
          {profile?.romiId ? profile.romiId : "Romi Pass"}
        </GlassButton>
      </header>

      {/* Bento Grid Layout */}
      <main className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-romi-fade-up">
        {/* Bento Tile 1: Live Weather & Micro-climate (Col span 2) */}
        <section
          aria-label="Live Pune weather and atmosphere"
          className="col-span-1 md:col-span-2 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md flex flex-col justify-between"
        >
          {weatherLoading ? (
            <GlassSkeleton variant="card" lines={3} label="Loading live weather" />
          ) : weatherError ? (
            <ErrorBanner
              code={weatherError.code}
              message={weatherError.message}
              requestId={weatherError.requestId}
              title="Live weather unavailable"
              onRetry={loadWeather}
            />
          ) : weather ? (
            <div className="flex flex-col justify-between h-full gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    {weather.weather.category === "rain" ||
                    weather.weather.category === "storm" ? (
                      <CloudRain className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
                    ) : (
                      <Sun className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
                    )}
                    <h2 className="text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">
                      {weather.location.city} · {weather.weather.condition}
                    </h2>
                  </div>
                  <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
                    Feels like{" "}
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                      {weather.weather.apparentTemperatureC}°C
                    </span>
                    {weather.airQuality.available && weather.airQuality.pm25 !== undefined && (
                      <>
                        {" · "}PM2.5{" "}
                        <span className="font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                          {weather.airQuality.pm25}
                        </span>{" "}
                        ({weather.airQuality.aqiCategory})
                      </>
                    )}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-[34px] font-extrabold leading-none tracking-[-0.03em] text-neutral-900 dark:text-neutral-100 tabular-nums">
                    {weather.weather.temperatureC}°
                  </p>
                  <div className="mt-2 flex items-center justify-end gap-3 text-[12px] font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {weather.weather.humidityPercent !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Droplets className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {weather.weather.humidityPercent}%
                      </span>
                    )}
                    {weather.weather.windSpeedKmh !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Wind className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {weather.weather.windSpeedKmh} km/h
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {(weather.advisories.rain || weather.advisories.heat) && (
                <div className="rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-100/90 dark:bg-neutral-800/90 p-3 text-[12px] font-medium text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
                  <Activity className="h-4 w-4 shrink-0" strokeWidth={2} />
                  <span>
                    {weather.advisories.rain
                      ? "Precipitation recorded. Concourse access open with sheltered walkways."
                      : "Heat advisory. Hydration points active across interchange terminals."}
                  </span>
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Bento Tile 2: Transit Pass & Quick Safety (Col span 1) */}
        <section
          aria-label="Transit identity and quick safety"
          className="col-span-1 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold uppercase tracking-wider text-neutral-400">
                Transit Card
              </span>
              <Sparkles className="h-4 w-4 text-neutral-900 dark:text-neutral-100" />
            </div>
            <div className="mt-3">
              <p className="text-[20px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100 tabular-nums">
                {profile?.romiId ?? "Guest Pass"}
              </p>
              <p className="mt-1 text-[13px] text-neutral-500 dark:text-neutral-400">
                {profile?.homeStation ? `Base station: ${profile.homeStation}` : "Pune Unified Transit Identity"}
              </p>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
            <Link
              href="/safety"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
            >
              <Shield className="h-4 w-4" />
              Safety Center
            </Link>
            <Link
              href="/trips"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
            >
              <Navigation className="h-4 w-4" />
              Trips
            </Link>
          </div>
        </section>

        {/* Bento Tile 3: Station Crowd Pulse (Col span 3) */}
        {tickerEntries.length > 0 && (
          <section
            aria-label="Live station crowd pulse"
            className="col-span-1 md:col-span-2 lg:col-span-3 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-5 shadow-sm backdrop-blur-md"
          >
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
                <h2 className="text-[15px] font-bold tracking-[-0.01em] text-neutral-900 dark:text-neutral-100">
                  Station Crowd Pulse
                </h2>
              </div>
              <Link
                href="/explore"
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
              >
                <span>Live Map</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {tickerEntries.map((entry) => (
                <Link
                  key={entry.id}
                  href={`/explore?stationId=${encodeURIComponent(entry.id)}`}
                  className="flex min-h-[46px] shrink-0 items-center gap-2.5 rounded-[22px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60 px-4 py-2 transition-transform duration-[140ms] active:scale-[0.97]"
                >
                  <TrainFront className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                  <span className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                    {entry.name}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] tabular-nums ${crowdBadgeClass(
                      entry.label,
                    )}`}
                  >
                    {entry.label} · {entry.score}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Bento Tiles: 6 Quick Actions (Grid inside Bento) */}
        <section
          aria-label="Quick mobility actions"
          className="col-span-1 md:col-span-2 lg:col-span-3 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-5 shadow-sm backdrop-blur-md"
        >
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="text-[15px] font-bold tracking-[-0.01em] text-neutral-900 dark:text-neutral-100">
              Quick Actions
            </h2>
            <span className="text-[12px] font-medium text-neutral-400">
              1-Tap Transit &amp; Care
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {QUICK_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  className="flex flex-col justify-between min-h-[96px] rounded-[24px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/40 p-3.5 transition-all duration-150 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 active:scale-[0.97]"
                >
                  <div className="flex items-center justify-between">
                    <div className="p-2 rounded-[16px] bg-neutral-200/60 dark:bg-neutral-700/60 text-neutral-900 dark:text-neutral-100">
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400" />
                  </div>
                  <div>
                    <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 leading-snug">
                      {action.label}
                    </h3>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Bento Tile 4: Near You Now (Col span 3) */}
        <section
          aria-label="Transit hubs near current position"
          className="col-span-1 md:col-span-2 lg:col-span-3 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-5 shadow-sm backdrop-blur-md"
        >
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-neutral-900 dark:text-neutral-100" strokeWidth={2} />
              <h2 className="text-[15px] font-bold tracking-[-0.01em] text-neutral-900 dark:text-neutral-100">
                Near You Now
              </h2>
            </div>
            <Link
              href="/explore"
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
            >
              Explore all
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {placesLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <GlassSkeleton variant="card" lines={2} label="Loading nearby places" />
              <GlassSkeleton variant="card" lines={2} label="Loading nearby places" />
            </div>
          ) : placesError ? (
            <ErrorBanner
              code={placesError.code}
              message={placesError.message}
              requestId={placesError.requestId}
              title="Could not load nearby places"
              onRetry={loadNearbyPlaces}
            />
          ) : nearbyPlaces.length === 0 ? (
            <div className="p-4 rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/40 text-[13px] text-neutral-500">
              No transit hubs or places found within 5 km. Open Explore to browse all of Pune.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {nearbyPlaces.slice(0, 8).map((place) => (
                <Link
                  key={place.id}
                  href={`/explore?stationId=${encodeURIComponent(place.id)}`}
                  className="flex flex-col justify-between rounded-[24px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 p-4 transition-all hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 active:scale-[0.98]"
                >
                  <div className="space-y-1.5">
                    <span className="inline-block rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                      {place.category}
                    </span>
                    <h3 className="line-clamp-2 text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 leading-snug">
                      {place.name}
                    </h3>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[12px] font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" strokeWidth={1.75} />
                      {place.distanceMeters !== undefined
                        ? place.distanceMeters >= 1000
                          ? `${(place.distanceMeters / 1000).toFixed(1)} km`
                          : `${place.distanceMeters} m`
                        : "Pune"}
                    </span>
                    {place.walkingMinutes !== undefined && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {place.walkingMinutes} min
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Profile / Romi ID Drawer */}
      <GlassSheet
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={profile ? `${profile.firstName}'s Romi Pass` : "Romi Profile"}
        description="Your Pune transit identity and safety preferences"
        snap="half"
      >
        <div className="space-y-4">
          <div className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                  Romi ID
                </p>
                <p className="text-[20px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {profile?.romiId ?? "Guest Session"}
                </p>
              </div>
              <Sparkles className="h-5 w-5 text-neutral-900 dark:text-neutral-100" strokeWidth={1.75} />
            </div>
            {profile?.fullName && (
              <p className="mt-2 text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                {profile.fullName}
              </p>
            )}
            {profile?.email && (
              <p className="text-[12px] text-neutral-600 dark:text-neutral-400">
                {profile.email}
              </p>
            )}
            {(profile?.designation || profile?.workplace) && (
              <p className="mt-1 text-[12px] text-neutral-600 dark:text-neutral-300">
                {[profile.designation, profile.workplace].filter(Boolean).join(" · ")}
              </p>
            )}
            {profile?.homeStation && (
              <p className="mt-2 text-[13px] text-neutral-600 dark:text-neutral-300">
                Home station:{" "}
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {profile.homeStation}
                </span>
              </p>
            )}

            <div className="mt-4 space-y-3 border-t border-neutral-200/70 dark:border-neutral-800 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                  Preferred Language
                </span>
                <div className="flex gap-1.5">
                  {(["en", "hi", "mr"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => void handleProfilePatch({ preferredLanguage: lang })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase transition ${
                        (profile?.preferredLanguage ?? "en") === lang
                          ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                          : "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="home-station-select"
                  className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400"
                >
                  Home Station
                </label>
                <select
                  id="home-station-select"
                  value={profile?.homeStation ?? ""}
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleProfilePatch({ homeStation: e.target.value });
                    }
                  }}
                  className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2.5 py-1 text-[12px] font-medium text-neutral-900 dark:text-neutral-100"
                >
                  <option value="">Select station</option>
                  <option value="Shivajinagar">Shivajinagar</option>
                  <option value="Pune Junction">Pune Junction</option>
                  <option value="Deccan Gymkhana">Deccan Gymkhana</option>
                  <option value="Kothrud">Kothrud</option>
                  <option value="Hinjewadi">Hinjewadi</option>
                  <option value="Swargate">Swargate</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/safety"
              onClick={() => setDrawerOpen(false)}
              className="flex min-h-[48px] items-center justify-center rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 px-4 py-2.5 text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition"
            >
              Safety &amp; Contacts
            </Link>
            <Link
              href="/trips"
              onClick={() => setDrawerOpen(false)}
              className="flex min-h-[48px] items-center justify-center rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 px-4 py-2.5 text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition"
            >
              Saved Trips
            </Link>
          </div>
        </div>
      </GlassSheet>
    </div>
  );
}
