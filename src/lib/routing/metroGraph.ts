import type {
  MetroGraphData,
  MetroLine,
  MetroStation,
} from "@/lib/data/puneData";
import { AppError } from "@/lib/errors";

export interface MetroRouteLeg {
  lineId: string;
  lineName: string;
  color: string;
  fromStationId: string;
  fromStationName: string;
  toStationId: string;
  toStationName: string;
  stationIds: string[];
  stations: MetroStation[];
  minutes: number;
  distanceKm: number;
}

export interface MetroRouteResult {
  found: boolean;
  fromStation: MetroStation;
  toStation: MetroStation;
  totalMinutes: number;
  totalDistanceKm: number;
  interchanges: number;
  stationIds: string[];
  stations: MetroStation[];
  legs: MetroRouteLeg[];
}

interface StateNode {
  key: string;
  stationId: string;
  lineId: string;
}

interface GraphTransition {
  toKey: string;
  toStationId: string;
  toLineId: string;
  minutes: number;
  distanceKm: number;
  isTransfer: boolean;
}

function makeStateKey(stationId: string, lineId: string): string {
  return `${stationId}::${lineId}`;
}

function pureHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestMetroStation(
  graph: MetroGraphData,
  lat: number,
  lng: number,
): { station: MetroStation; distanceMeters: number } | null {
  let best: { station: MetroStation; distanceMeters: number } | null = null;
  for (const station of graph.stations) {
    const dist = pureHaversineMeters(lat, lng, station.lat, station.lng);
    if (!best || dist < best.distanceMeters) {
      best = { station, distanceMeters: dist };
    }
  }
  return best;
}

/**
 * Shortest-path Dijkstra over Pune Metro graph (`metro.json`), modeling line-state
 * transitions so interchange transfers incur `interchangeTransferMinutes`.
 */
export function findMetroRoute(
  graph: MetroGraphData,
  fromStationId: string,
  toStationId: string,
): MetroRouteResult {
  const stationMap = new Map<string, MetroStation>();
  for (const station of graph.stations) {
    stationMap.set(station.id, station);
  }

  const lineMap = new Map<string, MetroLine>();
  for (const line of graph.lines) {
    lineMap.set(line.id, line);
  }

  const fromStation = stationMap.get(fromStationId);
  if (!fromStation) {
    throw new AppError(
      "STATION_NOT_FOUND",
      404,
      `Origin metro station "${fromStationId}" was not found`,
    );
  }

  const toStation = stationMap.get(toStationId);
  if (!toStation) {
    throw new AppError(
      "STATION_NOT_FOUND",
      404,
      `Destination metro station "${toStationId}" was not found`,
    );
  }

  if (fromStationId === toStationId) {
    return {
      found: true,
      fromStation,
      toStation,
      totalMinutes: 0,
      totalDistanceKm: 0,
      interchanges: 0,
      stationIds: [fromStation.id],
      stations: [fromStation],
      legs: [],
    };
  }

  const transferMinutes =
    typeof graph.interchangeTransferMinutes === "number" &&
    graph.interchangeTransferMinutes >= 0
      ? graph.interchangeTransferMinutes
      : 4;

  const adjacency = new Map<string, GraphTransition[]>();
  const stateNodes = new Map<string, StateNode>();

  const ensureState = (stationId: string, lineId: string): string => {
    const key = makeStateKey(stationId, lineId);
    if (!stateNodes.has(key)) {
      stateNodes.set(key, { key, stationId, lineId });
      adjacency.set(key, []);
    }
    return key;
  };

  for (const station of graph.stations) {
    const lines = station.lines.length > 0 ? station.lines : [station.line];
    for (const lineId of lines) {
      ensureState(station.id, lineId);
    }
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = 0; j < lines.length; j += 1) {
        if (i === j) continue;
        const fromKey = ensureState(station.id, lines[i]!);
        const toKey = ensureState(station.id, lines[j]!);
        adjacency.get(fromKey)!.push({
          toKey,
          toStationId: station.id,
          toLineId: lines[j]!,
          minutes: transferMinutes,
          distanceKm: 0,
          isTransfer: true,
        });
      }
    }
  }

  for (const edge of graph.edges) {
    const kFrom = ensureState(edge.from, edge.line);
    const kTo = ensureState(edge.to, edge.line);
    adjacency.get(kFrom)!.push({
      toKey: kTo,
      toStationId: edge.to,
      toLineId: edge.line,
      minutes: edge.minutes,
      distanceKm: edge.distanceKm,
      isTransfer: false,
    });
    adjacency.get(kTo)!.push({
      toKey: kFrom,
      toStationId: edge.from,
      toLineId: edge.line,
      minutes: edge.minutes,
      distanceKm: edge.distanceKm,
      isTransfer: false,
    });
  }

  const dist = new Map<string, number>();
  const prev = new Map<
    string,
    { prevKey: string; transition: GraphTransition } | null
  >();
  const visited = new Set<string>();

  const startLines =
    fromStation.lines.length > 0 ? fromStation.lines : [fromStation.line];
  for (const lineId of startLines) {
    const key = makeStateKey(fromStation.id, lineId);
    dist.set(key, 0);
    prev.set(key, null);
  }

  // Graph has ~32 stations (~34 states); straightforward min-extract is fast and deterministic.
  while (true) {
    let currentKey: string | null = null;
    let currentDist = Infinity;

    for (const [key, d] of dist.entries()) {
      if (!visited.has(key) && d < currentDist) {
        currentDist = d;
        currentKey = key;
      }
    }

    if (!currentKey || currentDist === Infinity) {
      break;
    }

    visited.add(currentKey);
    const currentNode = stateNodes.get(currentKey);
    if (currentNode && currentNode.stationId === toStation.id) {
      break;
    }

    const edges = adjacency.get(currentKey) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.toKey)) continue;
      const candidate = currentDist + edge.minutes;
      const existing = dist.get(edge.toKey) ?? Infinity;
      if (candidate < existing) {
        dist.set(edge.toKey, candidate);
        prev.set(edge.toKey, { prevKey: currentKey, transition: edge });
      }
    }
  }

  const targetLines =
    toStation.lines.length > 0 ? toStation.lines : [toStation.line];
  let bestTargetKey: string | null = null;
  let bestTargetMinutes = Infinity;

  for (const lineId of targetLines) {
    const key = makeStateKey(toStation.id, lineId);
    const d = dist.get(key) ?? Infinity;
    if (d < bestTargetMinutes) {
      bestTargetMinutes = d;
      bestTargetKey = key;
    }
  }

  if (!bestTargetKey || bestTargetMinutes === Infinity) {
    return {
      found: false,
      fromStation,
      toStation,
      totalMinutes: 0,
      totalDistanceKm: 0,
      interchanges: 0,
      stationIds: [],
      stations: [],
      legs: [],
    };
  }

  // Reconstruct steps
  const steps: Array<{
    fromStationId: string;
    toStationId: string;
    lineId: string;
    minutes: number;
    distanceKm: number;
    isTransfer: boolean;
  }> = [];

  let cursor: string | null = bestTargetKey;
  while (cursor) {
    const entry = prev.get(cursor);
    if (!entry) break;
    const prevNode = stateNodes.get(entry.prevKey)!;
    steps.push({
      fromStationId: prevNode.stationId,
      toStationId: entry.transition.toStationId,
      lineId: entry.transition.toLineId,
      minutes: entry.transition.minutes,
      distanceKm: entry.transition.distanceKm,
      isTransfer: entry.transition.isTransfer,
    });
    cursor = entry.prevKey;
  }
  steps.reverse();

  // Group non-transfer edges by consecutive lineId into MetroRouteLegs
  const legs: MetroRouteLeg[] = [];
  let totalDistanceKm = 0;

  for (const step of steps) {
    if (step.isTransfer) {
      continue;
    }
    totalDistanceKm += step.distanceKm;

    const lastLeg = legs[legs.length - 1];
    const lineInfo = lineMap.get(step.lineId);
    const lineName = lineInfo?.name ?? step.lineId;
    const color = lineInfo?.color ?? "#7B2CBF";
    const stepToStation = stationMap.get(step.toStationId)!;

    if (lastLeg && lastLeg.lineId === step.lineId) {
      lastLeg.stationIds.push(step.toStationId);
      lastLeg.stations.push(stepToStation);
      lastLeg.toStationId = step.toStationId;
      lastLeg.toStationName = stepToStation.name;
      lastLeg.minutes += step.minutes;
      lastLeg.distanceKm = Number(
        (lastLeg.distanceKm + step.distanceKm).toFixed(2),
      );
    } else {
      const stepFromStation = stationMap.get(step.fromStationId)!;
      legs.push({
        lineId: step.lineId,
        lineName,
        color,
        fromStationId: step.fromStationId,
        fromStationName: stepFromStation.name,
        toStationId: step.toStationId,
        toStationName: stepToStation.name,
        stationIds: [step.fromStationId, step.toStationId],
        stations: [stepFromStation, stepToStation],
        minutes: step.minutes,
        distanceKm: Number(step.distanceKm.toFixed(2)),
      });
    }
  }

  const orderedStationIds: string[] = [];
  for (const leg of legs) {
    for (const id of leg.stationIds) {
      if (orderedStationIds[orderedStationIds.length - 1] !== id) {
        orderedStationIds.push(id);
      }
    }
  }

  const orderedStations = orderedStationIds
    .map((id) => stationMap.get(id))
    .filter((s): s is MetroStation => Boolean(s));

  return {
    found: true,
    fromStation,
    toStation,
    totalMinutes: bestTargetMinutes,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    interchanges: Math.max(0, legs.length - 1),
    stationIds: orderedStationIds,
    stations: orderedStations,
    legs,
  };
}
