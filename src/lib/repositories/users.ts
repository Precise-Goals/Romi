import "server-only";
import crypto from "node:crypto";
import {
  getAdminAuth,
  getAdminDb,
  getAdminStorage,
} from "@/lib/firebase/admin";
import { AppError, logError } from "@/lib/errors";
import {
  isFirestoreUnavailableError,
  localUserStore,
} from "@/lib/store/localStore";

export interface TrustedContactRecord {
  id: string;
  name: string;
  phone: string;
  relationship?: string;
  createdAt: string;
}

export interface UserProfileRecord {
  uid: string;
  romiId?: string;
  fullName?: string;
  firstName?: string;
  email?: string;
  phone?: string;
  permanentAddress?: {
    line1: string;
    area: string;
    city: string;
    state: string;
    pin: string;
  };
  dob?: string;
  panMasked?: string;
  verifiedTravellerBadge?: boolean;
  designation?: string;
  designationDetail?: string;
  workplace?: string;
  preferredLanguage?: "en" | "hi" | "mr";
  homeStation?: string;
  consentGiven?: boolean;
  onboardingStatus?: "in_progress" | "complete";
  createdAt?: string;
  updatedAt?: string;
}

export interface DpdpExportBundle {
  exportedAt: string;
  uid: string;
  profile: UserProfileRecord | null;
  trustedContacts: TrustedContactRecord[];
  trips: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  sosEvents: Array<Record<string, unknown>>;
  crowdReports: Array<Record<string, unknown>>;
  agentMessages: Array<Record<string, unknown>>;
}

function hashIdempotencyKey(route: string, key: string): string {
  return crypto
    .createHash("sha256")
    .update(`${route}:${key}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Executes a mutation idempotently backed by `idempotency_keys/{uid}_{hash}`.
 * Replays stored results for identical completed keys and cleans up on error.
 */
export async function withIdempotency<T>(
  uid: string,
  key: string | null | undefined,
  route: string,
  fn: () => Promise<T>,
): Promise<T> {
  const trimmedKey = typeof key === "string" ? key.trim() : "";
  if (!trimmedKey) {
    return fn();
  }

  const db = getAdminDb();
  const docId = `${uid}_${hashIdempotencyKey(route, trimmedKey)}`;
  const docRef = db.collection("idempotency_keys").doc(docId);
  const nowIso = new Date().toISOString();

  const txOutcome = await db.runTransaction<{
    found: boolean;
    response?: T;
  }>(async (tx) => {
    const snap = await tx.get(docRef);
    if (snap.exists) {
      const data = snap.data() as
        { status?: string; response?: T; updatedAt?: string } | undefined;
      if (data?.status === "completed") {
        return { found: true, response: data.response as T };
      }
      if (data?.status === "in_progress") {
        const ageMs = data.updatedAt
          ? Date.now() - Date.parse(data.updatedAt)
          : 0;
        if (Number.isFinite(ageMs) && ageMs < 60_000) {
          throw new AppError(
            "IDEMPOTENCY_CONFLICT",
            409,
            "An identical request is currently in progress",
          );
        }
      }
    }

    tx.set(docRef, {
      uid,
      route,
      status: "in_progress",
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    return { found: false };
  });

  if (txOutcome.found) {
    return txOutcome.response as T;
  }

  try {
    const result = await fn();
    await docRef.set(
      {
        uid,
        route,
        status: "completed",
        response: result,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    return result;
  } catch (err) {
    await docRef.delete().catch((cleanupErr) => {
      logError("Repo:IdempotencyCleanup", cleanupErr, { uid, route });
    });
    throw err;
  }
}

function sanitizeProfile(
  uid: string,
  raw: Record<string, unknown> | undefined,
): UserProfileRecord | null {
  if (!raw) return null;
  const copy: Record<string, unknown> = { ...raw, uid };
  delete copy.panEncrypted;
  delete copy.pan;
  if (
    typeof copy.firstName !== "string" ||
    copy.firstName.trim().length === 0
  ) {
    if (typeof copy.fullName === "string" && copy.fullName.trim().length > 0) {
      copy.firstName = copy.fullName.trim().split(/\s+/)[0];
    }
  }
  return copy as unknown as UserProfileRecord;
}

export async function getUserProfile(
  uid: string,
): Promise<UserProfileRecord | null> {
  try {
    const db = getAdminDb();
    const snap = await db.collection("users").doc(uid).get();
    if (snap.exists) {
      return sanitizeProfile(uid, snap.data() as Record<string, unknown>);
    }
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
  }
  const localUser = localUserStore.getUser(uid);
  return sanitizeProfile(
    uid,
    localUser ? (localUser as unknown as Record<string, unknown>) : undefined,
  );
}

export async function listTrustedContacts(
  uid: string,
): Promise<TrustedContactRecord[]> {
  try {
    const db = getAdminDb();
    const snap = await db
      .collection("users")
      .doc(uid)
      .collection("trusted_contacts")
      .orderBy("createdAt", "desc")
      .get();

    return snap.docs.map((doc) => ({
      id: doc.id,
      ...(doc.data() as Omit<TrustedContactRecord, "id">),
    }));
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
    return localUserStore.listTrustedContacts(uid);
  }
}

export async function addTrustedContact(
  uid: string,
  contact: { name: string; phone: string; relationship?: string },
): Promise<TrustedContactRecord> {
  try {
    const db = getAdminDb();
    const col = db.collection("users").doc(uid).collection("trusted_contacts");
    const docRef = col.doc();
    const record: TrustedContactRecord = {
      id: docRef.id,
      name: contact.name.trim(),
      phone: contact.phone.trim(),
      ...(contact.relationship
        ? { relationship: contact.relationship.trim() }
        : {}),
      createdAt: new Date().toISOString(),
    };
    await docRef.set(record);
    return record;
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
    return localUserStore.addTrustedContact(uid, contact);
  }
}

export async function removeTrustedContact(
  uid: string,
  contactId: string,
): Promise<void> {
  try {
    const db = getAdminDb();
    const docRef = db
      .collection("users")
      .doc(uid)
      .collection("trusted_contacts")
      .doc(contactId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new AppError("CONTACT_NOT_FOUND", 404, "Trusted contact not found");
    }
    await docRef.delete();
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
    const removed = localUserStore.removeTrustedContact(uid, contactId);
    if (!removed) {
      throw new AppError("CONTACT_NOT_FOUND", 404, "Trusted contact not found");
    }
  }
}

export async function exportUserData(uid: string): Promise<DpdpExportBundle> {
  try {
    const db = getAdminDb();

    const [
      profile,
      trustedContacts,
      tripsSnap,
      issuesSnap,
      sosSnap,
      crowdSnap,
      messagesSnap,
    ] = await Promise.all([
      getUserProfile(uid),
      listTrustedContacts(uid),
      db.collection("trips").where("userId", "==", uid).get(),
      db.collection("issues").where("userId", "==", uid).get(),
      db.collection("sos_events").where("userId", "==", uid).get(),
      db.collection("crowd_reports").where("userId", "==", uid).get(),
      db.collection("agent_messages").where("userId", "==", uid).get(),
    ]);

    const trips = await Promise.all(
      tripsSnap.docs.map(async (tripDoc) => {
        const pointsSnap = await tripDoc.ref
          .collection("points")
          .orderBy("ts", "asc")
          .get();
        return {
          id: tripDoc.id,
          ...tripDoc.data(),
          points: pointsSnap.docs.map((p) => ({ id: p.id, ...p.data() })),
        };
      }),
    );

    const issues = issuesSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    const sosEvents = sosSnap.docs.map((doc) => {
      const data = { ...doc.data() } as Record<string, unknown>;
      delete data.liveTokenHash;
      return { id: doc.id, ...data };
    });

    const crowdReports = crowdSnap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    const agentMessages = messagesSnap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return {
      exportedAt: new Date().toISOString(),
      uid,
      profile,
      trustedContacts,
      trips,
      issues,
      sosEvents,
      crowdReports,
      agentMessages,
    };
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
    const [profile, trustedContacts] = await Promise.all([
      getUserProfile(uid),
      listTrustedContacts(uid),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      uid,
      profile,
      trustedContacts,
      trips: [],
      issues: [],
      sosEvents: [],
      crowdReports: [],
      agentMessages: [],
    };
  }
}

async function deleteRefsInBatches(
  refs: FirebaseFirestore.DocumentReference[],
): Promise<void> {
  if (refs.length === 0) return;
  const db = getAdminDb();
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = db.batch();
    const chunk = refs.slice(i, i + CHUNK_SIZE);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/**
 * Full DPDP Act cascading account & telemetry deletion for a user.
 */
export async function deleteUserAccountData(uid: string): Promise<{
  deleted: true;
  uid: string;
  romiIdReleased: string | null;
}> {
  let romiId: string | null = null;
  try {
    const db = getAdminDb();
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    romiId =
      userSnap.exists && typeof userSnap.data()?.romiId === "string"
        ? (userSnap.data()?.romiId as string)
        : null;

    const [
      privateSnap,
      contactsSnap,
      tripsSnap,
      issuesSnap,
      sosSnap,
      crowdSnap,
      messagesSnap,
      idempotencySnap,
    ] = await Promise.all([
      userRef.collection("private").get(),
      userRef.collection("trusted_contacts").get(),
      db.collection("trips").where("userId", "==", uid).get(),
      db.collection("issues").where("userId", "==", uid).get(),
      db.collection("sos_events").where("userId", "==", uid).get(),
      db.collection("crowd_reports").where("userId", "==", uid).get(),
      db.collection("agent_messages").where("userId", "==", uid).get(),
      db.collection("idempotency_keys").where("uid", "==", uid).get(),
    ]);

    const refsToDelete: FirebaseFirestore.DocumentReference[] = [];

    for (const doc of privateSnap.docs) refsToDelete.push(doc.ref);
    for (const doc of contactsSnap.docs) refsToDelete.push(doc.ref);
    for (const tripDoc of tripsSnap.docs) {
      const pointsSnap = await tripDoc.ref.collection("points").get();
      for (const pt of pointsSnap.docs) refsToDelete.push(pt.ref);
      refsToDelete.push(tripDoc.ref);
    }
    for (const issueDoc of issuesSnap.docs) {
      refsToDelete.push(issueDoc.ref);
      refsToDelete.push(db.collection("public_issues_coarse").doc(issueDoc.id));
    }
    for (const doc of sosSnap.docs) refsToDelete.push(doc.ref);
    for (const doc of crowdSnap.docs) refsToDelete.push(doc.ref);
    for (const doc of messagesSnap.docs) refsToDelete.push(doc.ref);
    for (const doc of idempotencySnap.docs) refsToDelete.push(doc.ref);

    if (romiId) {
      refsToDelete.push(db.collection("romi_ids").doc(romiId));
    }
    refsToDelete.push(userRef);

    await deleteRefsInBatches(refsToDelete);
  } catch (err) {
    if (!isFirestoreUnavailableError(err)) {
      throw err;
    }
    romiId = localUserStore.deleteUser(uid);
  }

  // Best-effort cleanup of user Storage objects under issues/{uid}/
  try {
    const bucket = getAdminStorage().bucket();
    await bucket.deleteFiles({ prefix: `issues/${uid}/`, force: true });
  } catch (err) {
    logError("Repo:DeleteStorage", err, { uid });
  }

  // Delete Firebase Auth account (ignore if already removed)
  try {
    await getAdminAuth().deleteUser(uid);
  } catch (err) {
    const code = (err as { code?: string } | undefined)?.code;
    if (code !== "auth/user-not-found") {
      logError("Repo:DeleteAuthUser", err, { uid });
      throw new AppError(
        "ACCOUNT_DELETE_FAILED",
        500,
        "Failed to remove authentication account during profile deletion",
      );
    }
  }

  return {
    deleted: true,
    uid,
    romiIdReleased: romiId,
  };
}
