import { describe, expect, it, vi } from "vitest";
import {
  AppError,
  errorResponse,
  logError,
  redactSensitive,
  redactString,
} from "@/lib/errors";

describe("errors & redaction", () => {
  it("constructs AppError with code, status, message, and details", () => {
    const err = new AppError("TEST_ERROR", 422, "Validation failed", {
      field: "pan",
    });

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe("AppError");
    expect(err.code).toBe("TEST_ERROR");
    expect(err.status).toBe(422);
    expect(err.message).toBe("Validation failed");
    expect(err.details).toEqual({ field: "pan" });
  });

  it("scrubs pan, email, phone, and nested sensitive keys in redactSensitive", () => {
    const input = {
      uid: "user_123",
      pan: "ABCDE1234F",
      email: "traveller@example.com",
      phone: "+919876543210",
      address: "FC Road, Pune",
      dob: "1998-04-12",
      nested: {
        mobile: "9876543210",
        apiKey: "secret-key-value",
        safeNote: "Pune Metro Aqua Line",
      },
      items: [{ token: "bearer-xyz" }, "normal-item"],
    };

    const redacted = redactSensitive(input) as Record<string, unknown>;

    expect(redacted.uid).toBe("user_123");
    expect(redacted.pan).toBe("[REDACTED]");
    expect(redacted.email).toBe("[REDACTED]");
    expect(redacted.phone).toBe("[REDACTED]");
    expect(redacted.address).toBe("[REDACTED]");
    expect(redacted.dob).toBe("[REDACTED]");
    expect(redacted.nested).toEqual({
      mobile: "[REDACTED]",
      apiKey: "[REDACTED]",
      safeNote: "Pune Metro Aqua Line",
    });
    expect(redacted.items).toEqual([{ token: "[REDACTED]" }, "normal-item"]);
  });

  it("scrubs AQ.*, sk_*, and PEM private key markers from strings and errors", () => {
    const fakeGemini = "AQ." + "AbCdEfGhIjKlMnOpQrSt";
    const fakeSarvam = "sk_" + "live_1234567890abcdef";
    const fakePem =
      "-----BEGIN " +
      "PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG\n-----END " +
      "PRIVATE KEY-----";

    expect(redactString(`gemini=${fakeGemini}`)).toBe("gemini=[REDACTED]");
    expect(redactString(`sarvam=${fakeSarvam}`)).toBe("sarvam=[REDACTED]");
    expect(redactString(`pem=${fakePem}`)).toBe("pem=[REDACTED]");

    const err = new AppError(
      "UPSTREAM_FAIL",
      502,
      `Upstream failed with ${fakeGemini} and ${fakeSarvam}`,
      { rawPem: fakePem },
    );

    const redactedErr = redactSensitive(err) as Record<string, unknown>;
    expect(redactedErr.code).toBe("UPSTREAM_FAIL");
    expect(redactedErr.status).toBe(502);
    expect(String(redactedErr.message)).not.toContain(fakeGemini);
    expect(String(redactedErr.message)).not.toContain(fakeSarvam);
    expect(String(redactedErr.message)).toContain("[REDACTED]");
    expect(redactedErr.details).toEqual({ rawPem: "[REDACTED]" });
  });

  it("handles Headers and circular references safely in redactSensitive", () => {
    const headers = new Headers({
      Authorization: "Bearer super-secret",
      "X-Request-Id": "req-1",
    });
    expect(redactSensitive(headers)).toEqual({
      authorization: "[REDACTED]",
      "x-request-id": "req-1",
    });

    const circular: Record<string, unknown> = { ok: true };
    circular.self = circular;
    expect(redactSensitive(circular)).toEqual({
      ok: true,
      self: "[Circular]",
    });
  });

  it("emits structured redacted JSON via console.error in logError", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fakeSarvam = "sk_" + "test_1234567890abcdef";

    logError("Saathi", new Error(`Failed with ${fakeSarvam}`), {
      pan: "ABCDE1234F",
      email: "user@romi.in",
      route: "/api/saathi",
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const call = spy.mock.calls[0];
    expect(call).toBeDefined();
    expect(call?.[0]).toBe("[Romi:Saathi]");

    const parsed = JSON.parse(String(call?.[1])) as {
      timestamp: string;
      level: string;
      scope: string;
      error: { message: string };
      meta: Record<string, unknown>;
    };

    expect(parsed.level).toBe("error");
    expect(parsed.scope).toBe("Saathi");
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(parsed.error.message).toBe("Failed with [REDACTED]");
    expect(parsed.meta).toEqual({
      pan: "[REDACTED]",
      email: "[REDACTED]",
      route: "/api/saathi",
    });
  });

  it("returns structured errorResponse without stack traces", async () => {
    const fakeGemini = "AQ." + "SecretLeak1234567890";
    const appErr = new AppError(
      "BAD_GATEWAY",
      502,
      `Upstream failure ${fakeGemini}`,
    );

    const res = errorResponse(appErr, "req-42");
    expect(res.status).toBe(502);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      error: {
        code: "BAD_GATEWAY",
        message: "Upstream failure [REDACTED]",
        requestId: "req-42",
      },
    });
    expect(JSON.stringify(body)).not.toContain("stack");

    const unknownErr = new Error("Internal database password leaked");
    const unknownRes = errorResponse(unknownErr, "req-99");
    expect(unknownRes.status).toBe(500);
    const unknownBody = (await unknownRes.json()) as Record<string, unknown>;
    expect(unknownBody).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
        requestId: "req-99",
      },
    });
    expect(JSON.stringify(unknownBody)).not.toContain("Internal database");
    expect(JSON.stringify(unknownBody)).not.toContain("stack");
  });
});
