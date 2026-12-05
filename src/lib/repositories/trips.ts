import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { AppError } from "@/lib/errors";
import { distanceMeters } from "@/lib/data/puneData";
import { withIdempotency } from "@/lib/repositories/users";

export const CAR_CO2_BASELINE_G_PER_KM = 120;

const MODE_EMISSIONS_G_PER_KM: Record<string, number> = {
  walk: 0,
  walking: 0,
  foot: 0,
  "foot-walking": 0,
  cycle: 0,
  bicycle: 0,
  metro: 30,
  subway: 30,
  rail: 30,
  train: 30,
  bus: 55,
  pmpml: 55,
  auto: 85,
  rickshaw: 85,
  cab: 120,
  car: 120,
  taxi: 120,
};

export interface TripPointRecord {
  id: string;
  lat: number;
  lng: number;
  ts: string;
}

export interface TripRecord {
  id: string;
  userId: string;
  title: string;
  status: "active" | "completed" | "cancelled";
  modes: string[];
  stationsTouched: string[];
  plannedStops: Array<{
    id?: string;
    name: string;
    lat?: number;
    lng?: number;
    category?: string;
  }>;
  startedAt: string;
  endedAt: string | null;
  distanceKm: number;
  durationMinutes: number;
  co2SavedGrams: number;
  pointCount: number;
  lastLocation?: {
    lat: number;
    lng: number;
    ts: string;
  };
}

export interface StartTripInput {
  uid: string;
  title: string;
  modes?: string[];
  stationsTouched?: string[];
  plannedStops?: TripRecord["plannedStops"];
  idempotencyKey?: string | null;
}

export interface AppendTripPointInput {
  uid: string;
  tripId: string;
  lat: number;
  lng: number;
  ts?: string;
}

export interface EndTripInput {
  uid: string;
  tripId: string;
  modes?: string[];
  stationsTouched?: string[];
  fallbackDistanceKm?: number;
  idempotencyKey?: string | null;
}

/**
 * Computes CO2 saved in grams against a 120 g/km private passenger car baseline.
 */
export function computeCo2SavedGrams(
  distanceKm: number,
  modes: readonly string[],
): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return 0;
  }

  const normalizedModes = modes
    .map((m) => m.trim().toLowerCase())
    .filter((m) => m.length > 0);

  if (normalizedModes.length === 0) {
    return 0;
  }

  const totalModeEmissions = normalizedModes.reduce((sum, mode) => {
    const emission = MODE_EMISSIONS_G_PER_KM[mode] ?? 60;
    return sum + emission;
  }, 0);

  const avgEmissionPerKm = totalModeEmissions / normalizedModes.length;
  const savedPerKm = Math.max(0, CAR_CO2_BASELINE_G_PER_KM - avgEmissionPerKm);
  return Math.max(0, Math.round(distanceKm * savedPerKm));
}

export async function startTrip(input: StartTripInput): Promise<TripRecord> {
  return withIdempotency(
    input.uid,
    input.idempotencyKey,
    "POST:/api/trips",
    async () => {
      const db = getAdminDb();
      const docRef = db.collection("trips").doc();
      const startedAt = new Date().toISOString();

      const record: TripRecord = {
        id: docRef.id,
        userId: input.uid,
        title: input.title.trim(),
        status: "active",
        modes:
          input.modes && input.modes.length > 0
            ? input.modes
            : ["walk", "metro"],
        stationsTouched: input.stationsTouched ?? [],
        plannedStops: input.plannedStops ?? [],
        startedAt,
        endedAt: null,
        distanceKm: 0,
        durationMinutes: 0,
        co2SavedGrams: 0,
        pointCount: 0,
      };

      await docRef.set(record);
      return record;
    },
  );
}

export async function appendTripPoint(
  input: AppendTripPointInput,
): Promise<TripPointRecord> {
  const db = getAdminDb();
  const tripRef = db.collection("trips").doc(input.tripId);
  const tripSnap = await tripRef.get();

  if (!tripSnap.exists) {
    throw new AppError("TRIP_NOT_FOUND", 404, "Trip not found");
  }

  const tripData = tripSnap.data() as TripRecord;
  if (tripData.userId !== input.uid) {
    throw new AppError("FORBIDDEN", 403, "You do not own this trip");
  }
  if (tripData.status !== "active") {
    throw new AppError(
      "TRIP_NOT_ACTIVE",
      409,
      "Cannot append GPS points to a trip that is not active",
    );
  }

  const ts = input.ts ?? new Date().toISOString();
  const pointRef = tripRef.collection("points").doc();
  const point: TripPointRecord = {
    id: pointRef.id,
    lat: input.lat,
    lng: input.lng,
    ts,
  };

  const batch = db.batch();
  batch.set(pointRef, point);
  batch.update(tripRef, {
    pointCount: (tripData.pointCount ?? 0) + 1,
    lastLocation: { lat: input.lat, lng: input.lng, ts },
  });
  await batch.commit();

  return point;
}

export async function endTrip(input: EndTripInput): Promise<TripRecord> {
  return withIdempotency(
    input.uid,
    input.idempotencyKey,
    `PATCH:/api/trips/${input.tripId}`,
    async () => {
      const db = getAdminDb();
      const tripRef = db.collection("trips").doc(input.tripId);
      const tripSnap = await tripRef.get();

      if (!tripSnap.exists) {
        throw new AppError("TRIP_NOT_FOUND", 404, "Trip not found");
      }

      const tripData = tripSnap.data() as TripRecord;
      if (tripData.userId !== input.uid) {
        throw new AppError("FORBIDDEN", 403, "You do not own this trip");
      }

      if (tripData.status === "completed") {
        return { ...tripData, id: tripSnap.id };
      }

      const pointsSnap = await tripRef
        .collection("points")
        .orderBy("ts", "asc")
        .get();

      let totalMeters = 0;
      const points = pointsSnap.docs.map(
        (d) => d.data() as Omit<TripPointRecord, "id">,
      );
      for (let i = 1; i < points.length; i += 1) {
        const prev = points[i - 1]!;
        const curr = points[i]!;
        totalMeters += distanceMeters(prev.lat, prev.lng, curr.lat, curr.lng);
      }

      const computedKm = Number((totalMeters / 1000).toFixed(3));
      const distanceKm =
        points.length >= 2 && computedKm > 0
          ? computedKm
          : Math.max(0, Number((input.fallbackDistanceKm ?? 0).toFixed(3)));

      const endedAt = new Date().toISOString();
      const startedMs = Date.parse(tripData.startedAt);
      const endedMs = Date.parse(endedAt);
      const durationMinutes = Number.isFinite(startedMs)
        ? Math.max(1, Math.round((endedMs - startedMs) / 60_000))
        : 1;

      const resolvedModes =
        input.modes && input.modes.length > 0 ? input.modes : tripData.modes;
      const resolvedStations =
        input.stationsTouched ?? tripData.stationsTouched ?? [];
      const co2SavedGrams = computeCo2SavedGrams(distanceKm, resolvedModes);

      const updated: TripRecord = {
        ...tripData,
        id: tripSnap.id,
        status: "completed",
        modes: resolvedModes,
        stationsTouched: resolvedStations,
        endedAt,
        distanceKm,
        durationMinutes,
        co2SavedGrams,
      };

      await tripRef.update({
        status: updated.status,
        modes: updated.modes,
        stationsTouched: updated.stationsTouched,
        endedAt: updated.endedAt,
        distanceKm: updated.distanceKm,
        durationMinutes: updated.durationMinutes,
        co2SavedGrams: updated.co2SavedGrams,
      });

      return updated;
    },
  );
}

export async function listUserTrips(
  uid: string,
  options: { status?: TripRecord["status"]; limit?: number } = {},
): Promise<TripRecord[]> {
  const db = getAdminDb();
  let query: FirebaseFirestore.Query = db
    .collection("trips")
    .where("userId", "==", uid);

  if (options.status) {
    query = query.where("status", "==", options.status);
  }

  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  const snap = await query.orderBy("startedAt", "desc").limit(limit).get();

  return snap.docs.map((doc) => ({
    ...(doc.data() as TripRecord),
    id: doc.id,
  }));
}

export async function getTripWithPoints(
  uid: string,
  tripId: string,
): Promise<{ trip: TripRecord; points: TripPointRecord[] }> {
  const db = getAdminDb();
  const tripRef = db.collection("trips").doc(tripId);
  const tripSnap = await tripRef.get();

  if (!tripSnap.exists) {
    throw new AppError("TRIP_NOT_FOUND", 404, "Trip not found");
  }

  const trip = { ...(tripSnap.data() as TripRecord), id: tripSnap.id };
  if (trip.userId !== uid) {
    throw new AppError("FORBIDDEN", 403, "You do not own this trip");
  }

  const pointsSnap = await tripRef
    .collection("points")
    .orderBy("ts", "asc")
    .get();
  const points = pointsSnap.docs.map((doc) => ({
    ...(doc.data() as TripPointRecord),
    id: doc.id,
  }));

  return { trip, points };
}

export async function deleteTrip(uid: string, tripId: string): Promise<void> {
  const db = getAdminDb();
  const tripRef = db.collection("trips").doc(tripId);
  const tripSnap = await tripRef.get();

  if (!tripSnap.exists) {
    throw new AppError("TRIP_NOT_FOUND", 404, "Trip not found");
  }

  const tripData = tripSnap.data() as TripRecord;
  if (tripData.userId !== uid) {
    throw new AppError("FORBIDDEN", 403, "You do not own this trip");
  }

  const pointsSnap = await tripRef.collection("points").get();
  const refs = [...pointsSnap.docs.map((d) => d.ref), tripRef];

  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}
