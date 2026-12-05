import { z } from "zod";
import { AppError } from "@/lib/errors";

export const PUNE_LAT_MIN = 18.4;
export const PUNE_LAT_MAX = 18.65;
export const PUNE_LNG_MIN = 73.72;
export const PUNE_LNG_MAX = 74.0;

export const PUNE_BBOX = {
  minLat: PUNE_LAT_MIN,
  maxLat: PUNE_LAT_MAX,
  minLng: PUNE_LNG_MIN,
  maxLng: PUNE_LNG_MAX,
} as const;

export const PUNE_OVERPASS_BBOX = [
  PUNE_LAT_MIN,
  PUNE_LNG_MIN,
  PUNE_LAT_MAX,
  PUNE_LNG_MAX,
] as const;

export const latLngSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export type LatLng = z.infer<typeof latLngSchema>;

export const puneLatLngSchema = z.object({
  lat: z
    .number()
    .finite()
    .min(PUNE_LAT_MIN, `Latitude must be >= ${PUNE_LAT_MIN}`)
    .max(PUNE_LAT_MAX, `Latitude must be <= ${PUNE_LAT_MAX}`),
  lng: z
    .number()
    .finite()
    .min(PUNE_LNG_MIN, `Longitude must be >= ${PUNE_LNG_MIN}`)
    .max(PUNE_LNG_MAX, `Longitude must be <= ${PUNE_LNG_MAX}`),
});

export type PuneLatLng = z.infer<typeof puneLatLngSchema>;

export function isWithinPuneBbox(point: LatLng): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= PUNE_BBOX.minLat &&
    point.lat <= PUNE_BBOX.maxLat &&
    point.lng >= PUNE_BBOX.minLng &&
    point.lng <= PUNE_BBOX.maxLng
  );
}

export const INDIAN_MOBILE_DIGITS_REGEX = /^[6-9]\d{9}$/;
export const INDIAN_E164_REGEX = /^\+91[6-9]\d{9}$/;

export function tryNormalizeIndianPhone(input: string): string | null {
  if (typeof input !== "string") {
    return null;
  }

  let cleaned = input.trim().replace(/[\s-]+/g, "");

  if (cleaned.startsWith("+91")) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.length === 12 && cleaned.startsWith("91")) {
    cleaned = cleaned.slice(2);
  }

  if (cleaned.startsWith("0")) {
    cleaned = cleaned.slice(1);
  }

  if (!INDIAN_MOBILE_DIGITS_REGEX.test(cleaned)) {
    return null;
  }

  return `+91${cleaned}`;
}

export function normalizeIndianPhone(input: string): string {
  const normalized = tryNormalizeIndianPhone(input);
  if (!normalized) {
    throw new AppError(
      "INVALID_PHONE",
      400,
      "Enter a valid 10-digit Indian mobile number (+91)",
    );
  }
  return normalized;
}

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency key must be at least 8 characters")
  .max(128, "Idempotency key must be at most 128 characters");

export type IdempotencyKey = z.infer<typeof idempotencyKeySchema>;
