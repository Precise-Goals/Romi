"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarRange,
  CloudRain,
  Compass,
  Droplets,
  Hotel,
  Landmark,
  MapPin,
  ShieldAlert,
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
  GlassSurface,
} from "@/components/glass";
import { computeCrowdScore, type CrowdLabel } from "@/lib/crowd";
import type { PuneMobilityItem } from "@/lib/data/puneData";

const PUNE_CENTER = { lat: 18.5204, lng: 73.8567 };

interface ProfileSummary {
  uid: string;
  romiId: string;
  firstName: string;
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
    href: "/explore?category=metro&nearest=1",
    icon: TrainFront,
    accent: "text-[var(--metro-purple)]",
  },
  {
    label: "Nearest Hospital",
    href: "/explore?category=hospital&nearest=1",
    icon: Building2,
    accent: "text-[var(--danger)]",
  },
  {
    label: "Police",
    href: "/explore?category=police&nearest=1",
    icon: ShieldAlert,
    accent: "text-[var(--indigo)] dark:text-[#A5B4FC]",
  },
  {
    label: "Stay near me",
    href: "/explore?category=stay&nearest=1",
    icon: Hotel,
    accent: "text-[var(--metro-aqua)]",
  },
  {
    label: "Tourist spots",
    href: "/explore?category=tourist",
    icon: Landmark,
    accent: "text-[var(--saffron)]",
  },
  {
    label: "Plan a day",
    href: "/saathi?prompt=Plan+a+day+in+Pune+by+Metro",
    icon: CalendarRange,
    accent: "text-[var(--ok)]",
  },
] as const;

function crowdBadgeClass(label: CrowdLabel): string {
  switch (label) {
    case "Calm":
      return "bg-[var(--ok)]/16 text-[#15803D] dark:text-[#86EFAC]";
    case "Moderate":
      return "bg-[var(--metro-aqua)]/18 text-[#0E7490] dark:text-[#67E8F9]";
    case "Busy":
      return "bg-[var(--saffron)]/20 text-[#9A3412] dark:text-[#FED7AA]";
    case "Packed":
      return "bg-[var(--danger)]/18 text-[#991B1B] dark:text-[#FECACA]";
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
    fetch("/api/profile", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { profile?: ProfileSummary };
      })
      .then((data) => {
        if (active && data?.profile) {
          setProfile(data.profile);
        }
      })
      .catch(() => {
        // Non-blocking on Home if unauthenticated
      });
    return () => {
      active = false;
    };
  }, []);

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
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-safe pb-28">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 pt-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Pune &amp; PCMC · Live
          </p>
          <h1 className="truncate text-[24px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
            Namaskar, {firstName}
          </h1>
        </div>

        <GlassButton
          variant="ghost"
          size="md"
          rounded="pill"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open profile and Romi ID drawer"
          leftIcon={<User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          className="shrink-0 tabular-nums"
        >
          {profile?.romiId ? profile.romiId : "Romi ID"}
        </GlassButton>
      </header>

      {/* Live Weather & Air Quality Card */}
      <section aria-label="Live Pune weather">
        {weatherLoading ? (
          <GlassSkeleton variant="card" lines={2} label="Loading live weather" />
        ) : weatherError ? (
          <ErrorBanner
            code={weatherError.code}
            message={weatherError.message}
            requestId={weatherError.requestId}
            title="Live weather unavailable"
            onRetry={loadWeather}
          />
        ) : weather ? (
          <GlassSurface variant="elevated" className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  {weather.weather.category === "rain" ||
                  weather.weather.category === "storm" ? (
                    <CloudRain
                      className="h-5 w-5 text-[var(--metro-aqua)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <Sun
                      className="h-5 w-5 text-[var(--saffron)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {weather.location.city} · {weather.weather.condition}
                  </h2>
                </div>
                <p className="text-[13px] text-[var(--ink-muted)]">
                  Feels like{" "}
                  <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                    {weather.weather.apparentTemperatureC}°C
                  </span>
                  {weather.airQuality.available &&
                    weather.airQuality.pm25 !== undefined && (
                      <>
                        {" · "}PM2.5{" "}
                        <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                          {weather.airQuality.pm25}
                        </span>{" "}
                        ({weather.airQuality.aqiCategory})
                      </>
                    )}
                </p>
              </div>

              <div className="text-right">
                <p className="text-[28px] font-extrabold leading-none tracking-[-0.025em] text-[var(--ink-primary)] tabular-nums">
                  {weather.weather.temperatureC}°
                </p>
                <div className="mt-1.5 flex items-center justify-end gap-2.5 text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {weather.weather.humidityPercent !== null && (
                    <span className="inline-flex items-center gap-1">
                      <Droplets className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {weather.weather.humidityPercent}%
                    </span>
                  )}
                  {weather.weather.windSpeedKmh !== null && (
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {weather.weather.windSpeedKmh} km/h
                    </span>
                  )}
                </div>
              </div>
            </div>

            {(weather.advisories.rain || weather.advisories.heat) && (
              <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--saffron)]/14 px-3 py-2 text-[12px] font-medium text-[var(--ink-primary)]">
                {weather.advisories.rain
                  ? "Rain active — allow extra walking time to Metro concourses."
                  : "High heat advisory — carry water and prefer shaded Metro interchanges."}
              </p>
            )}
          </GlassSurface>
        ) : null}
      </section>

      {/* Station Crowd Marquee Ticker */}
      {tickerEntries.length > 0 && (
        <section aria-label="Live station crowd pulse">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
              Station Crowd Pulse
            </h2>
            <Link
              href="/explore"
              className="text-[12px] font-semibold text-[var(--saffron)] hover:underline"
            >
              Open map
            </Link>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            {tickerEntries.map((entry) => (
              <Link
                key={entry.id}
                href={`/explore?stationId=${encodeURIComponent(entry.id)}`}
                className="liquid-glass flex min-h-[44px] shrink-0 items-center gap-2 rounded-[var(--radius-pill)] px-3.5 py-2 transition-transform duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.97]"
              >
                <span className="text-[13px] font-medium text-[var(--ink-primary)]">
                  {entry.name}
                </span>
                <span
                  className={`rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold tabular-nums ${crowdBadgeClass(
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

      {/* 6 Quick Actions */}
      <section aria-label="Quick actions">
        <h2 className="mb-2.5 text-[18px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
          Quick actions
        </h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className="liquid-glass flex min-h-[56px] items-center gap-3 rounded-[var(--radius-card)] px-3.5 py-3 transition-[transform,background-color] duration-[140ms] ease-[var(--ease-decel)] hover:bg-[var(--glass-elevated)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saffron)]"
              >
                <Icon
                  className={`h-5 w-5 shrink-0 ${action.accent}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-[14px] font-semibold leading-tight text-[var(--ink-primary)]">
                  {action.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Near You Now */}
      <section aria-label="Near you now">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Near you now
          </h2>
          <Link
            href="/explore"
            className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-semibold text-[var(--saffron)]"
          >
            <Compass className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Explore all
          </Link>
        </div>

        {placesLoading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <GlassSurface className="p-4">
            <p className="text-[14px] text-[var(--ink-muted)]">
              No transit hubs or places found within 5 km. Open Explore to browse all of Pune.
            </p>
          </GlassSurface>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
            {nearbyPlaces.map((place) => (
              <Link
                key={place.id}
                href={`/explore?stationId=${encodeURIComponent(place.id)}`}
                className="liquid-glass flex min-w-[220px] max-w-[240px] shrink-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] p-4 transition-[transform,background-color] duration-[140ms] ease-[var(--ease-decel)] hover:bg-[var(--glass-elevated)] active:scale-[0.97]"
              >
                <div className="space-y-1">
                  <span className="inline-block rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/8 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    {place.category}
                  </span>
                  <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--ink-primary)]">
                    {place.name}
                  </h3>
                </div>

                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[var(--saffron)]" strokeWidth={1.75} aria-hidden="true" />
                    {place.distanceMeters !== undefined
                      ? place.distanceMeters >= 1000
                        ? `${(place.distanceMeters / 1000).toFixed(1)} km`
                        : `${place.distanceMeters} m`
                      : "Pune"}
                  </span>
                  {place.walkingMinutes !== undefined && (
                    <span>{place.walkingMinutes} min walk</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Profile / Romi ID Drawer */}
      <GlassSheet
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={profile ? `${profile.firstName}'s Romi Pass` : "Romi Profile"}
        description="Your Pune transit identity and safety preferences"
        snap="half"
      >
        <div className="space-y-4">
          <GlassSurface className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Romi ID
                </p>
                <p className="text-[18px] font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
                  {profile?.romiId ?? "Guest Session"}
                </p>
              </div>
              <Sparkles
                className="h-5 w-5 text-[var(--saffron)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            {profile?.homeStation && (
              <p className="mt-2 text-[13px] text-[var(--ink-muted)]">
                Home station:{" "}
                <span className="font-semibold text-[var(--ink-primary)]">
                  {profile.homeStation}
                </span>
              </p>
            )}
          </GlassSurface>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/safety"
              onClick={() => setDrawerOpen(false)}
              className="liquid-glass flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] px-3 py-2.5 text-[14px] font-semibold text-[var(--ink-primary)]"
            >
              Safety &amp; Contacts
            </Link>
            <Link
              href="/trips"
              onClick={() => setDrawerOpen(false)}
              className="liquid-glass flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] px-3 py-2.5 text-[14px] font-semibold text-[var(--ink-primary)]"
            >
              Saved Trips
            </Link>
          </div>
        </div>
      </GlassSheet>
    </div>
  );
}
