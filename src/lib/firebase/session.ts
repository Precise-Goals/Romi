import { z } from "zod";
import { AppError, logError } from "@/lib/errors";

export const SESSION_COOKIE_NAME = "__session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionPayload {
  uid: string;
  romiId: string;
  onboardingComplete: boolean;
  exp: number;
}

const sessionPayloadSchema = z.object({
  uid: z.string().min(1),
  romiId: z.string(),
  onboardingComplete: z.boolean(),
  exp: z.number().int().positive(),
});

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getSessionSecret(): string {
  const secret = process.env.SESSION_COOKIE_SECRET?.trim();
  if (!secret) {
    logError("Session", new Error("SESSION_COOKIE_SECRET is not configured"));
    throw new AppError(
      "SESSION_SECRET_UNCONFIGURED",
      503,
      "Session cookie secret is not configured",
    );
  }
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const padded =
    value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new AppError(
      "SESSION_CRYPTO_UNAVAILABLE",
      500,
      "Web Crypto API is unavailable",
    );
  }

  return subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signSessionToken(
  payload: Omit<SessionPayload, "exp"> & { exp?: number },
  ttlSeconds: number = SESSION_TTL_SECONDS,
): Promise<string> {
  const secret = getSessionSecret();
  const fullPayload: SessionPayload = {
    uid: payload.uid,
    romiId: payload.romiId,
    onboardingComplete: payload.onboardingComplete,
    exp: payload.exp ?? Math.floor(Date.now() / 1000) + ttlSeconds,
  };

  const validated = sessionPayloadSchema.parse(fullPayload);
  const payloadB64 = toBase64Url(textEncoder.encode(JSON.stringify(validated)));
  const key = await importHmacKey(secret);
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(payloadB64),
  );
  const sigB64 = toBase64Url(new Uint8Array(signature));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  const secret = getSessionSecret();

  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const payloadB64 = parts[0];
  const sigB64 = parts[1];
  if (!payloadB64 || !sigB64) {
    return null;
  }

  const sigBytes = fromBase64Url(sigB64);
  const payloadBytes = fromBase64Url(payloadB64);
  if (!sigBytes || !payloadBytes) {
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const isValid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      textEncoder.encode(payloadB64),
    );
    if (!isValid) {
      return null;
    }

    const parsedJson: unknown = JSON.parse(textDecoder.decode(payloadBytes));
    const parsed = sessionPayloadSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return null;
    }

    if (parsed.data.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

export function buildSessionCookieHeader(
  token: string,
  maxAgeSeconds: number = SESSION_TTL_SECONDS,
): string {
  const secureFlag = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}${secureFlag}`;
}

export function clearSessionCookieHeader(): string {
  const secureFlag = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}
