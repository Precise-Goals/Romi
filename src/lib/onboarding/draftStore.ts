import { logError } from "@/lib/errors";
import type {
  AuthProvider,
  Designation,
  PermanentAddress,
  TrustedContact,
} from "@/lib/validators/onboarding";

const DB_NAME = "romi_onboarding_v1";
const DB_VERSION = 1;
const STORE_NAME = "drafts";

export interface OnboardingDraft {
  uid: string;
  romiId?: string;
  currentPhase: number;
  onboardingStatus: "in_progress" | "blocked_underage" | "complete";
  updatedAt?: string;
  fullName: string;
  email: string;
  authProvider?: AuthProvider;
  authLinked?: boolean;
  phone: string;
  permanentAddress: PermanentAddress;
  dob: string;
  designation: Designation;
  workplace?: string;
  trustedContact?: TrustedContact;
  consentGiven: boolean;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "uid" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open onboarding draft DB"));
  });
}

/**
 * Strips any PAN fields defensively so unencrypted PAN is never persisted locally.
 */
export function sanitizeDraftForStorage(
  draft: OnboardingDraft,
): OnboardingDraft {
  const clone: Record<string, unknown> = { ...draft };
  delete clone.pan;
  delete clone.panEncrypted;
  return clone as unknown as OnboardingDraft;
}

export async function saveOnboardingDraft(
  draft: OnboardingDraft,
): Promise<void> {
  if (!isIndexedDbAvailable() || !draft.uid) {
    return;
  }

  const sanitized = sanitizeDraftForStorage(draft);
  let db: IDBDatabase | null = null;

  try {
    db = await openDraftDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(sanitized);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to save onboarding draft"));
    });
  } catch (err) {
    logError("DraftStore:Save", err, { uid: draft.uid });
  } finally {
    db?.close();
  }
}

export async function loadOnboardingDraft(
  uid: string,
): Promise<OnboardingDraft | null> {
  if (!isIndexedDbAvailable() || !uid) {
    return null;
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();
    const record = await new Promise<OnboardingDraft | null>(
      (resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(uid);
        req.onsuccess = () =>
          resolve((req.result as OnboardingDraft | undefined) ?? null);
        req.onerror = () =>
          reject(req.error ?? new Error("Failed to load onboarding draft"));
      },
    );
    return record ? sanitizeDraftForStorage(record) : null;
  } catch (err) {
    logError("DraftStore:Load", err, { uid });
    return null;
  } finally {
    db?.close();
  }
}

export async function clearOnboardingDraft(uid: string): Promise<void> {
  if (!isIndexedDbAvailable() || !uid) {
    return;
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(uid);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to clear onboarding draft"));
    });
  } catch (err) {
    logError("DraftStore:Clear", err, { uid });
  } finally {
    db?.close();
  }
}
