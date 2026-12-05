import "server-only";
import crypto from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { AppError } from "@/lib/errors";
import { withIdempotency } from "@/lib/repositories/users";

export const SOS_EXPIRY_MS = 2 * 60 * 60 * 1000; // +2 hours

export interface SosEventRecord {
  id: string;
  userId: string;
  tripId: string | null;
  note: string | null;
  lat: number;
  lng: number;
  liveTokenHash: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  expiresAtMs: number;
  endedAt: string | null;
}

export interface CreateSosInput {
  uid: string;
  lat: number;
  lng: number;
  tripId?: string | null;
  note?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateSosResult {
  sosId: string;
  liveToken: string;
  livePath: string;
  lat: number;
  lng: number;
  active: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface PublicLiveSosView {
  sosId: string;
  lat: number;
  lng: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export function hashSosToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createSosEvent(
  input: CreateSosInput,
): Promise<CreateSosResult> {
  return withIdempotency(
    input.uid,
    input.idempotencyKey,
    "POST:/api/sos",
    async () => {
      const db = getAdminDb();
      const docRef = db.collection("sos_events").doc();
      const nowMs = Date.now();
      const createdAt = new Date(nowMs).toISOString();
      const expiresAtMs = nowMs + SOS_EXPIRY_MS;
      const expiresAt = new Date(expiresAtMs).toISOString();

      const liveToken = crypto.randomBytes(24).toString("base64url");
      const liveTokenHash = hashSosToken(liveToken);

      const record: SosEventRecord = {
        id: docRef.id,
        userId: input.uid,
        tripId: input.tripId ?? null,
        note: input.note ? input.note.trim() : null,
        lat: input.lat,
        lng: input.lng,
        liveTokenHash,
        active: true,
        createdAt,
        updatedAt: createdAt,
        expiresAt,
        expiresAtMs,
        endedAt: null,
      };

      await docRef.set(record);

      return {
        sosId: docRef.id,
        liveToken,
        livePath: `/live/${liveToken}`,
        lat: input.lat,
        lng: input.lng,
        active: true,
        createdAt,
        expiresAt,
      };
    },
  );
}

export async function updateSosLocation(input: {
  uid: string;
  sosId: string;
  lat: number;
  lng: number;
}): Promise<{ sosId: string; lat: number; lng: number; updatedAt: string }> {
  const db = getAdminDb();
  const docRef = db.collection("sos_events").doc(input.sosId);
  const snap = await docRef.get();

  if (!snap.exists) {
    throw new AppError("SOS_NOT_FOUND", 404, "SOS event not found");
  }

  const data = snap.data() as SosEventRecord;
  if (data.userId !== input.uid) {
    throw new AppError("FORBIDDEN", 403, "You do not own this SOS event");
  }
  if (!data.active || data.expiresAtMs <= Date.now()) {
    throw new AppError(
      "SOS_INACTIVE",
      409,
      "Cannot update location for an inactive or expired SOS event",
    );
  }

  const updatedAt = new Date().toISOString();
  await docRef.update({
    lat: input.lat,
    lng: input.lng,
    updatedAt,
  });

  return {
    sosId: input.sosId,
    lat: input.lat,
    lng: input.lng,
    updatedAt,
  };
}

export async function deactivateSosEvent(input: {
  uid: string;
  sosId: string;
}): Promise<{ sosId: string; active: false; endedAt: string }> {
  const db = getAdminDb();
  const docRef = db.collection("sos_events").doc(input.sosId);
  const snap = await docRef.get();

  if (!snap.exists) {
    throw new AppError("SOS_NOT_FOUND", 404, "SOS event not found");
  }

  const data = snap.data() as SosEventRecord;
  if (data.userId !== input.uid) {
    throw new AppError("FORBIDDEN", 403, "You do not own this SOS event");
  }

  const endedAt = data.endedAt ?? new Date().toISOString();
  await docRef.update({
    active: false,
    endedAt,
    updatedAt: endedAt,
  });

  return {
    sosId: input.sosId,
    active: false,
    endedAt,
  };
}

/**
 * Resolves a public live-SOS tracking token by SHA-256 hash while active and unexpired.
 * Never returns userId, liveTokenHash, or personal profile fields.
 */
export async function getLiveSosByToken(
  rawToken: string,
  nowMs: number = Date.now(),
): Promise<PublicLiveSosView | null> {
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  const db = getAdminDb();
  const tokenHash = hashSosToken(trimmed);
  const snap = await db
    .collection("sos_events")
    .where("liveTokenHash", "==", tokenHash)
    .where("active", "==", true)
    .limit(1)
    .get();

  const doc = snap.docs[0];
  if (!doc) return null;

  const data = doc.data() as SosEventRecord;
  if (!data.active) return null;

  const expiresMs =
    typeof data.expiresAtMs === "number"
      ? data.expiresAtMs
      : Date.parse(data.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return null;
  }

  return {
    sosId: doc.id,
    lat: data.lat,
    lng: data.lng,
    active: true,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    expiresAt: data.expiresAt,
  };
}

export async function listUserSosEvents(
  uid: string,
  limit: number = 25,
): Promise<Array<Omit<SosEventRecord, "liveTokenHash">>> {
  const db = getAdminDb();
  const snap = await db
    .collection("sos_events")
    .where("userId", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(Math.max(1, Math.min(100, limit)))
    .get();

  return snap.docs.map((doc) => {
    const data = { ...(doc.data() as Record<string, unknown>) };
    delete data.liveTokenHash;
    return {
      ...(data as Omit<SosEventRecord, "id" | "liveTokenHash">),
      id: doc.id,
    };
  });
}
