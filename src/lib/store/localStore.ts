import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface InMemUserDoc {
  uid: string;
  romiId?: string;
  currentPhase?: number;
  onboardingStatus?: string;
  createdAt?: string;
  updatedAt?: string;
  fullName?: string;
  firstName?: string;
  email?: string;
  authProvider?: string;
  phone?: string;
  permanentAddress?: {
    line1?: string;
    area?: string;
    city?: string;
    state?: string;
    pin?: string;
  };
  dob?: string;
  panMasked?: string;
  verifiedTravellerBadge?: boolean;
  designation?: string;
  designationDetail?: string;
  workplace?: string;
  preferredLanguage?: string;
  consentGiven?: boolean;
  trustedContact?: {
    id: string;
    name: string;
    phone: string;
    relationship?: string;
    createdAt: string;
  };
}

interface InMemStoreData {
  users: Record<string, InMemUserDoc>;
  romiIds: Record<string, { uid: string; romiId: string; createdAt: string }>;
  idempotency: Record<string, { uid: string; route: string; status: string; response?: unknown; createdAt: string; updatedAt: string }>;
}

const STORE_FILE = path.resolve(process.cwd(), ".romi-local-store.json");

function loadStore(): InMemStoreData {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      return JSON.parse(raw) as InMemStoreData;
    }
  } catch {
    // Ignore and return clean
  }
  return { users: {}, romiIds: {}, idempotency: {} };
}

function saveStore(data: InMemStoreData): void {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Ignore persistence failures
  }
}

const memoryStore: InMemStoreData = loadStore();

export const localUserStore = {
  getUser(uid: string): InMemUserDoc | null {
    return memoryStore.users[uid] ?? null;
  },

  setUser(uid: string, doc: Partial<InMemUserDoc>): InMemUserDoc {
    const existing = memoryStore.users[uid] ?? { uid };
    const merged: InMemUserDoc = { ...existing, ...doc, uid };
    memoryStore.users[uid] = merged;
    saveStore(memoryStore);
    return merged;
  },

  hasRomiId(romiId: string): boolean {
    return Boolean(memoryStore.romiIds[romiId]);
  },

  reserveRomiId(romiId: string, uid: string, createdAt: string): void {
    memoryStore.romiIds[romiId] = { uid, romiId, createdAt };
    saveStore(memoryStore);
  },

  getIdempotency(key: string): { status: string; response?: unknown } | null {
    return memoryStore.idempotency[key] ?? null;
  },

  setIdempotency(key: string, data: { uid: string; route: string; status: string; response?: unknown; createdAt: string; updatedAt: string }): void {
    memoryStore.idempotency[key] = data;
    saveStore(memoryStore);
  },

  deleteIdempotency(key: string): void {
    delete memoryStore.idempotency[key];
    saveStore(memoryStore);
  }
};
