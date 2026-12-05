import { readFile } from "node:fs/promises";
import path from "node:path";
import { AppError, logError } from "@/lib/errors";

export type WheelchairStatus = "yes" | "no" | "limited" | "unknown";
export type StationKind = "metro" | "rail" | "bus";
export type PlaceCategory =
  | "tourist"
  | "stay"
  | "food"
  | "hospital"
  | "clinic"
  | "pharmacy"
  | "police"
  | "atm"
  | "toilets";

export type MobilityCategory = StationKind | PlaceCategory;
export type EmergencyCategory = "hospital" | "clinic" | "pharmacy" | "police";

export const ALL_MOBILITY_CATEGORIES = [
  "metro",
  "rail",
  "bus",
  "tourist",
  "stay",
  "food",
  "hospital",
  "clinic",
  "pharmacy",
  "police",
  "atm",
  "toilets",
] as const satisfies readonly MobilityCategory[];

export interface GeoJsonPoint {
  type: "Point";
  coordinates: [number, number];
}

export interface StationProperties {
  id: string;
  osmId: number;
  osmType: "node" | "way" | "relation";
  kind: StationKind;
  mode: StationKind;
  name: string;
  lat: number;
  lng: number;
  line: string | null;
  operator: string | null;
  wheelchair: WheelchairStatus;
  metroId: string | null;
}

export interface PlaceProperties {
  id: string;
  osmId: number;
  osmType: "node" | "way" | "relation";
  category: PlaceCategory;
  kind: PlaceCategory;
  subcategory: string | null;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  phone: string | null;
  openingHours: string | null;
  wheelchair: WheelchairStatus;
  website: string | null;
}

export interface GeoJsonFeature<P> {
  type: "Feature";
  geometry: GeoJsonPoint;
  properties: P;
}

export interface GeoJsonFeatureCollection<P> {
  type: "FeatureCollection";
  metadata?: {
    source?: string;
    bbox?: [number, number, number, number];
    generatedAt?: string;
    count?: number;
  };
  features: Array<GeoJsonFeature<P>>;
}

export interface MetroLine {
  id: string;
  name: string;
  routeName: string;
  color: string;
  textColor: string;
  stationIds: string[];
}

export interface MetroStation {
  id: string;
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
  lines: string[];
  line: string;
  interchange: boolean;
  elevated: boolean;
  underground: boolean;
  wheelchair: WheelchairStatus;
  accessibility?: {
    wheelchair: boolean;
    lift: boolean;
    ramp: boolean;
    tactilePaving: boolean;
  };
  facilities?: string[];
}

export interface MetroEdge {
  from: string;
  to: string;
  line: string;
  minutes: number;
  distanceKm: number;
}

export interface MetroGraphData {
  city: string;
  operator: string;
  updatedAt: string;
  interchangeTransferMinutes: number;
  lines: MetroLine[];
  stations: MetroStation[];
  edges: MetroEdge[];
}

export interface PuneMobilityItem {
  id: string;
  name: string;
  category: MobilityCategory;
  subcategory: string | null;
  lat: number;
  lng: number;
  line: string | null;
  operator: string | null;
  address: string | null;
  phone: string | null;
  openingHours: string | null;
  wheelchair: WheelchairStatus;
  website: string | null;
  metroId: string | null;
  distanceMeters?: number;
  walkingMinutes?: number;
}

export interface PuneDatasetBundle {
  metro: MetroGraphData;
  stations: GeoJsonFeatureCollection<StationProperties>;
  places: GeoJsonFeatureCollection<PlaceProperties>;
  hospitals: GeoJsonFeatureCollection<PlaceProperties>;
  police: GeoJsonFeatureCollection<PlaceProperties>;
  stays: GeoJsonFeatureCollection<PlaceProperties>;
}

export interface FindItemsOptions {
  categories?: readonly MobilityCategory[];
  bbox?: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  stationId?: string;
  query?: string;
  limit?: number;
}

export interface FindNearestEmergencyOptions {
  lat: number;
  lng: number;
  types?: readonly EmergencyCategory[];
  limit?: number;
}

export interface EmergencyItem extends PuneMobilityItem {
  distanceMeters: number;
  walkingMinutes: number;
  driveMinutes: number;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), "public", "data");

interface PuneDataCache {
  metro?: MetroGraphData;
  stations?: GeoJsonFeatureCollection<StationProperties>;
  places?: GeoJsonFeatureCollection<PlaceProperties>;
  hospitals?: GeoJsonFeatureCollection<PlaceProperties>;
  police?: GeoJsonFeatureCollection<PlaceProperties>;
  stays?: GeoJsonFeatureCollection<PlaceProperties>;
}

const cache: PuneDataCache = {};

export function clearPuneDataCache(): void {
  delete cache.metro;
  delete cache.stations;
  delete cache.places;
  delete cache.hospitals;
  delete cache.police;
  delete cache.stays;
}

/**
 * Haversine great-circle distance in meters between two WGS84 coordinates.
 */
export function distanceMeters(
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

export function estimateWalkingMinutes(meters: number): number {
  if (!Number.isFinite(meters) || meters <= 0) return 1;
  // Average urban pedestrian speed ~4.8 km/h (80 m/min)
  return Math.max(1, Math.round(meters / 80));
}

export function estimateDriveMinutes(meters: number): number {
  if (!Number.isFinite(meters) || meters <= 0) return 1;
  // Average Pune urban road speed ~22 km/h (~367 m/min)
  return Math.max(1, Math.round(meters / 367));
}

async function readJsonFromDisk<T>(
  filename: string,
  validator: (parsed: unknown) => parsed is T,
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<T> {
  const filePath = path.join(dataDir, filename);
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (err) {
    logError("PuneData", err, { filename, filePath });
    throw new AppError(
      "DATA_UNAVAILABLE",
      500,
      `Required Pune mobility dataset "${filename}" could not be read from disk`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    logError("PuneData", err, { filename });
    throw new AppError(
      "DATA_UNAVAILABLE",
      500,
      `Pune mobility dataset "${filename}" contains invalid JSON`,
    );
  }

  if (!validator(parsed)) {
    const err = new Error(`Malformed dataset schema in ${filename}`);
    logError("PuneData", err, { filename });
    throw new AppError(
      "DATA_UNAVAILABLE",
      500,
      `Pune mobility dataset "${filename}" does not match expected schema`,
    );
  }

  return parsed;
}

function isMetroGraphData(val: unknown): val is MetroGraphData {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return (
    Array.isArray(obj.lines) &&
    obj.lines.length > 0 &&
    Array.isArray(obj.stations) &&
    obj.stations.length > 0 &&
    Array.isArray(obj.edges)
  );
}

function isFeatureCollection<P>(
  val: unknown,
): val is GeoJsonFeatureCollection<P> {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return obj.type === "FeatureCollection" && Array.isArray(obj.features);
}

export async function loadMetroData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<MetroGraphData> {
  if (dataDir === DEFAULT_DATA_DIR && cache.metro) {
    return cache.metro;
  }
  const data = await readJsonFromDisk("metro.json", isMetroGraphData, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.metro = data;
  }
  return data;
}

export async function loadStationsData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<GeoJsonFeatureCollection<StationProperties>> {
  if (dataDir === DEFAULT_DATA_DIR && cache.stations) {
    return cache.stations;
  }
  const data = await readJsonFromDisk<
    GeoJsonFeatureCollection<StationProperties>
  >("stations.geojson", isFeatureCollection, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.stations = data;
  }
  return data;
}

export async function loadPlacesData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<GeoJsonFeatureCollection<PlaceProperties>> {
  if (dataDir === DEFAULT_DATA_DIR && cache.places) {
    return cache.places;
  }
  const data = await readJsonFromDisk<
    GeoJsonFeatureCollection<PlaceProperties>
  >("places.geojson", isFeatureCollection, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.places = data;
  }
  return data;
}

export async function loadHospitalsData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<GeoJsonFeatureCollection<PlaceProperties>> {
  if (dataDir === DEFAULT_DATA_DIR && cache.hospitals) {
    return cache.hospitals;
  }
  const data = await readJsonFromDisk<
    GeoJsonFeatureCollection<PlaceProperties>
  >("hospitals.geojson", isFeatureCollection, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.hospitals = data;
  }
  return data;
}

export async function loadPoliceData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<GeoJsonFeatureCollection<PlaceProperties>> {
  if (dataDir === DEFAULT_DATA_DIR && cache.police) {
    return cache.police;
  }
  const data = await readJsonFromDisk<
    GeoJsonFeatureCollection<PlaceProperties>
  >("police.geojson", isFeatureCollection, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.police = data;
  }
  return data;
}

export async function loadStaysData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<GeoJsonFeatureCollection<PlaceProperties>> {
  if (dataDir === DEFAULT_DATA_DIR && cache.stays) {
    return cache.stays;
  }
  const data = await readJsonFromDisk<
    GeoJsonFeatureCollection<PlaceProperties>
  >("stays.geojson", isFeatureCollection, dataDir);
  if (dataDir === DEFAULT_DATA_DIR) {
    cache.stays = data;
  }
  return data;
}

export async function loadAllPuneData(
  dataDir: string = DEFAULT_DATA_DIR,
): Promise<PuneDatasetBundle> {
  const [metro, stations, places, hospitals, police, stays] = await Promise.all(
    [
      loadMetroData(dataDir),
      loadStationsData(dataDir),
      loadPlacesData(dataDir),
      loadHospitalsData(dataDir),
      loadPoliceData(dataDir),
      loadStaysData(dataDir),
    ],
  );

  return { metro, stations, places, hospitals, police, stays };
}

function stationFeatureToItem(
  feature: GeoJsonFeature<StationProperties>,
): PuneMobilityItem {
  const p = feature.properties;
  return {
    id: p.id,
    name: p.name,
    category: p.kind,
    subcategory: p.mode,
    lat: p.lat,
    lng: p.lng,
    line: p.line,
    operator: p.operator,
    address: null,
    phone: null,
    openingHours: null,
    wheelchair: p.wheelchair,
    website: null,
    metroId: p.metroId,
  };
}

function placeFeatureToItem(
  feature: GeoJsonFeature<PlaceProperties>,
): PuneMobilityItem {
  const p = feature.properties;
  const resolvedCategory: MobilityCategory =
    p.subcategory === "clinic" ? "clinic" : p.category;
  return {
    id: p.id,
    name: p.name,
    category: resolvedCategory,
    subcategory: p.subcategory,
    lat: p.lat,
    lng: p.lng,
    line: null,
    operator: null,
    address: p.address,
    phone: p.phone,
    openingHours: p.openingHours,
    wheelchair: p.wheelchair,
    website: p.website,
    metroId: null,
  };
}

export async function getStationById(
  stationId: string,
): Promise<PuneMobilityItem | null> {
  const [stations, metro] = await Promise.all([
    loadStationsData(),
    loadMetroData(),
  ]);

  const foundFeature = stations.features.find(
    (f) => f.properties.id === stationId || f.properties.metroId === stationId,
  );
  if (foundFeature) {
    return stationFeatureToItem(foundFeature);
  }

  const foundMetro = metro.stations.find((s) => s.id === stationId);
  if (foundMetro) {
    return {
      id: foundMetro.id,
      name: foundMetro.name,
      category: "metro",
      subcategory: "metro",
      lat: foundMetro.lat,
      lng: foundMetro.lng,
      line: foundMetro.line,
      operator: metro.operator,
      address: null,
      phone: null,
      openingHours: null,
      wheelchair: foundMetro.wheelchair,
      website: null,
      metroId: foundMetro.id,
    };
  }

  return null;
}

export async function findItemsByCategory(
  options: FindItemsOptions = {},
): Promise<PuneMobilityItem[]> {
  const requestedCategories = new Set<MobilityCategory>(
    options.categories && options.categories.length > 0
      ? options.categories
      : ALL_MOBILITY_CATEGORIES,
  );

  const needsStations =
    requestedCategories.has("metro") ||
    requestedCategories.has("rail") ||
    requestedCategories.has("bus");

  const needsPlaces = ALL_MOBILITY_CATEGORIES.some(
    (cat) =>
      cat !== "metro" &&
      cat !== "rail" &&
      cat !== "bus" &&
      requestedCategories.has(cat),
  );

  let originLat = options.lat;
  let originLng = options.lng;

  if (
    options.stationId &&
    (originLat === undefined || originLng === undefined)
  ) {
    const station = await getStationById(options.stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        404,
        `Station "${options.stationId}" not found`,
      );
    }
    originLat = station.lat;
    originLng = station.lng;
  }

  const items: PuneMobilityItem[] = [];

  if (needsStations) {
    const stations = await loadStationsData();
    for (const feature of stations.features) {
      if (requestedCategories.has(feature.properties.kind)) {
        items.push(stationFeatureToItem(feature));
      }
    }
  }

  if (needsPlaces) {
    const places = await loadPlacesData();
    for (const feature of places.features) {
      const p = feature.properties;
      const matchesClinic =
        requestedCategories.has("clinic") && p.subcategory === "clinic";
      const matchesHospital =
        requestedCategories.has("hospital") && p.category === "hospital";
      const matchesOther =
        p.category !== "hospital" && requestedCategories.has(p.category);

      if (matchesClinic || matchesHospital || matchesOther) {
        items.push(placeFeatureToItem(feature));
      }
    }
  }

  const normalizedQuery = options.query?.trim().toLowerCase();
  const bbox = options.bbox;
  const hasOrigin =
    typeof originLat === "number" &&
    Number.isFinite(originLat) &&
    typeof originLng === "number" &&
    Number.isFinite(originLng);

  const filtered: PuneMobilityItem[] = [];

  for (const item of items) {
    if (bbox) {
      const [minLng, minLat, maxLng, maxLat] = bbox;
      if (
        item.lng < minLng ||
        item.lng > maxLng ||
        item.lat < minLat ||
        item.lat > maxLat
      ) {
        continue;
      }
    }

    if (normalizedQuery) {
      const hay =
        `${item.name} ${item.subcategory ?? ""} ${item.address ?? ""} ${item.line ?? ""}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) {
        continue;
      }
    }

    if (hasOrigin) {
      const dist = Math.round(
        distanceMeters(originLat!, originLng!, item.lat, item.lng),
      );
      if (
        typeof options.radiusMeters === "number" &&
        Number.isFinite(options.radiusMeters) &&
        dist > options.radiusMeters
      ) {
        continue;
      }
      filtered.push({
        ...item,
        distanceMeters: dist,
        walkingMinutes: estimateWalkingMinutes(dist),
      });
    } else {
      filtered.push(item);
    }
  }

  if (hasOrigin) {
    filtered.sort(
      (a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity),
    );
  }

  if (typeof options.limit === "number" && options.limit > 0) {
    return filtered.slice(0, options.limit);
  }

  return filtered;
}

export async function findNearestEmergency(
  options: FindNearestEmergencyOptions,
): Promise<EmergencyItem[]> {
  const requested = new Set<EmergencyCategory>(
    options.types && options.types.length > 0
      ? options.types
      : ["hospital", "clinic", "pharmacy", "police"],
  );

  const needsHealth =
    requested.has("hospital") ||
    requested.has("clinic") ||
    requested.has("pharmacy");
  const needsPolice = requested.has("police");

  const [hospitals, police] = await Promise.all([
    needsHealth ? loadHospitalsData() : Promise.resolve(null),
    needsPolice ? loadPoliceData() : Promise.resolve(null),
  ]);

  const candidates: EmergencyItem[] = [];

  if (hospitals) {
    for (const feature of hospitals.features) {
      const p = feature.properties;
      const sub = p.subcategory;
      const effectiveCategory: EmergencyCategory =
        p.category === "pharmacy"
          ? "pharmacy"
          : sub === "clinic"
            ? "clinic"
            : "hospital";

      const matches =
        requested.has(effectiveCategory) ||
        (effectiveCategory === "clinic" && requested.has("hospital"));
      if (!matches) continue;

      const dist = Math.round(
        distanceMeters(options.lat, options.lng, p.lat, p.lng),
      );
      candidates.push({
        ...placeFeatureToItem(feature),
        category: effectiveCategory,
        distanceMeters: dist,
        walkingMinutes: estimateWalkingMinutes(dist),
        driveMinutes: estimateDriveMinutes(dist),
      });
    }
  }

  if (police) {
    for (const feature of police.features) {
      const p = feature.properties;
      const dist = Math.round(
        distanceMeters(options.lat, options.lng, p.lat, p.lng),
      );
      candidates.push({
        ...placeFeatureToItem(feature),
        category: "police",
        distanceMeters: dist,
        walkingMinutes: estimateWalkingMinutes(dist),
        driveMinutes: estimateDriveMinutes(dist),
      });
    }
  }

  candidates.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const limit =
    typeof options.limit === "number" && options.limit > 0 ? options.limit : 5;
  return candidates.slice(0, limit);
}
