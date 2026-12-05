import "server-only";
import { z } from "zod";
import type { FunctionDeclaration } from "@google/genai";
import { computeCrowdScore, getISTClock, type CrowdStationType } from "@/lib/crowd";
import {
  ALL_MOBILITY_CATEGORIES,
  distanceMeters,
  estimateWalkingMinutes,
  findItemsByCategory,
  findNearestEmergency,
  getStationById,
  type EmergencyCategory,
  type MobilityCategory,
  type PuneMobilityItem,
} from "@/lib/data/puneData";
import { AppError, logError } from "@/lib/errors";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getStationCrowdScore } from "@/lib/repositories/crowd";
import {
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  createIssue,
} from "@/lib/repositories/issues";
import { endTrip, startTrip } from "@/lib/repositories/trips";
import { fetchOrsIsochrone } from "@/lib/routing/ors";
import { planMultimodalRoute, type RouteMode } from "@/lib/routing/planner";
import { computeSafetyScore } from "@/lib/safetyScore";

const PUNE_CENTER = { lat: 18.5204, lng: 73.8567 } as const;

export const SAATHI_TOOL_NAMES = [
  "search_places",
  "get_station_info",
  "plan_route",
  "get_isochrone",
  "get_crowd_level",
  "nearest_emergency",
  "build_itinerary",
  "get_weather_aqi",
  "log_issue",
  "start_trip",
  "end_trip",
  "map_action",
] as const;

export type SaathiToolName = (typeof SAATHI_TOOL_NAMES)[number];

export interface SaathiToolContext {
  uid?: string | null;
  coarseLocation?: { lat: number; lng: number } | null;
}

export interface SaathiToolExecutionResult {
  tool: SaathiToolName;
  ok: boolean;
  data?: unknown;
  error?: {
    code: string;
    message: string;
  };
}

interface ToolDefinition {
  name: SaathiToolName;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
}

const TOOL_DEFINITIONS: readonly ToolDefinition[] = [
  {
    name: "search_places",
    description:
      "Search real Pune transit stations, tourist attractions, food, stays, hospitals, police, ATMs, and toilets from Pune OSM GeoJSON data.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search term, e.g. 'Shaniwar Wada', 'Shivajinagar', 'cafe'.",
        },
        categories: {
          type: "array",
          items: { type: "string", enum: [...ALL_MOBILITY_CATEGORIES] },
          description: "Optional category filter.",
        },
        lat: { type: "number", description: "Optional origin latitude." },
        lng: { type: "number", description: "Optional origin longitude." },
        radiusMeters: {
          type: "number",
          description: "Optional search radius in meters (default 3000 when lat/lng given).",
        },
        limit: {
          type: "number",
          description: "Maximum results (1-15, default 6).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_station_info",
    description:
      "Get detailed information for a Pune Metro, Rail, or PMPML bus station including accessibility, live/baseline crowd level, and safety score.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        stationId: { type: "string", description: "Exact station ID if known." },
        query: { type: "string", description: "Station name query, e.g. 'Deccan Gymkhana'." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "plan_route",
    description:
      "Plan a real multimodal Pune route combining OpenRouteService walking legs and Pune Metro lines with fare and CO2 savings.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        fromLat: { type: "number", description: "Origin latitude." },
        fromLng: { type: "number", description: "Origin longitude." },
        fromQuery: { type: "string", description: "Origin station/place name if coordinates omitted." },
        toLat: { type: "number", description: "Destination latitude." },
        toLng: { type: "number", description: "Destination longitude." },
        toQuery: { type: "string", description: "Destination station/place name if coordinates omitted." },
        modes: {
          type: "array",
          items: { type: "string", enum: ["walk", "metro"] },
          description: "Allowed modes (default ['walk', 'metro']).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_isochrone",
    description:
      "Compute real OpenRouteService walking reachability polygons (5, 10, 15 minutes) from a Pune coordinate.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        lat: { type: "number", description: "Origin latitude." },
        lng: { type: "number", description: "Origin longitude." },
        minutes: {
          type: "array",
          items: { type: "number" },
          description: "Walking durations in minutes (default [5, 10, 15]).",
        },
      },
      required: ["lat", "lng"],
      additionalProperties: false,
    },
  },
  {
    name: "get_crowd_level",
    description:
      "Get current crowd score (0-100) and label (Calm, Moderate, Busy, Packed) for a Pune station.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        stationId: { type: "string", description: "Station ID." },
        query: { type: "string", description: "Station name if ID not known." },
        stationType: {
          type: "string",
          enum: ["metro", "rail", "bus", "hub"],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "nearest_emergency",
    description:
      "Find nearest real hospitals, clinics, pharmacies, and police stations in Pune with distance, walk time, and drive time.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        lat: { type: "number", description: "Latitude (defaults to Pune center if omitted)." },
        lng: { type: "number", description: "Longitude (defaults to Pune center if omitted)." },
        types: {
          type: "array",
          items: { type: "string", enum: ["hospital", "clinic", "pharmacy", "police"] },
        },
        limit: { type: "number", description: "Max results (1-10, default 5)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "build_itinerary",
    description:
      "Build a grounded Pune day/half-day itinerary using real tourist attractions, food spots, and nearby Metro stations.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        area: { type: "string", description: "Pune neighborhood or station area, e.g. 'Kasba Peth', 'FC Road'." },
        startLat: { type: "number" },
        startLng: { type: "number" },
        interests: {
          type: "array",
          items: { type: "string", enum: ["tourist", "food", "metro", "stay"] },
        },
        maxStops: { type: "number", description: "Number of stops (2-6, default 4)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_weather_aqi",
    description:
      "Fetch live Pune weather (temperature, humidity, precipitation, wind) and US AQI / PM2.5 from Open-Meteo.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        lat: { type: "number", description: "Latitude (defaults to Pune 18.5204)." },
        lng: { type: "number", description: "Longitude (defaults to Pune 73.8567)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "log_issue",
    description:
      "Log a civic/safety issue report in Pune. Always call WITHOUT confirmed=true first so the user sees an explicit confirmation card.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: [...ISSUE_CATEGORIES] },
        severity: { type: "string", enum: [...ISSUE_SEVERITIES] },
        note: { type: "string", description: "Short non-PII description of the issue." },
        lat: { type: "number" },
        lng: { type: "number" },
        stationId: { type: "string" },
        anonymous: { type: "boolean" },
        confirmed: {
          type: "boolean",
          description: "Must be omitted or false until the user explicitly confirms in the UI.",
        },
      },
      required: ["category", "severity", "note"],
      additionalProperties: false,
    },
  },
  {
    name: "start_trip",
    description:
      "Start tracking a Pune trip. Always call WITHOUT confirmed=true first so the user sees an explicit confirmation card.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Trip title, e.g. 'Shivajinagar to Kothrud'." },
        modes: { type: "array", items: { type: "string" } },
        stationsTouched: { type: "array", items: { type: "string" } },
        confirmed: {
          type: "boolean",
          description: "Must be omitted or false until the user explicitly confirms in the UI.",
        },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "end_trip",
    description:
      "End an active Pune trip and compute CO2 saved. Always call WITHOUT confirmed=true first so the user sees an explicit confirmation card.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        tripId: { type: "string", description: "Active trip ID." },
        modes: { type: "array", items: { type: "string" } },
        stationsTouched: { type: "array", items: { type: "string" } },
        fallbackDistanceKm: { type: "number" },
        confirmed: {
          type: "boolean",
          description: "Must be omitted or false until the user explicitly confirms in the UI.",
        },
      },
      required: ["tripId"],
      additionalProperties: false,
    },
  },
  {
    name: "map_action",
    description:
      "Send a structured map/navigation UI directive to the client (fly_to, highlight_station, show_route, filter_category, open_sos).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "fly_to",
            "highlight_station",
            "show_route",
            "filter_category",
            "open_sos",
          ],
        },
        lat: { type: "number" },
        lng: { type: "number" },
        zoom: { type: "number" },
        stationId: { type: "string" },
        category: { type: "string" },
        label: { type: "string" },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
];

export const SAATHI_GEMINI_FUNCTION_DECLARATIONS: FunctionDeclaration[] =
  TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: tool.parametersJsonSchema,
  }));

export const SAATHI_OPENAI_TOOLS = TOOL_DEFINITIONS.map((tool) => ({
  type: "function" as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parametersJsonSchema,
  },
}));

const searchPlacesSchema = z.object({
  query: z.string().trim().max(120).optional(),
  categories: z.array(z.enum(ALL_MOBILITY_CATEGORIES)).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  radiusMeters: z.number().finite().min(100).max(25_000).optional(),
  limit: z.number().int().min(1).max(15).optional(),
});

const stationLookupSchema = z.object({
  stationId: z.string().trim().min(1).max(120).optional(),
  query: z.string().trim().min(1).max(120).optional(),
  stationType: z.enum(["metro", "rail", "bus", "hub"]).optional(),
});

const planRouteSchema = z.object({
  fromLat: z.number().finite().min(-90).max(90).optional(),
  fromLng: z.number().finite().min(-180).max(180).optional(),
  fromQuery: z.string().trim().min(1).max(120).optional(),
  toLat: z.number().finite().min(-90).max(90).optional(),
  toLng: z.number().finite().min(-180).max(180).optional(),
  toQuery: z.string().trim().min(1).max(120).optional(),
  modes: z.array(z.enum(["walk", "metro"])).optional(),
});

const isochroneSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  minutes: z.array(z.number().int().min(1).max(60)).min(1).max(4).optional(),
});

const nearestEmergencySchema = z.object({
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  types: z.array(z.enum(["hospital", "clinic", "pharmacy", "police"])).optional(),
  limit: z.number().int().min(1).max(10).optional(),
});

const buildItinerarySchema = z.object({
  area: z.string().trim().max(120).optional(),
  startLat: z.number().finite().min(-90).max(90).optional(),
  startLng: z.number().finite().min(-180).max(180).optional(),
  interests: z.array(z.enum(["tourist", "food", "metro", "stay"])).optional(),
  maxStops: z.number().int().min(2).max(6).optional(),
});

const weatherAqiSchema = z.object({
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

const logIssueSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES),
  severity: z.enum(ISSUE_SEVERITIES),
  note: z.string().trim().min(3).max(500),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  stationId: z.string().trim().max(120).optional(),
  anonymous: z.boolean().optional(),
  confirmed: z.boolean().optional(),
});

const startTripSchema = z.object({
  title: z.string().trim().min(2).max(120),
  modes: z.array(z.string().trim().min(1).max(32)).max(6).optional(),
  stationsTouched: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  confirmed: z.boolean().optional(),
});

const endTripSchema = z.object({
  tripId: z.string().trim().min(1).max(128),
  modes: z.array(z.string().trim().min(1).max(32)).max(6).optional(),
  stationsTouched: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  fallbackDistanceKm: z.number().finite().min(0).max(500).optional(),
  confirmed: z.boolean().optional(),
});

const mapActionSchema = z.object({
  action: z.enum([
    "fly_to",
    "highlight_station",
    "show_route",
    "filter_category",
    "open_sos",
  ]),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  zoom: z.number().finite().min(1).max(20).optional(),
  stationId: z.string().trim().max(120).optional(),
  category: z.string().trim().max(40).optional(),
  label: z.string().trim().max(120).optional(),
});

function inferStationType(item: PuneMobilityItem): CrowdStationType {
  if (item.category === "rail") return "rail";
  if (item.category === "bus") return "bus";
  return "metro";
}

async function resolveStation(
  stationId?: string,
  query?: string,
): Promise<PuneMobilityItem | null> {
  if (stationId) {
    const exact = await getStationById(stationId);
    if (exact) return exact;
  }
  if (query) {
    const matches = await findItemsByCategory({
      categories: ["metro", "rail", "bus"],
      query,
      limit: 1,
    });
    if (matches[0]) return matches[0];
  }
  return null;
}

async function resolveCrowd(
  stationId: string,
  stationType: CrowdStationType,
): Promise<{
  crowd: ReturnType<typeof computeCrowdScore>;
  liveReportsAvailable: boolean;
}> {
  if (isFirebaseAdminConfigured()) {
    try {
      const crowd = await getStationCrowdScore(stationId, stationType);
      return { crowd, liveReportsAvailable: true };
    } catch (err) {
      logError("Tools:CrowdScore", err, { stationId });
    }
  }
  return {
    crowd: computeCrowdScore({ stationType, timestamp: Date.now() }),
    liveReportsAvailable: false,
  };
}

async function resolvePoint(
  lat: number | undefined,
  lng: number | undefined,
  query: string | undefined,
  fallback?: { lat: number; lng: number } | null,
  label = "location",
): Promise<{ lat: number; lng: number; name: string }> {
  if (typeof lat === "number" && typeof lng === "number") {
    return { lat, lng, name: query ?? label };
  }
  if (query) {
    const matches = await findItemsByCategory({ query, limit: 1 });
    if (matches[0]) {
      return {
        lat: matches[0].lat,
        lng: matches[0].lng,
        name: matches[0].name,
      };
    }
    throw new AppError(
      "LOCATION_NOT_FOUND",
      404,
      `Could not find Pune ${label} matching "${query}"`,
    );
  }
  if (fallback) {
    return { lat: fallback.lat, lng: fallback.lng, name: "Current area" };
  }
  throw new AppError(
    "INVALID_COORDINATES",
    400,
    `Provide coordinates or a Pune place name for ${label}`,
  );
}

async function fetchWeatherAndAqi(lat: number, lng: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  try {
    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FKolkata";
    const aqiUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}` +
      "&current=us_aqi,pm2_5,pm10&timezone=Asia%2FKolkata";

    const [weatherRes, aqiRes] = await Promise.all([
      fetch(weatherUrl, { signal: controller.signal, cache: "no-store" }),
      fetch(aqiUrl, { signal: controller.signal, cache: "no-store" }),
    ]);

    if (!weatherRes.ok) {
      throw new AppError(
        "WEATHER_UPSTREAM_ERROR",
        502,
        `Open-Meteo weather returned HTTP ${weatherRes.status}`,
      );
    }

    const weatherJson = (await weatherRes.json()) as {
      current?: Record<string, number | string>;
    };
    const aqiJson = aqiRes.ok
      ? ((await aqiRes.json()) as { current?: Record<string, number | string> })
      : null;

    return {
      source: "open-meteo",
      coordinates: { lat, lng },
      weather: weatherJson.current ?? {},
      airQuality: aqiJson?.current ?? null,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logError("Tools:WeatherAqi", err, { lat, lng });
    throw new AppError(
      "WEATHER_UNAVAILABLE",
      503,
      "Live Pune weather and AQI data is temporarily unreachable",
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function executeSaathiTool(
  name: string,
  rawArgs: unknown,
  context: SaathiToolContext = {},
): Promise<SaathiToolExecutionResult> {
  if (!SAATHI_TOOL_NAMES.includes(name as SaathiToolName)) {
    return {
      tool: "search_places",
      ok: false,
      error: { code: "UNKNOWN_TOOL", message: `Unknown tool "${name}"` },
    };
  }

  const toolName = name as SaathiToolName;

  try {
    switch (toolName) {
      case "search_places": {
        const args = searchPlacesSchema.parse(rawArgs ?? {});
        const hasOrigin =
          typeof args.lat === "number" && typeof args.lng === "number";
        const items = await findItemsByCategory({
          categories: args.categories as MobilityCategory[] | undefined,
          query: args.query,
          lat: args.lat,
          lng: args.lng,
          radiusMeters: hasOrigin ? (args.radiusMeters ?? 3000) : undefined,
          limit: args.limit ?? 6,
        });
        return {
          tool: toolName,
          ok: true,
          data: {
            count: items.length,
            places: items,
          },
        };
      }

      case "get_station_info": {
        const args = stationLookupSchema.parse(rawArgs ?? {});
        const station = await resolveStation(args.stationId, args.query);
        if (!station) {
          return {
            tool: toolName,
            ok: false,
            error: {
              code: "STATION_NOT_FOUND",
              message: "No matching Pune station found in dataset.",
            },
          };
        }

        const stationType = args.stationType ?? inferStationType(station);
        const [{ crowd, liveReportsAvailable }, emergency] = await Promise.all([
          resolveCrowd(station.id, stationType),
          findNearestEmergency({
            lat: station.lat,
            lng: station.lng,
            types: ["police", "hospital"],
            limit: 6,
          }),
        ]);

        const nearestPolice = emergency.find((e) => e.category === "police");
        const nearestHospital = emergency.find(
          (e) => e.category === "hospital" || e.category === "clinic",
        );
        const { hourIST } = getISTClock(Date.now());
        const safety = computeSafetyScore({
          weightedIssues90d: 0,
          crowdLevel: crowd.score,
          hourIST,
          nearestPoliceMeters:
            nearestPolice?.distanceMeters ?? Number.POSITIVE_INFINITY,
          nearestHospitalMeters:
            nearestHospital?.distanceMeters ?? Number.POSITIVE_INFINITY,
        });

        return {
          tool: toolName,
          ok: true,
          data: {
            station,
            crowd,
            liveReportsAvailable,
            safety,
          },
        };
      }

      case "plan_route": {
        const args = planRouteSchema.parse(rawArgs ?? {});
        const from = await resolvePoint(
          args.fromLat,
          args.fromLng,
          args.fromQuery,
          context.coarseLocation ?? PUNE_CENTER,
          "origin",
        );
        const to = await resolvePoint(
          args.toLat,
          args.toLng,
          args.toQuery,
          null,
          "destination",
        );
        const route = await planMultimodalRoute({
          from: { lat: from.lat, lng: from.lng },
          to: { lat: to.lat, lng: to.lng },
          modes: args.modes as RouteMode[] | undefined,
        });
        return {
          tool: toolName,
          ok: true,
          data: {
            origin: from,
            destination: to,
            route,
          },
        };
      }

      case "get_isochrone": {
        const args = isochroneSchema.parse(rawArgs ?? {});
        const isochrone = await fetchOrsIsochrone({
          origin: { lat: args.lat, lng: args.lng },
          minutes: args.minutes ?? [5, 10, 15],
        });
        return {
          tool: toolName,
          ok: true,
          data: isochrone,
        };
      }

      case "get_crowd_level": {
        const args = stationLookupSchema.parse(rawArgs ?? {});
        const station = await resolveStation(args.stationId, args.query);
        if (!station) {
          return {
            tool: toolName,
            ok: false,
            error: {
              code: "STATION_NOT_FOUND",
              message: "No matching Pune station found.",
            },
          };
        }
        const stationType = args.stationType ?? inferStationType(station);
        const { crowd, liveReportsAvailable } = await resolveCrowd(
          station.id,
          stationType,
        );
        return {
          tool: toolName,
          ok: true,
          data: {
            stationId: station.id,
            stationName: station.name,
            stationType,
            crowd,
            liveReportsAvailable,
          },
        };
      }

      case "nearest_emergency": {
        const args = nearestEmergencySchema.parse(rawArgs ?? {});
        const lat =
          args.lat ?? context.coarseLocation?.lat ?? PUNE_CENTER.lat;
        const lng =
          args.lng ?? context.coarseLocation?.lng ?? PUNE_CENTER.lng;
        const results = await findNearestEmergency({
          lat,
          lng,
          types: args.types as EmergencyCategory[] | undefined,
          limit: args.limit ?? 5,
        });
        return {
          tool: toolName,
          ok: true,
          data: {
            origin: { lat, lng },
            emergencyNumber: "112",
            results,
          },
        };
      }

      case "build_itinerary": {
        const args = buildItinerarySchema.parse(rawArgs ?? {});
        const categories: MobilityCategory[] =
          args.interests && args.interests.length > 0
            ? (args.interests as MobilityCategory[])
            : ["tourist", "food", "metro"];
        const startLat =
          args.startLat ?? context.coarseLocation?.lat ?? PUNE_CENTER.lat;
        const startLng =
          args.startLng ?? context.coarseLocation?.lng ?? PUNE_CENTER.lng;

        const candidates = await findItemsByCategory({
          categories,
          query: args.area,
          lat: args.area ? undefined : startLat,
          lng: args.area ? undefined : startLng,
          radiusMeters: args.area ? undefined : 5000,
          limit: 20,
        });

        const maxStops = args.maxStops ?? 4;
        const stops = candidates.slice(0, maxStops).map((item, idx, arr) => {
          const prev = idx === 0 ? { lat: startLat, lng: startLng } : arr[idx - 1]!;
          const legMeters = Math.round(
            distanceMeters(prev.lat, prev.lng, item.lat, item.lng),
          );
          return {
            order: idx + 1,
            id: item.id,
            name: item.name,
            category: item.category,
            lat: item.lat,
            lng: item.lng,
            address: item.address,
            legDistanceMeters: legMeters,
            estimatedWalkMinutes: estimateWalkingMinutes(legMeters),
          };
        });

        return {
          tool: toolName,
          ok: true,
          data: {
            area: args.area ?? "Pune Central",
            stopCount: stops.length,
            stops,
          },
        };
      }

      case "get_weather_aqi": {
        const args = weatherAqiSchema.parse(rawArgs ?? {});
        const lat =
          args.lat ?? context.coarseLocation?.lat ?? PUNE_CENTER.lat;
        const lng =
          args.lng ?? context.coarseLocation?.lng ?? PUNE_CENTER.lng;
        const data = await fetchWeatherAndAqi(lat, lng);
        return {
          tool: toolName,
          ok: true,
          data,
        };
      }

      case "log_issue": {
        const args = logIssueSchema.parse(rawArgs ?? {});
        const lat =
          args.lat ?? context.coarseLocation?.lat ?? PUNE_CENTER.lat;
        const lng =
          args.lng ?? context.coarseLocation?.lng ?? PUNE_CENTER.lng;

        if (args.confirmed !== true) {
          return {
            tool: toolName,
            ok: true,
            data: {
              requiresConfirmation: true,
              action: "log_issue",
              summary: `Report ${args.severity} ${args.category} issue: "${args.note}"`,
              payload: {
                category: args.category,
                severity: args.severity,
                note: args.note,
                lat,
                lng,
                stationId: args.stationId ?? null,
                anonymous: args.anonymous ?? true,
              },
            },
          };
        }

        if (!context.uid) {
          throw new AppError(
            "UNAUTHORIZED",
            401,
            "Sign in required to submit an issue report",
          );
        }

        const result = await createIssue({
          uid: context.uid,
          category: args.category,
          severity: args.severity,
          note: args.note,
          lat,
          lng,
          stationId: args.stationId ?? null,
          anonymous: args.anonymous ?? true,
        });

        return {
          tool: toolName,
          ok: true,
          data: {
            confirmed: true,
            issue: result.issue,
          },
        };
      }

      case "start_trip": {
        const args = startTripSchema.parse(rawArgs ?? {});
        if (args.confirmed !== true) {
          return {
            tool: toolName,
            ok: true,
            data: {
              requiresConfirmation: true,
              action: "start_trip",
              summary: `Start trip "${args.title}"`,
              payload: {
                title: args.title,
                modes: args.modes ?? ["metro", "walk"],
                stationsTouched: args.stationsTouched ?? [],
              },
            },
          };
        }

        if (!context.uid) {
          throw new AppError(
            "UNAUTHORIZED",
            401,
            "Sign in required to start a trip",
          );
        }

        const trip = await startTrip({
          uid: context.uid,
          title: args.title,
          modes: args.modes ?? ["metro", "walk"],
          stationsTouched: args.stationsTouched ?? [],
        });

        return {
          tool: toolName,
          ok: true,
          data: {
            confirmed: true,
            trip,
          },
        };
      }

      case "end_trip": {
        const args = endTripSchema.parse(rawArgs ?? {});
        if (args.confirmed !== true) {
          return {
            tool: toolName,
            ok: true,
            data: {
              requiresConfirmation: true,
              action: "end_trip",
              summary: `End active trip ${args.tripId}`,
              payload: {
                tripId: args.tripId,
                modes: args.modes,
                stationsTouched: args.stationsTouched,
                fallbackDistanceKm: args.fallbackDistanceKm,
              },
            },
          };
        }

        if (!context.uid) {
          throw new AppError(
            "UNAUTHORIZED",
            401,
            "Sign in required to end a trip",
          );
        }

        const trip = await endTrip({
          uid: context.uid,
          tripId: args.tripId,
          modes: args.modes,
          stationsTouched: args.stationsTouched,
          fallbackDistanceKm: args.fallbackDistanceKm,
        });

        return {
          tool: toolName,
          ok: true,
          data: {
            confirmed: true,
            trip,
          },
        };
      }

      case "map_action": {
        const args = mapActionSchema.parse(rawArgs ?? {});
        return {
          tool: toolName,
          ok: true,
          data: {
            executed: true,
            directive: args,
          },
        };
      }
    }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return {
        tool: toolName,
        ok: false,
        error: {
          code: "INVALID_TOOL_ARGS",
          message: err.issues.map((i) => i.message).join("; "),
        },
      };
    }
    if (err instanceof AppError) {
      return {
        tool: toolName,
        ok: false,
        error: { code: err.code, message: err.message },
      };
    }
    logError(`Tools:${toolName}`, err);
    return {
      tool: toolName,
      ok: false,
      error: {
        code: "TOOL_EXECUTION_FAILED",
        message: "Tool execution failed unexpectedly",
      },
    };
  }
}
