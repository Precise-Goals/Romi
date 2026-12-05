import { z } from "zod";
import { AppError, logError } from "@/lib/errors";

function emptyToUndefined(value: string | undefined): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
  z.string().min(1).optional(),
);

const optionalUrlString = z.preprocess(
  (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
  z.string().url().optional(),
);

const publicEnvSchema = z.object({
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().min(1),
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: optionalNonEmptyString,
  NEXT_PUBLIC_MAP_STYLE_URL: optionalUrlString,
  NEXT_PUBLIC_APP_URL: optionalUrlString,
});

const serverEnvSchema = z.object({
  NODE_ENV: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.enum(["development", "test", "production"]).default("development"),
  ),
  GCP_PROJECT_ID: optionalNonEmptyString,
  GCP_PROJECT_NUMBER: optionalNonEmptyString,
  GCP_REGION: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("asia-southeast1"),
  ),
  CLOUD_RUN_SERVICE: optionalNonEmptyString,
  PORT: optionalNonEmptyString,
  HOSTNAME: optionalNonEmptyString,
  FIREBASE_DATABASE_REGION: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("asia-southeast1"),
  ),
  FIREBASE_ADMIN_PROJECT_ID: optionalNonEmptyString,
  FIREBASE_ADMIN_CLIENT_EMAIL: optionalNonEmptyString,
  FIREBASE_ADMIN_PRIVATE_KEY: optionalNonEmptyString,
  GOOGLE_APPLICATION_CREDENTIALS: optionalNonEmptyString,
  FIRESTORE_EMULATOR_HOST: optionalNonEmptyString,
  FIREBASE_AUTH_EMULATOR_HOST: optionalNonEmptyString,
  FIREBASE_STORAGE_EMULATOR_HOST: optionalNonEmptyString,
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("gemini-2.5-flash"),
  ),
  GEMINI_LIVE_MODEL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("gemini-2.5-flash-native-audio-preview-12-2025"),
  ),
  SARVAM_API_KEY: optionalNonEmptyString,
  SARVAM_BASE_URL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().url().default("https://api.sarvam.ai"),
  ),
  SARVAM_CHAT_MODEL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("sarvam-105b"),
  ),
  SARVAM_STT_MODEL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("saarika:v2.5"),
  ),
  SARVAM_TTS_MODEL: z.preprocess(
    (val) => (typeof val === "string" ? emptyToUndefined(val) : val),
    z.string().min(1).default("bulbul:v3"),
  ),
  ORS_API_KEY: optionalNonEmptyString,
  PAN_ENCRYPTION_KEY: optionalNonEmptyString,
  SESSION_COOKIE_SECRET: optionalNonEmptyString,
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: optionalNonEmptyString,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getPublicEnv(): PublicEnv {
  // Direct property accesses ensure Turbopack/Next.js inlines NEXT_PUBLIC_* vars in client bundles.
  const raw = {
    NEXT_PUBLIC_FIREBASE_API_KEY: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    ),
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    ),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    ),
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    ),
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    ),
    NEXT_PUBLIC_FIREBASE_APP_ID: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    ),
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: emptyToUndefined(
      process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
    ),
    NEXT_PUBLIC_MAP_STYLE_URL: emptyToUndefined(
      process.env.NEXT_PUBLIC_MAP_STYLE_URL,
    ),
    NEXT_PUBLIC_APP_URL: emptyToUndefined(process.env.NEXT_PUBLIC_APP_URL),
  };

  const parsed = publicEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const missingKeys = parsed.error.issues.map((issue) =>
      issue.path.join("."),
    );
    logError(
      "Env",
      new Error("Missing or invalid public environment variables"),
      {
        keys: missingKeys,
      },
    );
    throw new AppError(
      "ENV_MISSING",
      500,
      `Missing or invalid public environment variables: ${missingKeys.join(", ")}`,
    );
  }

  return parsed.data;
}

export function getServerEnv(
  requiredKeys?: readonly (keyof ServerEnv)[],
): ServerEnv {
  if (typeof window !== "undefined") {
    throw new AppError(
      "ENV_MISSING",
      500,
      "Server environment variables cannot be accessed in the browser",
    );
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const invalidKeys = parsed.error.issues.map((issue) =>
      issue.path.join("."),
    );
    logError("Env", new Error("Invalid server environment variables"), {
      keys: invalidKeys,
    });
    throw new AppError(
      "ENV_MISSING",
      500,
      `Invalid server environment variables: ${invalidKeys.join(", ")}`,
    );
  }

  if (requiredKeys && requiredKeys.length > 0) {
    const missing = requiredKeys.filter((key) => {
      const value = parsed.data[key];
      return typeof value !== "string" || value.trim().length === 0;
    });
    if (missing.length > 0) {
      logError(
        "Env",
        new Error("Required server environment variables missing"),
        {
          keys: missing,
        },
      );
      throw new AppError(
        "ENV_MISSING",
        500,
        `Missing required server environment variables: ${missing.join(", ")}`,
      );
    }
  }

  return parsed.data;
}

export function hasFirebaseAdminConfig(): boolean {
  const hasServiceAccount =
    Boolean(emptyToUndefined(process.env.FIREBASE_ADMIN_PROJECT_ID)) &&
    Boolean(emptyToUndefined(process.env.FIREBASE_ADMIN_CLIENT_EMAIL)) &&
    Boolean(emptyToUndefined(process.env.FIREBASE_ADMIN_PRIVATE_KEY));

  const hasAdc = Boolean(
    emptyToUndefined(process.env.GOOGLE_APPLICATION_CREDENTIALS),
  );
  const hasEmulator = Boolean(
    emptyToUndefined(process.env.FIRESTORE_EMULATOR_HOST),
  );

  return hasServiceAccount || hasAdc || hasEmulator;
}

export function hasOrsConfig(): boolean {
  return Boolean(emptyToUndefined(process.env.ORS_API_KEY));
}

export function hasGeminiConfig(): boolean {
  return Boolean(emptyToUndefined(process.env.GEMINI_API_KEY));
}

export function hasSarvamConfig(): boolean {
  return Boolean(emptyToUndefined(process.env.SARVAM_API_KEY));
}

export function hasCryptoConfig(): boolean {
  const raw = emptyToUndefined(process.env.PAN_ENCRYPTION_KEY);
  if (!raw) {
    return false;
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return true;
  }

  const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+=*$/.test(normalized)) {
    return false;
  }

  return Buffer.from(normalized, "base64").length === 32;
}
