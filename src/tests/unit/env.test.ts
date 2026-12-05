import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { getPublicEnv, getServerEnv } from "@/lib/env";

const REQUIRED_PUBLIC_ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "test-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "gdp-event-jmgah5.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "gdp-event-jmgah5",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "gdp-event-jmgah5.firebasestorage.app",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "1234567890",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:1234567890:web:abcdef",
};

describe("env validation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it("returns validated public env when all required NEXT_PUBLIC_FIREBASE_* vars are set", () => {
    Object.assign(process.env, REQUIRED_PUBLIC_ENV, {
      NEXT_PUBLIC_MAP_STYLE_URL: "https://tiles.openfreemap.org/styles/liberty",
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3000",
    });

    const pub = getPublicEnv();
    expect(pub.NEXT_PUBLIC_FIREBASE_PROJECT_ID).toBe("gdp-event-jmgah5");
    expect(pub.NEXT_PUBLIC_FIREBASE_API_KEY).toBe("test-api-key");
    expect(pub.NEXT_PUBLIC_MAP_STYLE_URL).toBe(
      "https://tiles.openfreemap.org/styles/liberty",
    );
  });

  it("throws AppError(ENV_MISSING, 500) when required public env vars are missing", () => {
    delete process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    let caught: unknown;
    try {
      getPublicEnv();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("ENV_MISSING");
    expect((caught as AppError).status).toBe(500);
    expect((caught as AppError).message).toContain(
      "NEXT_PUBLIC_FIREBASE_API_KEY",
    );
  });

  it("returns validated server env with defaults when running on server", () => {
    vi.stubGlobal("window", undefined);
    delete process.env.GCP_REGION;
    delete process.env.GEMINI_MODEL;
    process.env.ORS_API_KEY = "ors-test-key";

    const env = getServerEnv(["ORS_API_KEY"]);
    expect(env.GCP_REGION).toBe("asia-southeast1");
    expect(env.GEMINI_MODEL).toBe("gemini-2.5-flash");
    expect(env.SARVAM_CHAT_MODEL).toBe("sarvam-105b");
    expect(env.ORS_API_KEY).toBe("ors-test-key");
  });

  it("throws AppError(ENV_MISSING, 500) when requested required server keys are missing", () => {
    vi.stubGlobal("window", undefined);
    delete process.env.PAN_ENCRYPTION_KEY;
    process.env.SESSION_COOKIE_SECRET = "   ";

    let caught: unknown;
    try {
      getServerEnv(["PAN_ENCRYPTION_KEY", "SESSION_COOKIE_SECRET"]);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("ENV_MISSING");
    expect((caught as AppError).status).toBe(500);
    expect((caught as AppError).message).toContain("PAN_ENCRYPTION_KEY");
    expect((caught as AppError).message).toContain("SESSION_COOKIE_SECRET");
  });

  it("throws AppError(ENV_MISSING, 500) if getServerEnv is called in browser context", () => {
    vi.stubGlobal("window", {});

    let caught: unknown;
    try {
      getServerEnv();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("ENV_MISSING");
    expect((caught as AppError).status).toBe(500);
  });
});
