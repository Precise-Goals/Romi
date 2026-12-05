import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, logError } from "@/lib/errors";
import { latLngSchema } from "@/lib/validators/common";

const PUNE_CENTER = { lat: 18.5204, lng: 73.8567 };
const UPSTREAM_TIMEOUT_MS = 8_000;

const weatherQuerySchema = z
  .object({
    lat: latLngSchema.shape.lat.optional(),
    lng: latLngSchema.shape.lng.optional(),
  })
  .superRefine((val, ctx) => {
    const hasLat = val.lat !== undefined;
    const hasLng = val.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both lat and lng must be provided together",
        path: [hasLat ? "lng" : "lat"],
      });
    }
  });

function describeWmoCode(code: number): {
  condition: string;
  category: "clear" | "cloudy" | "fog" | "rain" | "storm";
} {
  if (code === 0) return { condition: "Clear sky", category: "clear" };
  if (code <= 3) return { condition: "Partly cloudy", category: "cloudy" };
  if (code === 45 || code === 48) return { condition: "Hazy / Fog", category: "fog" };
  if (code >= 51 && code <= 67) return { condition: "Rain", category: "rain" };
  if (code >= 80 && code <= 82) return { condition: "Rain showers", category: "rain" };
  if (code >= 95) return { condition: "Thunderstorm", category: "storm" };
  return { condition: "Overcast", category: "cloudy" };
}

interface OpenAqStationSummary {
  available: boolean;
  locationName?: string;
  distanceMeters?: number;
  pm25?: number;
  pm10?: number;
  aqiCategory?: string;
  measuredAt?: string;
  source: "openaq";
}

function classifyPm25India(pm25: number): string {
  if (pm25 <= 30) return "Good";
  if (pm25 <= 60) return "Satisfactory";
  if (pm25 <= 90) return "Moderate";
  if (pm25 <= 120) return "Poor";
  if (pm25 <= 250) return "Very Poor";
  return "Severe";
}

async function fetchOpenAqSummary(
  lat: number,
  lng: number,
  signal: AbortSignal,
): Promise<OpenAqStationSummary> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });

  try {
    const apiKey = process.env.OPENAQ_API_KEY?.trim();
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (apiKey) {
      headers["X-API-Key"] = apiKey;
    }

    const url = `https://api.openaq.org/v3/locations?coordinates=${lat.toFixed(4)},${lng.toFixed(4)}&radius=25000&limit=5`;
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      logError(
        "WeatherAPI:OpenAQ",
        new Error(`OpenAQ HTTP ${res.status}`),
        { status: res.status },
      );
      return { available: false, source: "openaq" };
    }

    const data = (await res.json()) as {
      results?: Array<{
        id?: number;
        name?: string;
        distance?: number;
        datetimeLast?: { utc?: string };
        sensors?: Array<{
          id?: number;
          parameter?: { name?: string };
          latest?: { value?: number; datetime?: { utc?: string } };
        }>;
      }>;
    };

    const first = data.results?.[0];
    if (!first) {
      return { available: false, source: "openaq" };
    }

    const pm25Sensor = first.sensors?.find(
      (s) => s.parameter?.name?.toLowerCase() === "pm25",
    );
    const pm10Sensor = first.sensors?.find(
      (s) => s.parameter?.name?.toLowerCase() === "pm10",
    );
    const pm25 =
      typeof pm25Sensor?.latest?.value === "number"
        ? Number(pm25Sensor.latest.value.toFixed(1))
        : undefined;
    const pm10 =
      typeof pm10Sensor?.latest?.value === "number"
        ? Number(pm10Sensor.latest.value.toFixed(1))
        : undefined;

    return {
      available: pm25 !== undefined || pm10 !== undefined,
      locationName: first.name,
      distanceMeters:
        typeof first.distance === "number" ? Math.round(first.distance) : undefined,
      pm25,
      pm10,
      aqiCategory: pm25 !== undefined ? classifyPm25India(pm25) : undefined,
      measuredAt:
        pm25Sensor?.latest?.datetime?.utc ?? first.datetimeLast?.utc,
      source: "openaq",
    };
  } catch (err) {
    logError("WeatherAPI:OpenAQ", err);
    return { available: false, source: "openaq" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

async function fetchOpenMeteo(
  lat: number,
  lng: number,
  signal: AbortSignal,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lat.toFixed(4));
    url.searchParams.set("longitude", lng.toFixed(4));
    url.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
    );
    url.searchParams.set("timezone", "Asia/Kolkata");

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!res.ok) {
      const snippet = await res.text().catch(() => "");
      logError(
        "WeatherAPI:OpenMeteo",
        new Error(`Open-Meteo HTTP ${res.status}: ${snippet.slice(0, 160)}`),
        { status: res.status },
      );
      throw new AppError(
        "WEATHER_UPSTREAM_ERROR",
        502,
        `Open-Meteo returned HTTP ${res.status}`,
      );
    }

    const payload = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };

    if (!payload.current || typeof payload.current.temperature_2m !== "number") {
      logError(
        "WeatherAPI:OpenMeteo",
        new Error("Invalid Open-Meteo response shape"),
      );
      throw new AppError(
        "WEATHER_UPSTREAM_ERROR",
        502,
        "Open-Meteo returned an unexpected weather payload",
      );
    }

    const c = payload.current;
    const wmoCode = typeof c.weather_code === "number" ? c.weather_code : 0;
    const { condition, category } = describeWmoCode(wmoCode);

    return {
      temperatureC: Number(c.temperature_2m!.toFixed(1)),
      apparentTemperatureC:
        typeof c.apparent_temperature === "number"
          ? Number(c.apparent_temperature.toFixed(1))
          : Number(c.temperature_2m!.toFixed(1)),
      humidityPercent:
        typeof c.relative_humidity_2m === "number"
          ? Math.round(c.relative_humidity_2m)
          : null,
      precipitationMm:
        typeof c.precipitation === "number"
          ? Number(c.precipitation.toFixed(1))
          : 0,
      windSpeedKmh:
        typeof c.wind_speed_10m === "number"
          ? Number(c.wind_speed_10m.toFixed(1))
          : null,
      weatherCode: wmoCode,
      condition,
      category,
      observedAt: c.time ?? new Date().toISOString(),
      source: "open-meteo" as const,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    logError("WeatherAPI:OpenMeteo", err);
    throw new AppError(
      "WEATHER_UPSTREAM_ERROR",
      502,
      "Failed to fetch live Pune weather from Open-Meteo",
    );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const sp = request.nextUrl.searchParams;
    const rawLat = sp.get("lat")?.trim();
    const rawLng = sp.get("lng")?.trim();

    const parsed = weatherQuerySchema.safeParse({
      lat: rawLat ? Number(rawLat) : undefined,
      lng: rawLng ? Number(rawLng) : undefined,
    });

    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid weather coordinates",
      );
    }

    const lat = parsed.data.lat ?? PUNE_CENTER.lat;
    const lng = parsed.data.lng ?? PUNE_CENTER.lng;

    const [weather, airQuality] = await Promise.all([
      fetchOpenMeteo(lat, lng, request.signal),
      fetchOpenAqSummary(lat, lng, request.signal),
    ]);

    return NextResponse.json(
      {
        location: {
          city: "Pune",
          lat,
          lng,
        },
        weather,
        airQuality,
        advisories: {
          rain: weather.precipitationMm > 0 || weather.category === "rain" || weather.category === "storm",
          heat: weather.apparentTemperatureC >= 37,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "public, max-age=300" },
      },
    );
  } catch (err) {
    logError("WeatherAPI:GET", err, { requestId });
    return errorResponse(err, requestId);
  }
}
