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
  homeStation?: string;
  consentGiven?: boolean;
  trustedContact?: {
    id: string;
    name: string;
    phone: string;
    relationship?: string;
    createdAt: string;
  };
  trustedContacts?: Array<{
    id: string;
    name: string;
    phone: string;
    relationship?: string;
    createdAt: string;
  }>;
}

export function isFirestoreUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return (
    msg.includes("PERMISSION_DENIED") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("Cloud Firestore API has not been used") ||
    msg.includes("disabled") ||
    msg.includes("database (default) does not exist") ||
    msg.includes("UNAUTHENTICATED")
  );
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
  },

  listTrustedContacts(uid: string): Array<{
    id: string;
    name: string;
    phone: string;
    relationship?: string;
    createdAt: string;
  }> {
    const user = memoryStore.users[uid];
    if (!user) return [];
    const list = Array.isArray(user.trustedContacts)
      ? [...user.trustedContacts]
      : [];
    if (
      user.trustedContact &&
      !list.some((c) => c.id === user.trustedContact?.id)
    ) {
      list.push(user.trustedContact);
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  addTrustedContact(
    uid: string,
    contact: { name: string; phone: string; relationship?: string },
  ): {
    id: string;
    name: string;
    phone: string;
    relationship?: string;
    createdAt: string;
  } {
    const user = memoryStore.users[uid] ?? { uid };
    const existing = Array.isArray(user.trustedContacts)
      ? [...user.trustedContacts]
      : [];
    const record = {
      id: crypto.randomUUID(),
      name: contact.name.trim(),
      phone: contact.phone.trim(),
      ...(contact.relationship?.trim()
        ? { relationship: contact.relationship.trim() }
        : {}),
      createdAt: new Date().toISOString(),
    };
    existing.unshift(record);
    memoryStore.users[uid] = { ...user, uid, trustedContacts: existing };
    saveStore(memoryStore);
    return record;
  },

  removeTrustedContact(uid: string, contactId: string): boolean {
    const user = memoryStore.users[uid];
    if (!user) return false;
    let removed = false;
    const nextList = Array.isArray(user.trustedContacts)
      ? user.trustedContacts.filter((c) => {
          if (c.id === contactId) {
            removed = true;
            return false;
          }
          return true;
        })
      : [];
    const nextUser: InMemUserDoc = { ...user, trustedContacts: nextList };
    if (user.trustedContact?.id === contactId) {
      delete nextUser.trustedContact;
      removed = true;
    }
    if (!removed) return false;
    memoryStore.users[uid] = nextUser;
    saveStore(memoryStore);
    return true;
  },

  deleteUser(uid: string): string | null {
    const user = memoryStore.users[uid];
    const romiId = typeof user?.romiId === "string" ? user.romiId : null;
    delete memoryStore.users[uid];
    if (romiId && memoryStore.romiIds[romiId]?.uid === uid) {
      delete memoryStore.romiIds[romiId];
    }
    for (const [key, entry] of Object.entries(memoryStore.idempotency)) {
      if (entry.uid === uid) {
        delete memoryStore.idempotency[key];
      }
    }
    saveStore(memoryStore);
    return romiId;
  },
};
