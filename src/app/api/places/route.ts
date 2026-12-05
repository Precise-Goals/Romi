import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  ALL_MOBILITY_CATEGORIES,
  findItemsByCategory,
  findNearestEmergency,
  type EmergencyCategory,
  type MobilityCategory,
} from "@/lib/data/puneData";
import { AppError, errorResponse, logError } from "@/lib/errors";

const EMERGENCY_CATEGORIES: readonly EmergencyCategory[] = [
  "hospital",
  "clinic",
  "pharmacy",
  "police",
];

const categorySet = new Set<string>(ALL_MOBILITY_CATEGORIES);
const emergencySet = new Set<string>(EMERGENCY_CATEGORIES);

const querySchema = z
  .object({
    categories: z.array(z.enum(ALL_MOBILITY_CATEGORIES)).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    radiusMeters: z.number().finite().min(50).max(50_000).optional(),
    stationId: z.string().trim().min(1).max(128).optional(),
    query: z.string().trim().min(1).max(120).optional(),
    bbox: z
      .tuple([
        z.number().finite().min(-180).max(180),
        z.number().finite().min(-90).max(90),
        z.number().finite().min(-180).max(180),
        z.number().finite().min(-90).max(90),
      ])
      .optional(),
    limit: z.number().int().min(1).max(200).default(40),
    emergency: z.boolean().default(false),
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
    if (val.emergency && (!hasLat || !hasLng)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "lat and lng are required when emergency=true",
        path: ["lat"],
      });
    }
    if (val.bbox && (val.bbox[0] >= val.bbox[2] || val.bbox[1] >= val.bbox[3])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "bbox must be ordered as minLng,minLat,maxLng,maxLat",
        path: ["bbox"],
      });
    }
  });

function parseNumberParam(raw: string | null, label: string): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new AppError("VALIDATION_ERROR", 400, `${label} must be a finite number`);
  }
  return parsed;
}

function parseCategoriesParam(raw: string | null): MobilityCategory[] | undefined {
  if (!raw || !raw.trim()) return undefined;
  const parts = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return undefined;
  for (const part of parts) {
    if (!categorySet.has(part)) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        `Unsupported category "${part}"`,
      );
    }
  }
  return parts as MobilityCategory[];
}

function parseBboxParam(
  raw: string | null,
): [number, number, number, number] | undefined {
  if (!raw || !raw.trim()) return undefined;
  const parts = raw.split(",").map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      "bbox must be 4 comma-separated numbers: minLng,minLat,maxLng,maxLat",
    );
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = request.headers.get("x-request-id") ?? undefined;
  try {
    const sp = request.nextUrl.searchParams;
    const rawCategories = sp.get("categories") ?? sp.get("category");
    const rawQuery = sp.get("q") ?? sp.get("query");
    const rawEmergency = sp.get("emergency")?.trim().toLowerCase();

    const candidate = {
      categories: parseCategoriesParam(rawCategories),
      lat: parseNumberParam(sp.get("lat"), "lat"),
      lng: parseNumberParam(sp.get("lng"), "lng"),
      radiusMeters: parseNumberParam(
        sp.get("radius") ?? sp.get("radiusMeters"),
        "radiusMeters",
      ),
      stationId: sp.get("stationId")?.trim() || undefined,
      query: rawQuery?.trim() || undefined,
      bbox: parseBboxParam(sp.get("bbox")),
      limit: parseNumberParam(sp.get("limit"), "limit") ?? 40,
      emergency: rawEmergency === "true" || rawEmergency === "1",
    };

    const parsed = querySchema.safeParse(candidate);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "Invalid places query parameters",
      );
    }

    const input = parsed.data;

    if (input.emergency && input.lat !== undefined && input.lng !== undefined) {
      const emergencyTypes = input.categories?.filter((c): c is EmergencyCategory =>
        emergencySet.has(c),
      );
      const items = await findNearestEmergency({
        lat: input.lat,
        lng: input.lng,
        types: emergencyTypes && emergencyTypes.length > 0 ? emergencyTypes : undefined,
        limit: input.limit,
      });

      return NextResponse.json(
        {
          items,
          count: items.length,
          mode: "emergency",
        },
        {
          status: 200,
          headers: { "Cache-Control": "public, max-age=60" },
        },
      );
    }

    const items = await findItemsByCategory({
      categories: input.categories,
      bbox: input.bbox,
      lat: input.lat,
      lng: input.lng,
      radiusMeters: input.radiusMeters,
      stationId: input.stationId,
      query: input.query,
      limit: input.limit,
    });

    return NextResponse.json(
      {
        items,
        count: items.length,
        mode: "places",
      },
      {
        status: 200,
        headers: { "Cache-Control": "public, max-age=60" },
      },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("PlacesAPI:GET", err, { requestId });
    } else {
      logError("PlacesAPI:GET", err, { requestId, code: err.code });
    }
    return errorResponse(err, requestId);
  }
}
