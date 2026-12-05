import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const BBOX = "18.40,73.72,18.65,74.00";
const MIN_LAT = 18.39;
const MAX_LAT = 18.66;
const MIN_LNG = 73.71;
const MAX_LNG = 74.01;

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
] as const;

const DATA_DIR = path.resolve(process.cwd(), "public", "data");

type OsmElementType = "node" | "way" | "relation";
type WheelchairStatus = "yes" | "no" | "limited" | "unknown";
type StationKind = "metro" | "rail" | "bus";
type PlaceCategory =
  | "tourist"
  | "stay"
  | "food"
  | "hospital"
  | "police"
  | "pharmacy"
  | "atm"
  | "toilets";

interface OsmElement {
  type: OsmElementType;
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OsmElement[];
}

interface MetroStationRef {
  id: string;
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
  lines: string[];
  line: string;
}

interface MetroGraphFile {
  stations: MetroStationRef[];
}

interface GeoJsonPoint {
  type: "Point";
  coordinates: [number, number];
}

interface StationProperties {
  id: string;
  osmId: number;
  osmType: OsmElementType;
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

interface PlaceProperties {
  id: string;
  osmId: number;
  osmType: OsmElementType;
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

interface GeoJsonFeature<P> {
  type: "Feature";
  geometry: GeoJsonPoint;
  properties: P;
}

interface GeoJsonFeatureCollection<P> {
  type: "FeatureCollection";
  metadata: {
    source: string;
    bbox: [number, number, number, number];
    generatedAt: string;
    count: number;
  };
  features: Array<GeoJsonFeature<P>>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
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

function getCoords(el: OsmElement): { lat: number; lng: number } | null {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }
  if (lat < MIN_LAT || lat > MAX_LAT || lng < MIN_LNG || lng > MAX_LNG) {
    return null;
  }
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function normalizeWheelchair(value?: string): WheelchairStatus {
  if (!value) return "unknown";
  const v = value.trim().toLowerCase();
  if (v === "yes" || v === "designated") return "yes";
  if (v === "limited") return "limited";
  if (v === "no") return "no";
  return "unknown";
}

function formatAddress(tags: Record<string, string>): string | null {
  if (tags["addr:full"]) return tags["addr:full"].trim();
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"] ?? tags["addr:neighbourhood"] ?? tags["addr:place"],
    tags["addr:city"],
    tags["addr:postcode"],
  ]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(", ") : null;
}

function pickName(
  tags: Record<string, string>,
  fallback: string
): string {
  const raw =
    tags["name:en"] ??
    tags.name ??
    tags.official_name ??
    tags.alt_name ??
    tags.brand ??
    tags.operator;
  const trimmed = raw?.replace(/\s+/g, " ").trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function normalizeNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function queryOverpass(
  label: string,
  query: string
): Promise<OsmElement[]> {
  let lastError: unknown = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 70_000);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            Accept: "application/json",
            "User-Agent": "Romi-Pune-Mobility/1.0 (+https://github.com/Precise-Goals/Romi)",
          },
          body: new URLSearchParams({ data: query }).toString(),
          signal: controller.signal,
        });

        const text = await res.text();
        if (!res.ok) {
          throw new Error(
            `HTTP ${res.status} from ${endpoint}: ${text.slice(0, 220)}`
          );
        }

        let data: OverpassResponse;
        try {
          data = JSON.parse(text) as OverpassResponse;
        } catch {
          throw new Error(
            `Non-JSON response from ${endpoint}: ${text.replace(/\s+/g, " ").slice(0, 220)}`
          );
        }

        if (!Array.isArray(data.elements)) {
          throw new Error(`Invalid Overpass JSON payload from ${endpoint}`);
        }

        console.log(
          `[fetch-osm] ${label}: fetched ${data.elements.length} elements from ${endpoint}`
        );
        return data.elements;
      } catch (err) {
        lastError = err;
        console.warn(
          `[fetch-osm] ${label}: attempt ${attempt} failed on ${endpoint} (${
            err instanceof Error ? err.message : String(err)
          })`
        );
        if (attempt < 2) {
          await sleep(2500 * attempt);
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  throw new Error(
    `[fetch-osm] All Overpass mirrors failed for "${label}": ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

function isProposedOrUnderConstruction(tags: Record<string, string>): boolean {
  const railway = tags.railway?.toLowerCase();
  if (railway === "proposed" || railway === "construction") {
    return true;
  }
  if (!railway && (Boolean(tags.proposed) || Boolean(tags.construction))) {
    return true;
  }
  return false;
}

function classifyTransitKind(tags: Record<string, string>): StationKind | null {
  if (isProposedOrUnderConstruction(tags)) {
    return null;
  }

  if (tags.highway === "bus_stop" || (tags.public_transport === "platform" && tags.bus === "yes")) {
    return "bus";
  }

  const station = tags.station?.toLowerCase() ?? "";
  const network = tags.network ?? "";
  const operator = tags.operator ?? "";
  const isMainlineRailOperator =
    /\b(IR|CR|Central Railway|Indian Railways)\b/i.test(operator) ||
    /\bIR\b/i.test(network);

  if (
    station === "subway" ||
    station === "light_rail" ||
    (/pune\s?metro|maha\s?metro|pmrda/i.test(`${network} ${operator}`) &&
      !isMainlineRailOperator)
  ) {
    return "metro";
  }

  if (tags.railway === "station" || tags.railway === "halt") {
    return "rail";
  }

  return null;
}

function buildFeatureCollection<P>(
  features: Array<GeoJsonFeature<P>>,
  source: string
): GeoJsonFeatureCollection<P> {
  return {
    type: "FeatureCollection",
    metadata: {
      source,
      bbox: [73.72, 18.4, 74.0, 18.65],
      generatedAt: new Date().toISOString(),
      count: features.length,
    },
    features,
  };
}

function toPlaceFeature(
  el: OsmElement,
  category: PlaceCategory,
  subcategory: string | null,
  fallbackName: string
): GeoJsonFeature<PlaceProperties> | null {
  const coords = getCoords(el);
  if (!coords) return null;
  const tags = el.tags ?? {};
  const name = pickName(tags, fallbackName);
  const phone = tags.phone ?? tags["contact:phone"] ?? null;
  const website = tags.website ?? tags["contact:website"] ?? null;

  return {
    type: "Feature",
    geometry: {
      type: "Point",
      coordinates: [coords.lng, coords.lat],
    },
    properties: {
      id: `osm-${el.type}-${el.id}`,
      osmId: el.id,
      osmType: el.type,
      category,
      kind: category,
      subcategory,
      name,
      lat: coords.lat,
      lng: coords.lng,
      address: formatAddress(tags),
      phone: phone ? phone.trim() : null,
      openingHours: tags.opening_hours ? tags.opening_hours.trim() : null,
      wheelchair: normalizeWheelchair(tags.wheelchair),
      website: website ? website.trim() : null,
    },
  };
}

function dedupePlaceFeatures(
  features: Array<GeoJsonFeature<PlaceProperties>>
): Array<GeoJsonFeature<PlaceProperties>> {
  const seen = new Map<string, GeoJsonFeature<PlaceProperties>>();
  for (const feature of features) {
    const key = `${feature.properties.category}:${feature.properties.osmType}:${feature.properties.osmId}`;
    if (!seen.has(key)) {
      seen.set(key, feature);
    }
  }
  return Array.from(seen.values());
}

async function loadMetroReferences(): Promise<MetroStationRef[]> {
  const metroPath = path.join(DATA_DIR, "metro.json");
  const raw = await readFile(metroPath, "utf8");
  const parsed = JSON.parse(raw) as MetroGraphFile;
  if (!Array.isArray(parsed.stations) || parsed.stations.length === 0) {
    throw new Error("public/data/metro.json must contain curated stations");
  }
  return parsed.stations;
}

function findMatchingMetroStation(
  lat: number,
  lng: number,
  name: string,
  metroStations: MetroStationRef[]
): MetroStationRef | null {
  const norm = normalizeNameKey(name);
  let best: { station: MetroStationRef; dist: number } | null = null;
  for (const station of metroStations) {
    const dist = haversineMeters(lat, lng, station.lat, station.lng);
    const aliases = [station.name, ...(station.aliases ?? [])].map(normalizeNameKey);
    const nameMatch = aliases.some(
      (a) => a.length > 0 && (norm === a || norm.includes(a) || a.includes(norm))
    );
    const threshold = nameMatch ? 450 : 220;
    if (dist <= threshold && (!best || dist < best.dist)) {
      best = { station, dist };
    }
  }
  return best?.station ?? null;
}

async function main(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const metroRefs = await loadMetroReferences();

  // 1. Transit: Rail, Metro & PMPML Bus Stops
  const transitElements = await queryOverpass(
    "transit_stations_and_bus_stops",
    `
[out:json][timeout:60];
(
  nwr["railway"~"^(station|halt)$"](${BBOX});
  nwr["station"~"^(subway|light_rail)$"](${BBOX});
  node["highway"="bus_stop"](${BBOX});
  node["public_transport"="platform"]["bus"="yes"](${BBOX});
);
out center body;
`.trim()
  );

  await sleep(2000);

  // 2. All POIs: Tourist, Historic, Stays, Hospitals/Clinics/Pharmacies, Police, Food, ATM, Toilets
  const poiElements = await queryOverpass(
    "pune_pois",
    `
[out:json][timeout:90];
(
  nwr["tourism"~"^(attraction|museum|viewpoint|gallery|hotel|hostel|guest_house|apartment)$"](${BBOX});
  nwr["historic"](${BBOX});
  nwr["amenity"~"^(hospital|clinic|pharmacy|police|restaurant|cafe|fast_food|atm|toilets)$"](${BBOX});
);
out center body;
`.trim()
  );

  const railMetroElements = transitElements.filter((el) => {
    const t = el.tags ?? {};
    return Boolean(t.railway || t.station);
  });
  const busElements = transitElements.filter((el) => {
    const t = el.tags ?? {};
    return (
      t.highway === "bus_stop" ||
      (t.public_transport === "platform" && t.bus === "yes")
    );
  });
  const hospitalElements = poiElements.filter((el) => {
    const a = el.tags?.amenity?.toLowerCase();
    return a === "hospital" || a === "clinic" || a === "pharmacy";
  });
  const policeElements = poiElements.filter(
    (el) => el.tags?.amenity?.toLowerCase() === "police"
  );
  const stayElements = poiElements.filter((el) => {
    const t = el.tags?.tourism?.toLowerCase();
    return (
      t === "hotel" ||
      t === "hostel" ||
      t === "guest_house" ||
      t === "apartment"
    );
  });
  const placeElements = poiElements;

  // Build stations.geojson
  const metroAndRailFeatures: Array<GeoJsonFeature<StationProperties>> = [];
  const seenMetroIds = new Set<string>();
  const seenRailKeys = new Set<string>();

  // Sort nodes before ways/relations so node coordinates win on dedupe
  const sortedRailMetro = [...railMetroElements].sort((a, b) => {
    const rank = (t: OsmElementType) => (t === "node" ? 0 : t === "way" ? 1 : 2);
    return rank(a.type) - rank(b.type);
  });

  for (const el of sortedRailMetro) {
    const tags = el.tags ?? {};
    const kind = classifyTransitKind(tags);
    if (!kind || kind === "bus") continue;

    const coords = getCoords(el);
    if (!coords) continue;

    const rawName = tags["name:en"] ?? tags.name ?? "";
    if (kind === "metro") {
      const matchedMetro = findMatchingMetroStation(
        coords.lat,
        coords.lng,
        rawName,
        metroRefs
      );
      if (matchedMetro) {
        if (seenMetroIds.has(matchedMetro.id)) {
          continue;
        }
        seenMetroIds.add(matchedMetro.id);
        metroAndRailFeatures.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [coords.lng, coords.lat] },
          properties: {
            id: matchedMetro.id,
            osmId: el.id,
            osmType: el.type,
            kind: "metro",
            mode: "metro",
            name: matchedMetro.name,
            lat: coords.lat,
            lng: coords.lng,
            line: matchedMetro.line,
            operator: tags.operator ?? "Maha Metro",
            wheelchair: normalizeWheelchair(tags.wheelchair ?? "yes"),
            metroId: matchedMetro.id,
          },
        });
        continue;
      }

      const stationName = pickName(tags, `Pune Metro (${el.id})`);
      const lineGuess = /pink/i.test(tags.network ?? "") ? "pink" : null;
      const dedupeKey = `metro:${normalizeNameKey(stationName)}`;
      if (seenMetroIds.has(dedupeKey)) continue;
      seenMetroIds.add(dedupeKey);

      metroAndRailFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [coords.lng, coords.lat] },
        properties: {
          id: `osm-${el.type}-${el.id}`,
          osmId: el.id,
          osmType: el.type,
          kind: "metro",
          mode: "metro",
          name: stationName,
          lat: coords.lat,
          lng: coords.lng,
          line: lineGuess,
          operator: tags.operator ?? tags.network ?? "Pune Metro",
          wheelchair: normalizeWheelchair(tags.wheelchair),
          metroId: null,
        },
      });
    } else {
      const stationName = pickName(tags, `Railway Station (${el.id})`);
      const railKey = `${normalizeNameKey(stationName)}:${coords.lat.toFixed(2)}:${coords.lng.toFixed(2)}`;
      if (seenRailKeys.has(railKey)) continue;
      seenRailKeys.add(railKey);

      metroAndRailFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [coords.lng, coords.lat] },
        properties: {
          id: `osm-${el.type}-${el.id}`,
          osmId: el.id,
          osmType: el.type,
          kind: "rail",
          mode: "rail",
          name: stationName,
          lat: coords.lat,
          lng: coords.lng,
          line: tags.line ?? tags.network ?? "Central Railway",
          operator: tags.operator ?? "Indian Railways",
          wheelchair: normalizeWheelchair(tags.wheelchair),
          metroId: null,
        },
      });
    }
  }

  // Bus stops (dedupe identical OSM ids and prioritize named bus stops, preserving unnamed only if unique)
  const busFeatures: Array<GeoJsonFeature<StationProperties>> = [];
  const seenBusIds = new Set<number>();
  for (const el of busElements) {
    if (seenBusIds.has(el.id)) continue;
    seenBusIds.add(el.id);

    const tags = el.tags ?? {};
    const kind = classifyTransitKind(tags);
    if (kind !== "bus") continue;
    const coords = getCoords(el);
    if (!coords) continue;

    const name = pickName(tags, "PMPML Bus Stop");
    busFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [coords.lng, coords.lat] },
      properties: {
        id: `osm-${el.type}-${el.id}`,
        osmId: el.id,
        osmType: el.type,
        kind: "bus",
        mode: "bus",
        name,
        lat: coords.lat,
        lng: coords.lng,
        line: tags.route_ref ?? tags.lines ?? null,
        operator: tags.operator ?? tags.network ?? "PMPML",
        wheelchair: normalizeWheelchair(tags.wheelchair),
        metroId: null,
      },
    });
  }

  const allStationFeatures = [...metroAndRailFeatures, ...busFeatures];

  // Build hospitals.geojson (hospital, clinic, pharmacy)
  const hospitalFileFeatures: Array<GeoJsonFeature<PlaceProperties>> = [];
  for (const el of hospitalElements) {
    const tags = el.tags ?? {};
    const amenity = tags.amenity?.toLowerCase();
    if (amenity !== "hospital" && amenity !== "clinic" && amenity !== "pharmacy") {
      continue;
    }
    const category: PlaceCategory =
      amenity === "pharmacy" ? "pharmacy" : "hospital";
    const fallback =
      amenity === "pharmacy"
        ? "Pharmacy"
        : amenity === "clinic"
          ? "Clinic"
          : "Hospital";
    const feature = toPlaceFeature(el, category, amenity, fallback);
    if (feature) hospitalFileFeatures.push(feature);
  }
  const dedupedHospitalFeatures = dedupePlaceFeatures(hospitalFileFeatures);

  // Build police.geojson
  const policeFeatures: Array<GeoJsonFeature<PlaceProperties>> = [];
  for (const el of policeElements) {
    const tags = el.tags ?? {};
    if (tags.amenity?.toLowerCase() !== "police") continue;
    const feature = toPlaceFeature(el, "police", "police", "Police Station");
    if (feature) policeFeatures.push(feature);
  }
  const dedupedPoliceFeatures = dedupePlaceFeatures(policeFeatures);

  // Build stays.geojson
  const stayFeatures: Array<GeoJsonFeature<PlaceProperties>> = [];
  for (const el of stayElements) {
    const tags = el.tags ?? {};
    const tourism = tags.tourism?.toLowerCase();
    if (
      tourism !== "hotel" &&
      tourism !== "hostel" &&
      tourism !== "guest_house" &&
      tourism !== "apartment"
    ) {
      continue;
    }
    const feature = toPlaceFeature(el, "stay", tourism, `Pune ${tourism}`);
    if (feature) stayFeatures.push(feature);
  }
  const dedupedStayFeatures = dedupePlaceFeatures(stayFeatures);

  // Build places.geojson (tourist, food, pharmacy, atm, toilets + merged hospital, police, stay)
  const rawPlaceFeatures: Array<GeoJsonFeature<PlaceProperties>> = [];
  for (const el of placeElements) {
    const tags = el.tags ?? {};
    const tourism = tags.tourism?.toLowerCase();
    const historic = tags.historic?.toLowerCase();
    const amenity = tags.amenity?.toLowerCase();

    if (
      tourism === "attraction" ||
      tourism === "museum" ||
      tourism === "viewpoint" ||
      tourism === "gallery" ||
      Boolean(historic)
    ) {
      const sub = tourism ?? historic ?? "attraction";
      const feature = toPlaceFeature(el, "tourist", sub, "Pune Heritage Spot");
      if (feature) rawPlaceFeatures.push(feature);
      continue;
    }

    if (
      amenity === "restaurant" ||
      amenity === "cafe" ||
      amenity === "fast_food"
    ) {
      const feature = toPlaceFeature(el, "food", amenity, "Pune Eatery");
      if (feature) rawPlaceFeatures.push(feature);
      continue;
    }

    if (amenity === "pharmacy") {
      const feature = toPlaceFeature(el, "pharmacy", "pharmacy", "Pharmacy");
      if (feature) rawPlaceFeatures.push(feature);
      continue;
    }

    if (amenity === "atm") {
      const feature = toPlaceFeature(el, "atm", "atm", tags.operator ? `${tags.operator} ATM` : "ATM");
      if (feature) rawPlaceFeatures.push(feature);
      continue;
    }

    if (amenity === "toilets") {
      const feature = toPlaceFeature(el, "toilets", "toilets", "Public Washroom");
      if (feature) rawPlaceFeatures.push(feature);
    }
  }

  const allPlacesFeatures = dedupePlaceFeatures([
    ...rawPlaceFeatures,
    ...dedupedHospitalFeatures,
    ...dedupedPoliceFeatures,
    ...dedupedStayFeatures,
  ]);

  // Strict non-empty validation across all required files and categories
  const stationCounts = {
    metro: allStationFeatures.filter((f) => f.properties.kind === "metro").length,
    rail: allStationFeatures.filter((f) => f.properties.kind === "rail").length,
    bus: allStationFeatures.filter((f) => f.properties.kind === "bus").length,
  };

  const placeCounts: Record<PlaceCategory, number> = {
    tourist: allPlacesFeatures.filter((f) => f.properties.category === "tourist").length,
    stay: allPlacesFeatures.filter((f) => f.properties.category === "stay").length,
    food: allPlacesFeatures.filter((f) => f.properties.category === "food").length,
    hospital: allPlacesFeatures.filter((f) => f.properties.category === "hospital").length,
    police: allPlacesFeatures.filter((f) => f.properties.category === "police").length,
    pharmacy: allPlacesFeatures.filter((f) => f.properties.category === "pharmacy").length,
    atm: allPlacesFeatures.filter((f) => f.properties.category === "atm").length,
    toilets: allPlacesFeatures.filter((f) => f.properties.category === "toilets").length,
  };

  const emptyViolations: string[] = [];
  for (const [k, count] of Object.entries(stationCounts)) {
    if (count === 0) emptyViolations.push(`stations.${k}`);
  }
  for (const [k, count] of Object.entries(placeCounts)) {
    if (count === 0) emptyViolations.push(`places.${k}`);
  }
  if (dedupedHospitalFeatures.length === 0) emptyViolations.push("hospitals.geojson");
  if (dedupedPoliceFeatures.length === 0) emptyViolations.push("police.geojson");
  if (dedupedStayFeatures.length === 0) emptyViolations.push("stays.geojson");

  if (emptyViolations.length > 0) {
    throw new Error(
      `Zero-dummy-data guard failed: empty OSM datasets detected (${emptyViolations.join(", ")})`
    );
  }

  const writes: Array<[string, unknown]> = [
    [
      "stations.geojson",
      buildFeatureCollection(allStationFeatures, "OpenStreetMap Overpass (Pune + PCMC)"),
    ],
    [
      "places.geojson",
      buildFeatureCollection(allPlacesFeatures, "OpenStreetMap Overpass (Pune + PCMC)"),
    ],
    [
      "hospitals.geojson",
      buildFeatureCollection(dedupedHospitalFeatures, "OpenStreetMap Overpass (Pune + PCMC)"),
    ],
    [
      "police.geojson",
      buildFeatureCollection(dedupedPoliceFeatures, "OpenStreetMap Overpass (Pune + PCMC)"),
    ],
    [
      "stays.geojson",
      buildFeatureCollection(dedupedStayFeatures, "OpenStreetMap Overpass (Pune + PCMC)"),
    ],
  ];

  for (const [filename, payload] of writes) {
    await writeFile(
      path.join(DATA_DIR, filename),
      JSON.stringify(payload, null, 2) + "\n",
      "utf8"
    );
  }

  console.log("\n[fetch-osm] Pune OSM GeoJSON generation complete:");
  console.log(
    `  stations.geojson: ${allStationFeatures.length} total (metro=${stationCounts.metro}, rail=${stationCounts.rail}, bus=${stationCounts.bus})`
  );
  console.log(
    `  places.geojson:   ${allPlacesFeatures.length} total (${Object.entries(placeCounts)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ")})`
  );
  console.log(`  hospitals.geojson: ${dedupedHospitalFeatures.length}`);
  console.log(`  police.geojson:    ${dedupedPoliceFeatures.length}`);
  console.log(`  stays.geojson:     ${dedupedStayFeatures.length}`);
}

main().catch((err) => {
  console.error(
    "[fetch-osm] FATAL:",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
