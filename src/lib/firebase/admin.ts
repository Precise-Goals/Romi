import "server-only";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { hasFirebaseAdminConfig } from "@/lib/env";
import { AppError, logError } from "@/lib/errors";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/firebase/session";

export interface VerifiedAuthContext {
  uid: string;
  email?: string;
  signInProvider?: string;
  romiId?: string;
  onboardingComplete?: boolean;
  source: "bearer" | "session";
}

export function isFirebaseAdminConfigured(): boolean {
  return hasFirebaseAdminConfig();
}

export function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  if (!isFirebaseAdminConfigured()) {
    logError(
      "FirebaseAdmin",
      new Error("Firebase Admin credentials are not configured"),
    );
    throw new AppError(
      "FIREBASE_ADMIN_UNCONFIGURED",
      503,
      "Firebase Admin credentials are not configured",
    );
  }

  const projectId =
    process.env.FIREBASE_ADMIN_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.trim();
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();

  if (projectId && clientEmail && rawPrivateKey) {
    const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
      ...(storageBucket ? { storageBucket } : {}),
    });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    return initializeApp({
      credential: applicationDefault(),
      ...(projectId ? { projectId } : {}),
      ...(storageBucket ? { storageBucket } : {}),
    });
  }

  // Firebase Emulator mode (FIRESTORE_EMULATOR_HOST set without static service account)
  return initializeApp({
    projectId: projectId || "gdp-event-jmgah5",
    ...(storageBucket ? { storageBucket } : {}),
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

function readCookieValue(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    if (key !== name) {
      continue;
    }
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

export async function verifyBearerToken(
  authHeader: string | null,
): Promise<VerifiedAuthContext> {
  if (!authHeader || !/^bearer\s+/i.test(authHeader)) {
    throw new AppError("UNAUTHORIZED", 401, "Missing bearer token");
  }
  const idToken = authHeader.replace(/^bearer\s+/i, "").trim();
  if (!idToken) {
    throw new AppError("UNAUTHORIZED", 401, "Missing bearer token");
  }

  const auth = getAdminAuth();
  try {
    const decoded = await auth.verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      ...(decoded.email ? { email: decoded.email } : {}),
      ...(decoded.firebase?.sign_in_provider
        ? { signInProvider: decoded.firebase.sign_in_provider }
        : {}),
      source: "bearer",
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logError("FirebaseAuth", err);
    throw new AppError(
      "UNAUTHORIZED",
      401,
      "Invalid or expired authentication token",
    );
  }
}

export async function verifyBearerOrSession(
  request: Request,
): Promise<VerifiedAuthContext> {
  const authHeader = request.headers.get("authorization");
  if (authHeader && /^bearer\s+/i.test(authHeader)) {
    const idToken = authHeader.replace(/^bearer\s+/i, "").trim();
    if (!idToken) {
      throw new AppError("UNAUTHORIZED", 401, "Missing bearer token");
    }

    const auth = getAdminAuth();
    try {
      const decoded = await auth.verifyIdToken(idToken);
      return {
        uid: decoded.uid,
        ...(decoded.email ? { email: decoded.email } : {}),
        ...(decoded.firebase?.sign_in_provider
          ? { signInProvider: decoded.firebase.sign_in_provider }
          : {}),
        source: "bearer",
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      logError("FirebaseAuth", err);
      throw new AppError(
        "UNAUTHORIZED",
        401,
        "Invalid or expired authentication token",
      );
    }
  }

  const sessionToken = readCookieValue(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );
  if (sessionToken) {
    const session = await verifySessionToken(sessionToken);
    if (!session) {
      throw new AppError("UNAUTHORIZED", 401, "Invalid or expired session");
    }
    return {
      uid: session.uid,
      romiId: session.romiId,
      onboardingComplete: session.onboardingComplete,
      source: "session",
    };
  }

  throw new AppError("UNAUTHORIZED", 401, "Authentication required");
}
