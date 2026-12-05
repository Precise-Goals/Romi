import "server-only";
import { distanceMeters, loadMetroData } from "@/lib/data/puneData";
import { AppError } from "@/lib/errors";
import { computeCo2SavedGrams } from "@/lib/repositories/trips";
import {
  findMetroRoute,
  findNearestMetroStation,
} from "@/lib/routing/metroGraph";
import {
  fetchOrsWalkingRoute,
  type LatLng,
  type OrsWalkingStep,
} from "@/lib/routing/ors";

export type RouteMode = "walk" | "metro";

export interface PlannedRouteLeg {
  mode: RouteMode;
  from: { name: string; lat: number; lng: number; stationId?: string };
  to: { name: string; lat: number; lng: number; stationId?: string };
  distanceMeters: number;
  durationMinutes: number;
  lineId?: string;
  lineName?: string;
  color?: string;
  stationIds?: string[];
  geometry: {
    type: "LineString";
    coordinates: Array<[number, number]>;
  };
  steps?: OrsWalkingStep[];
}

export interface PlannedMultimodalRoute {
  strategy: "walk_only" | "metro_multimodal";
  totalMinutes: number;
  totalDistanceKm: number;
  interchanges: number;
  estimatedFareInr: number;
  co2SavedGrams: number;
  modes: RouteMode[];
  legs: PlannedRouteLeg[];
}

export interface PlanMultimodalRouteInput {
  from: LatLng;
  to: LatLng;
  modes?: RouteMode[];
  signal?: AbortSignal;
}

const SAME_POINT_METERS = 20;
const WALK_ONLY_THRESHOLD_METERS = 1000;

function assertValidCoords(point: LatLng, label: string): void {
  if (
    !point ||
    !Number.isFinite(point.lat) ||
    !Number.isFinite(point.lng) ||
    point.lat < -90 ||
    point.lat > 90 ||
    point.lng < -180 ||
    point.lng > 180
  ) {
    throw new AppError(
      "INVALID_COORDINATES",
      400,
      `Invalid ${label} coordinates`,
    );
  }
}

function estimateMetroFareInr(stationCount: number): number {
  if (stationCount <= 1) return 0;
  // Pune Metro slab heuristic: Rs 10 minimum up to Rs 35 max
  return Math.min(
    35,
    Math.max(10, 10 + Math.floor((stationCount - 1) / 3) * 5),
  );
}

async function planDirectWalk(
  from: LatLng,
  to: LatLng,
  signal?: AbortSignal,
): Promise<PlannedMultimodalRoute> {
  const walk = await fetchOrsWalkingRoute({ from, to, signal });
  const totalDistanceKm = Number((walk.distanceMeters / 1000).toFixed(2));
  return {
    strategy: "walk_only",
    totalMinutes: walk.durationMinutes,
    totalDistanceKm,
    interchanges: 0,
    estimatedFareInr: 0,
    co2SavedGrams: computeCo2SavedGrams(totalDistanceKm, ["walk"]),
    modes: ["walk"],
    legs: [
      {
        mode: "walk",
        from: { name: "Origin", lat: from.lat, lng: from.lng },
        to: { name: "Destination", lat: to.lat, lng: to.lng },
        distanceMeters: walk.distanceMeters,
        durationMinutes: walk.durationMinutes,
        geometry: walk.geometry,
        steps: walk.steps,
      },
    ],
  };
}

/**
 * Plans a multimodal Pune route combining real ORS walking legs and Pune Metro Dijkstra.
 * Propagates `AppError("ORS_UNCONFIGURED", 503)` or `AppError("ORS_UPSTREAM_ERROR", 502)`
 * directly without synthetic route fallbacks.
 */
export async function planMultimodalRoute(
  input: PlanMultimodalRouteInput,
): Promise<PlannedMultimodalRoute> {
  assertValidCoords(input.from, "origin");
  assertValidCoords(input.to, "destination");

  const directMeters = distanceMeters(
    input.from.lat,
    input.from.lng,
    input.to.lat,
    input.to.lng,
  );

  if (directMeters < SAME_POINT_METERS) {
    return {
      strategy: "walk_only",
      totalMinutes: 0,
      totalDistanceKm: 0,
      interchanges: 0,
      estimatedFareInr: 0,
      co2SavedGrams: 0,
      modes: ["walk"],
      legs: [],
    };
  }

  const allowMetro = !input.modes || input.modes.includes("metro");
  if (!allowMetro || directMeters <= WALK_ONLY_THRESHOLD_METERS) {
    return planDirectWalk(input.from, input.to, input.signal);
  }

  const metroGraph = await loadMetroData();
  const nearestOrigin = findNearestMetroStation(
    metroGraph,
    input.from.lat,
    input.from.lng,
  );
  const nearestDest = findNearestMetroStation(
    metroGraph,
    input.to.lat,
    input.to.lng,
  );

  if (
    !nearestOrigin ||
    !nearestDest ||
    nearestOrigin.station.id === nearestDest.station.id ||
    nearestOrigin.distanceMeters + nearestDest.distanceMeters >=
      directMeters * 0.95
  ) {
    return planDirectWalk(input.from, input.to, input.signal);
  }

  const metroRoute = findMetroRoute(
    metroGraph,
    nearestOrigin.station.id,
    nearestDest.station.id,
  );
  if (!metroRoute.found || metroRoute.legs.length === 0) {
    return planDirectWalk(input.from, input.to, input.signal);
  }

  const needFirstMileWalk = nearestOrigin.distanceMeters >= SAME_POINT_METERS;
  const needLastMileWalk = nearestDest.distanceMeters >= SAME_POINT_METERS;

  const [firstMileWalk, lastMileWalk] = await Promise.all([
    needFirstMileWalk
      ? fetchOrsWalkingRoute({
          from: input.from,
          to: {
            lat: nearestOrigin.station.lat,
            lng: nearestOrigin.station.lng,
          },
          signal: input.signal,
        })
      : Promise.resolve(null),
    needLastMileWalk
      ? fetchOrsWalkingRoute({
          from: {
            lat: nearestDest.station.lat,
            lng: nearestDest.station.lng,
          },
          to: input.to,
          signal: input.signal,
        })
      : Promise.resolve(null),
  ]);

  const legs: PlannedRouteLeg[] = [];
  let totalMinutes = 0;
  let totalMeters = 0;

  if (firstMileWalk) {
    legs.push({
      mode: "walk",
      from: { name: "Origin", lat: input.from.lat, lng: input.from.lng },
      to: {
        name: nearestOrigin.station.name,
        lat: nearestOrigin.station.lat,
        lng: nearestOrigin.station.lng,
        stationId: nearestOrigin.station.id,
      },
      distanceMeters: firstMileWalk.distanceMeters,
      durationMinutes: firstMileWalk.durationMinutes,
      geometry: firstMileWalk.geometry,
      steps: firstMileWalk.steps,
    });
    totalMinutes += firstMileWalk.durationMinutes;
    totalMeters += firstMileWalk.distanceMeters;
  }

  for (const mLeg of metroRoute.legs) {
    const startSt = mLeg.stations[0]!;
    const endSt = mLeg.stations[mLeg.stations.length - 1]!;
    legs.push({
      mode: "metro",
      from: {
        name: startSt.name,
        lat: startSt.lat,
        lng: startSt.lng,
        stationId: startSt.id,
      },
      to: {
        name: endSt.name,
        lat: endSt.lat,
        lng: endSt.lng,
        stationId: endSt.id,
      },
      distanceMeters: Math.round(mLeg.distanceKm * 1000),
      durationMinutes: mLeg.minutes,
      lineId: mLeg.lineId,
      lineName: mLeg.lineName,
      color: mLeg.color,
      stationIds: mLeg.stationIds,
      geometry: {
        type: "LineString",
        coordinates: mLeg.stations.map((s) => [s.lng, s.lat]),
      },
    });
    totalMeters += Math.round(mLeg.distanceKm * 1000);
  }
  totalMinutes += metroRoute.totalMinutes;

  if (lastMileWalk) {
    legs.push({
      mode: "walk",
      from: {
        name: nearestDest.station.name,
        lat: nearestDest.station.lat,
        lng: nearestDest.station.lng,
        stationId: nearestDest.station.id,
      },
      to: { name: "Destination", lat: input.to.lat, lng: input.to.lng },
      distanceMeters: lastMileWalk.distanceMeters,
      durationMinutes: lastMileWalk.durationMinutes,
      geometry: lastMileWalk.geometry,
      steps: lastMileWalk.steps,
    });
    totalMinutes += lastMileWalk.durationMinutes;
    totalMeters += lastMileWalk.distanceMeters;
  }

  const totalDistanceKm = Number((totalMeters / 1000).toFixed(2));
  const usedModes = Array.from(new Set(legs.map((l) => l.mode)));

  return {
    strategy: "metro_multimodal",
    totalMinutes,
    totalDistanceKm,
    interchanges: metroRoute.interchanges,
    estimatedFareInr: estimateMetroFareInr(metroRoute.stationIds.length),
    co2SavedGrams: computeCo2SavedGrams(totalDistanceKm, usedModes),
    modes: usedModes,
    legs,
  };
}
