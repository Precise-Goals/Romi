import "server-only";
import { AppError, logError } from "@/lib/errors";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface OrsWalkingStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  name?: string;
}

export interface OrsWalkingRoute {
  distanceMeters: number;
  durationSeconds: number;
  durationMinutes: number;
  geometry: {
    type: "LineString";
    coordinates: Array<[number, number]>;
  };
  bbox?: [number, number, number, number];
  steps: OrsWalkingStep[];
}

export interface OrsIsochroneFeature {
  type: "Feature";
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: unknown;
  };
  properties: {
    minutes: number;
    valueSeconds: number;
    center?: [number, number];
    areaSqMeters?: number;
  };
}

export interface OrsIsochroneCollection {
  type: "FeatureCollection";
  origin: LatLng;
  minutes: number[];
  features: OrsIsochroneFeature[];
}

const ORS_BASE_URL = "https://api.openrouteservice.org/v2";
const ORS_TIMEOUT_MS = 10_000;
const ROUTE_CACHE_TTL_MS = 15 * 60 * 1000;
const ISOCHRONE_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const routeCache = new Map<string, CacheEntry<OrsWalkingRoute>>();
const isochroneCache = new Map<string, CacheEntry<OrsIsochroneCollection>>();

export function clearOrsCache(): void {
  routeCache.clear();
  isochroneCache.clear();
}

function getOrsApiKey(): string {
  const key = process.env.ORS_API_KEY?.trim();
  if (!key) {
    logError("Routing:ORS", new Error("ORS_API_KEY is not configured"));
    throw new AppError(
      "ORS_UNCONFIGURED",
      503,
      "OpenRouteService routing is unavailable because ORS_API_KEY is not configured",
    );
  }
  return key;
}

function setBoundedCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { expiresAt: Date.now() + ttlMs, value });
}

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

async function postOrsJson(
  endpoint: string,
  body: unknown,
  apiKey: string,
  externalSignal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ORS_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new AppError("ORS_UPSTREAM_ERROR", 502, "Routing request aborted");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`${ORS_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json, application/geo+json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const snippet = await res.text().catch(() => "");
      const err = new Error(
        `ORS HTTP ${res.status} on ${endpoint}: ${snippet.slice(0, 200)}`,
      );
      logError("Routing:ORS", err, { endpoint, status: res.status });
      throw new AppError(
        "ORS_UPSTREAM_ERROR",
        502,
        `OpenRouteService returned HTTP ${res.status}`,
      );
    }

    return (await res.json()) as unknown;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logError("Routing:ORS", err, { endpoint });
    throw new AppError(
      "ORS_UPSTREAM_ERROR",
      502,
      "Failed to fetch walking route data from OpenRouteService",
    );
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Queries real OpenRouteService `foot-walking` directions.
 * Throws `ORS_UNCONFIGURED` (503) if `ORS_API_KEY` is missing, or `ORS_UPSTREAM_ERROR` (502) on failure.
 */
export async function fetchOrsWalkingRoute(params: {
  from: LatLng;
  to: LatLng;
  signal?: AbortSignal;
}): Promise<OrsWalkingRoute> {
  const apiKey = getOrsApiKey();
  const cacheKey = `${params.from.lat.toFixed(5)},${params.from.lng.toFixed(5)}->${params.to.lat.toFixed(5)},${params.to.lng.toFixed(5)}`;
  const cached = getCached(routeCache, cacheKey);
  if (cached) {
    return cached;
  }

  const raw = await postOrsJson(
    "/directions/foot-walking/geojson",
    {
      coordinates: [
        [params.from.lng, params.from.lat],
        [params.to.lng, params.to.lat],
      ],
    },
    apiKey,
    params.signal,
  );

  const data = raw as {
    bbox?: [number, number, number, number];
    features?: Array<{
      geometry?: {
        type?: string;
        coordinates?: Array<[number, number]>;
      };
      properties?: {
        summary?: {
          distance?: number;
          duration?: number;
        };
        segments?: Array<{
          steps?: Array<{
            instruction?: string;
            distance?: number;
            duration?: number;
            name?: string;
          }>;
        }>;
      };
    }>;
  };

  const feature = data?.features?.[0];
  const coords = feature?.geometry?.coordinates;
  const summary = feature?.properties?.summary;

  if (
    feature?.geometry?.type !== "LineString" ||
    !Array.isArray(coords) ||
    coords.length < 2 ||
    typeof summary?.distance !== "number" ||
    typeof summary?.duration !== "number"
  ) {
    logError(
      "Routing:ORS",
      new Error("Unexpected ORS directions response payload"),
    );
    throw new AppError(
      "ORS_UPSTREAM_ERROR",
      502,
      "OpenRouteService returned an invalid route payload",
    );
  }

  const rawSteps = feature.properties?.segments?.[0]?.steps ?? [];
  const steps: OrsWalkingStep[] = rawSteps
    .filter((s) => typeof s.instruction === "string")
    .map((s) => ({
      instruction: s.instruction!,
      distanceMeters: Math.round(s.distance ?? 0),
      durationSeconds: Math.round(s.duration ?? 0),
      ...(s.name ? { name: s.name } : {}),
    }));

  const route: OrsWalkingRoute = {
    distanceMeters: Math.round(summary.distance),
    durationSeconds: Math.round(summary.duration),
    durationMinutes: Math.max(1, Math.round(summary.duration / 60)),
    geometry: {
      type: "LineString",
      coordinates: coords,
    },
    ...(Array.isArray(data.bbox) && data.bbox.length === 4
      ? { bbox: data.bbox }
      : {}),
    steps,
  };

  setBoundedCache(routeCache, cacheKey, route, ROUTE_CACHE_TTL_MS);
  return route;
}

/**
 * Queries real OpenRouteService `foot-walking` isochrone polygons (5/10/15 min).
 * Throws `ORS_UNCONFIGURED` (503) if `ORS_API_KEY` is missing, or `ORS_UPSTREAM_ERROR` (502) on failure.
 */
export async function fetchOrsIsochrone(params: {
  origin: LatLng;
  minutes?: number[];
  signal?: AbortSignal;
}): Promise<OrsIsochroneCollection> {
  const apiKey = getOrsApiKey();
  const normalizedMinutes = Array.from(
    new Set(
      (params.minutes && params.minutes.length > 0
        ? params.minutes
        : [5, 10, 15]
      )
        .map((m) => Math.round(m))
        .filter((m) => Number.isFinite(m) && m >= 1 && m <= 60),
    ),
  ).sort((a, b) => a - b);

  if (normalizedMinutes.length === 0) {
    throw new AppError(
      "INVALID_ISOCHRONE_RANGE",
      400,
      "Isochrone minutes must be between 1 and 60",
    );
  }

  const cacheKey = `${params.origin.lat.toFixed(5)},${params.origin.lng.toFixed(5)}:${normalizedMinutes.join(",")}`;
  const cached = getCached(isochroneCache, cacheKey);
  if (cached) {
    return cached;
  }

  const raw = await postOrsJson(
    "/isochrones/foot-walking",
    {
      locations: [[params.origin.lng, params.origin.lat]],
      range: normalizedMinutes.map((m) => m * 60),
      range_type: "time",
      attributes: ["area"],
    },
    apiKey,
    params.signal,
  );

  const data = raw as {
    type?: string;
    features?: Array<{
      type?: string;
      geometry?: {
        type?: string;
        coordinates?: unknown;
      };
      properties?: {
        value?: number;
        center?: [number, number];
        area?: number;
      };
    }>;
  };

  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    logError(
      "Routing:ORS",
      new Error("Unexpected ORS isochrones response payload"),
    );
    throw new AppError(
      "ORS_UPSTREAM_ERROR",
      502,
      "OpenRouteService returned an invalid isochrone payload",
    );
  }

  const features: OrsIsochroneFeature[] = data.features
    .filter(
      (f) =>
        f.geometry &&
        (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"),
    )
    .map((f) => {
      const valueSeconds = Number(f.properties?.value ?? 0);
      return {
        type: "Feature",
        geometry: {
          type: f.geometry!.type as "Polygon" | "MultiPolygon",
          coordinates: f.geometry!.coordinates,
        },
        properties: {
          minutes: Math.max(1, Math.round(valueSeconds / 60)),
          valueSeconds,
          ...(f.properties?.center ? { center: f.properties.center } : {}),
          ...(typeof f.properties?.area === "number"
            ? { areaSqMeters: Math.round(f.properties.area) }
            : {}),
        },
      };
    });

  if (features.length === 0) {
    logError("Routing:ORS", new Error("ORS returned zero isochrone features"));
    throw new AppError(
      "ORS_UPSTREAM_ERROR",
      502,
      "OpenRouteService returned zero isochrone polygons",
    );
  }

  const collection: OrsIsochroneCollection = {
    type: "FeatureCollection",
    origin: params.origin,
    minutes: normalizedMinutes,
    features,
  };

  setBoundedCache(isochroneCache, cacheKey, collection, ISOCHRONE_CACHE_TTL_MS);
  return collection;
}
