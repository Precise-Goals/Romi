import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from "firebase/analytics";
import { getAuth, type Auth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

const PII_KEYS = new Set([
  "pan",
  "email",
  "phone",
  "mobile",
  "address",
  "permanentaddress",
  "dob",
  "fullname",
  "lat",
  "lng",
  "romiid",
]);

let cachedDb: Firestore | null = null;
let cachedAnalytics: Analytics | null = null;
let analyticsInitialized = false;

function readPublicFirebaseConfig() {
  // Direct process.env.NEXT_PUBLIC_* property access required for Next.js/Turbopack client inlining.
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId =
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim();
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim();
  const measurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID?.trim();

  const missing: string[] = [];
  if (!apiKey) missing.push("NEXT_PUBLIC_FIREBASE_API_KEY");
  if (!authDomain) missing.push("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  if (!projectId) missing.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!storageBucket) missing.push("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET");
  if (!messagingSenderId)
    missing.push("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID");
  if (!appId) missing.push("NEXT_PUBLIC_FIREBASE_APP_ID");

  if (missing.length > 0) {
    const message = `Missing required Firebase client configuration: ${missing.join(", ")}`;
    console.error("[Romi:FirebaseClient]", JSON.stringify({ missing }));
    throw new Error(message);
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    ...(measurementId ? { measurementId } : {}),
  };
}

export function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  const config = readPublicFirebaseConfig();
  return initializeApp(config);
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export function getFirebaseStorage(): FirebaseStorage {
  return getStorage(getFirebaseApp());
}

export function getFirebaseDb(): Firestore {
  if (cachedDb) {
    return cachedDb;
  }

  const app = getFirebaseApp();

  if (typeof window === "undefined") {
    cachedDb = getFirestore(app);
    return cachedDb;
  }

  try {
    cachedDb = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback if Firestore was already initialized during HMR or duplicate module evaluation.
    cachedDb = getFirestore(app);
  }

  return cachedDb;
}

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === "undefined") {
    return null;
  }

  if (analyticsInitialized) {
    return cachedAnalytics;
  }

  try {
    const supported = await isAnalyticsSupported();
    if (!supported) {
      analyticsInitialized = true;
      cachedAnalytics = null;
      return null;
    }

    cachedAnalytics = getAnalytics(getFirebaseApp());
    analyticsInitialized = true;
    return cachedAnalytics;
  } catch (err) {
    console.error(
      "[Romi:FirebaseAnalytics]",
      JSON.stringify({
        message: err instanceof Error ? err.message : "Analytics init failed",
      }),
    );
    analyticsInitialized = true;
    cachedAnalytics = null;
    return null;
  }
}

function stripPiiParams(
  params: Record<string, unknown>,
  seen: WeakSet<object> = new WeakSet<object>(),
): Record<string, unknown> {
  if (seen.has(params)) {
    return {};
  }
  seen.add(params);

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (PII_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      sanitized[key] = stripPiiParams(value as Record<string, unknown>, seen);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export async function trackEvent(
  eventName: string,
  params?: Record<string, unknown>,
): Promise<void> {
  const analytics = await initFirebaseAnalytics();
  if (!analytics) {
    return;
  }

  const sanitizedParams = params ? stripPiiParams(params) : undefined;
  logEvent(analytics, eventName, sanitizedParams);
}
