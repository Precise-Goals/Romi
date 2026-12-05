import "server-only";
import crypto from "node:crypto";
import { AppError, logError } from "@/lib/errors";

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const KEY_VERSION = "v1" as const;

export interface EncryptedPanPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: typeof KEY_VERSION;
}

function getPanEncryptionKey(): Buffer {
  const raw = process.env.PAN_ENCRYPTION_KEY?.trim();
  if (!raw) {
    logError("Crypto", new Error("PAN_ENCRYPTION_KEY is not configured"));
    throw new AppError(
      "CRYPTO_UNCONFIGURED",
      503,
      "PAN encryption key is not configured",
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const normalizedBase64 = raw.replace(/-/g, "+").replace(/_/g, "/");
  if (/^[A-Za-z0-9+/]+=*$/.test(normalizedBase64)) {
    const key = Buffer.from(normalizedBase64, "base64");
    if (key.length === 32) {
      return key;
    }
  }

  logError("Crypto", new Error("PAN_ENCRYPTION_KEY must decode to 32 bytes"));
  throw new AppError(
    "CRYPTO_UNCONFIGURED",
    503,
    "PAN encryption key is invalid",
  );
}

export function encryptPan(pan: string): EncryptedPanPayload {
  if (!PAN_REGEX.test(pan)) {
    throw new AppError(
      "INVALID_PAN",
      400,
      "PAN must match format ^[A-Z]{5}[0-9]{4}[A-Z]$",
    );
  }

  const key = getPanEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(pan, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: KEY_VERSION,
  };
}

export function decryptPan(payload: EncryptedPanPayload): string {
  if (
    !payload ||
    typeof payload.ciphertext !== "string" ||
    typeof payload.iv !== "string" ||
    typeof payload.authTag !== "string" ||
    payload.keyVersion !== KEY_VERSION
  ) {
    throw new AppError(
      "CRYPTO_DECRYPT_FAILED",
      500,
      "Invalid encrypted PAN payload",
    );
  }

  const key = getPanEncryptionKey();

  try {
    const iv = Buffer.from(payload.iv, "base64");
    const authTag = Buffer.from(payload.authTag, "base64");
    const ciphertext = Buffer.from(payload.ciphertext, "base64");

    if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
      throw new Error("Malformed AES-256-GCM parameters");
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");

    if (!PAN_REGEX.test(decrypted)) {
      throw new Error("Decrypted payload is not a valid PAN");
    }

    return decrypted;
  } catch (err) {
    logError("Crypto", err);
    throw new AppError(
      "CRYPTO_DECRYPT_FAILED",
      500,
      "Failed to decrypt PAN payload",
    );
  }
}

export function maskPan(pan: string): string {
  const normalized = pan.trim().toUpperCase();
  if (!PAN_REGEX.test(normalized)) {
    throw new AppError(
      "INVALID_PAN",
      400,
      "PAN must match format ^[A-Z]{5}[0-9]{4}[A-Z]$",
    );
  }
  return `${normalized.slice(0, 5)}****${normalized.slice(9)}`;
}
