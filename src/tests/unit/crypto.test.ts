import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptPan, encryptPan, maskPan } from "@/lib/crypto";
import { AppError } from "@/lib/errors";

const TEST_BASE64_KEY = crypto.randomBytes(32).toString("base64");
const TEST_HEX_KEY = crypto.randomBytes(32).toString("hex");

describe("PAN AES-256-GCM crypto", () => {
  const originalKey = process.env.PAN_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.PAN_ENCRYPTION_KEY = TEST_BASE64_KEY;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.PAN_ENCRYPTION_KEY;
    } else {
      process.env.PAN_ENCRYPTION_KEY = originalKey;
    }
  });

  it("encrypts and decrypts valid PAN ABCDE1234F via AES-256-GCM", () => {
    const encrypted = encryptPan("ABCDE1234F");

    expect(encrypted.keyVersion).toBe("v1");
    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.ciphertext).not.toContain("ABCDE1234F");
    expect(Buffer.from(encrypted.iv, "base64").length).toBe(12);
    expect(Buffer.from(encrypted.authTag, "base64").length).toBe(16);

    const decrypted = decryptPan(encrypted);
    expect(decrypted).toBe("ABCDE1234F");

    const encryptedAgain = encryptPan("ABCDE1234F");
    expect(encryptedAgain.iv).not.toBe(encrypted.iv);
    expect(encryptedAgain.ciphertext).not.toBe(encrypted.ciphertext);
  });

  it("supports 64-char hex PAN_ENCRYPTION_KEY", () => {
    process.env.PAN_ENCRYPTION_KEY = TEST_HEX_KEY;
    const encrypted = encryptPan("ABCDE1234F");
    expect(decryptPan(encrypted)).toBe("ABCDE1234F");
  });

  it("rejects invalid PAN formats with AppError(INVALID_PAN, 400)", () => {
    for (const invalid of ["abcde1234f", "1234567890", "ABCDE1234", ""]) {
      let caught: unknown;
      try {
        encryptPan(invalid);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).code).toBe("INVALID_PAN");
      expect((caught as AppError).status).toBe(400);
    }
  });

  it("rejects tampered ciphertext or authTag on decryptPan", () => {
    const encrypted = encryptPan("ABCDE1234F");
    const tamperedTag = Buffer.from(encrypted.authTag, "base64");
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0xff;

    let caught: unknown;
    try {
      decryptPan({
        ...encrypted,
        authTag: tamperedTag.toString("base64"),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("CRYPTO_DECRYPT_FAILED");
    expect((caught as AppError).status).toBe(500);
  });

  it("masks PAN as ABCDE****F and rejects invalid PAN in maskPan", () => {
    expect(maskPan("ABCDE1234F")).toBe("ABCDE****F");
    expect(maskPan("  abcde1234f  ")).toBe("ABCDE****F");

    expect(() => maskPan("INVALID")).toThrowError(AppError);
  });

  it("throws AppError(CRYPTO_UNCONFIGURED, 503) when PAN_ENCRYPTION_KEY is absent", () => {
    delete process.env.PAN_ENCRYPTION_KEY;

    let caught: unknown;
    try {
      encryptPan("ABCDE1234F");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("CRYPTO_UNCONFIGURED");
    expect((caught as AppError).status).toBe(503);
  });
});
