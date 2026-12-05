import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockLogEvent = vi.fn();
const mockGetAnalytics = vi.fn(() => ({ app: "mock-analytics" }));
const mockIsAnalyticsSupported = vi.fn(async () => true);

vi.mock("firebase/app", () => ({
  getApp: vi.fn(() => ({ name: "[DEFAULT]" })),
  getApps: vi.fn(() => [{ name: "[DEFAULT]" }]),
  initializeApp: vi.fn(() => ({ name: "[DEFAULT]" })),
}));

vi.mock("firebase/analytics", () => ({
  getAnalytics: mockGetAnalytics,
  isSupported: mockIsAnalyticsSupported,
  logEvent: mockLogEvent,
}));

vi.mock("firebase/auth", () => ({
  getAuth: vi.fn(() => ({})),
}));

vi.mock("firebase/firestore", () => ({
  getFirestore: vi.fn(() => ({})),
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
}));

vi.mock("firebase/storage", () => ({
  getStorage: vi.fn(() => ({})),
}));

describe("firebase client, admin & session", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
    mockLogEvent.mockClear();
    mockGetAnalytics.mockClear();
    mockIsAnalyticsSupported.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it("returns null from initFirebaseAnalytics() when window is undefined (SSR safe)", async () => {
    vi.stubGlobal("window", undefined);
    const { initFirebaseAnalytics } = await import("@/lib/firebase/client");

    const analytics = await initFirebaseAnalytics();
    expect(analytics).toBeNull();
    expect(mockIsAnalyticsSupported).not.toHaveBeenCalled();
  });

  it("strips PII keys (pan, email, phone, address, dob, lat, lng) in trackEvent", async () => {
    const { trackEvent } = await import("@/lib/firebase/client");

    await trackEvent("onboarding_checkpoint", {
      phase: 6,
      mode: "metro",
      pan: "ABCDE1234F",
      email: "user@romi.in",
      phone: "+919876543210",
      address: "Shivajinagar, Pune",
      dob: "1996-05-20",
      lat: 18.5204,
      lng: 73.8567,
      nested: {
        phone: "9999999999",
        stationCode: "CC",
      },
    });

    expect(mockLogEvent).toHaveBeenCalledTimes(1);
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.anything(),
      "onboarding_checkpoint",
      {
        phase: 6,
        mode: "metro",
        nested: {
          stationCode: "CC",
        },
      },
    );
  });

  it("throws 503 FIREBASE_ADMIN_UNCONFIGURED when admin credentials are absent", async () => {
    delete process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    delete process.env.FIREBASE_ADMIN_PRIVATE_KEY;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.FIRESTORE_EMULATOR_HOST;

    const { AppError } = await import("@/lib/errors");
    const { getAdminApp, getAdminDb, isFirebaseAdminConfigured } =
      await import("@/lib/firebase/admin");

    expect(isFirebaseAdminConfigured()).toBe(false);

    let caughtApp: unknown;
    try {
      getAdminApp();
    } catch (err) {
      caughtApp = err;
    }

    expect(caughtApp).toBeInstanceOf(AppError);
    expect((caughtApp as InstanceType<typeof AppError>).code).toBe(
      "FIREBASE_ADMIN_UNCONFIGURED",
    );
    expect((caughtApp as InstanceType<typeof AppError>).status).toBe(503);

    let caughtDb: unknown;
    try {
      getAdminDb();
    } catch (err) {
      caughtDb = err;
    }

    expect(caughtDb).toBeInstanceOf(AppError);
    expect((caughtDb as InstanceType<typeof AppError>).code).toBe(
      "FIREBASE_ADMIN_UNCONFIGURED",
    );
    expect((caughtDb as InstanceType<typeof AppError>).status).toBe(503);
  });

  it("signs, verifies, and rejects tampered or expired session tokens", async () => {
    process.env.SESSION_COOKIE_SECRET = "test-session-secret-32-bytes-minimum";

    const { signSessionToken, verifySessionToken } =
      await import("@/lib/firebase/session");

    const token = await signSessionToken({
      uid: "uid-pune-01",
      romiId: "ROMI-PUN-9X4K2M",
      onboardingComplete: true,
    });

    expect(token.split(".")).toHaveLength(2);

    const verified = await verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.uid).toBe("uid-pune-01");
    expect(verified?.romiId).toBe("ROMI-PUN-9X4K2M");
    expect(verified?.onboardingComplete).toBe(true);
    expect(verified?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // Tamper payload segment
    const [payloadB64, sigB64] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        uid: "uid-attacker",
        romiId: "ROMI-PUN-000000",
        onboardingComplete: true,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString("base64url");

    expect(await verifySessionToken(`${tamperedPayload}.${sigB64}`)).toBeNull();

    // Tamper signature segment
    const flippedSig =
      (sigB64?.[0] === "A" ? "B" : "A") + (sigB64?.slice(1) ?? "");
    expect(await verifySessionToken(`${payloadB64}.${flippedSig}`)).toBeNull();

    // Expired token
    const expiredToken = await signSessionToken({
      uid: "uid-pune-01",
      romiId: "ROMI-PUN-9X4K2M",
      onboardingComplete: false,
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    expect(await verifySessionToken(expiredToken)).toBeNull();
  });

  it("throws 503 SESSION_SECRET_UNCONFIGURED when SESSION_COOKIE_SECRET is absent", async () => {
    delete process.env.SESSION_COOKIE_SECRET;
    const { AppError } = await import("@/lib/errors");
    const { signSessionToken } = await import("@/lib/firebase/session");

    let caught: unknown;
    try {
      await signSessionToken({
        uid: "uid-1",
        romiId: "ROMI-PUN-AAAAAA",
        onboardingComplete: false,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as InstanceType<typeof AppError>).code).toBe(
      "SESSION_SECRET_UNCONFIGURED",
    );
    expect((caught as InstanceType<typeof AppError>).status).toBe(503);
  });
});
