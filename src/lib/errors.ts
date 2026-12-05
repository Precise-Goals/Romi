import { NextResponse } from "next/server";

const SENSITIVE_KEY_PATTERN =
  /pan|email|phone|mobile|address|dob|password|token|secret|apiKey|privateKey|authorization|cookie/i;

const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /AQ\.[A-Za-z0-9_-]{12,}/g,
  /sk_[A-Za-z0-9_]{12,}/g,
  /sk-[A-Za-z0-9]{12,}/g,
  /ghp_[A-Za-z0-9]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)?/g,
];

const REDACTED = "[REDACTED]";

export class AppError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(
    code: string,
    status: number,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function redactString(value: string): string {
  let result = value;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, REDACTED);
  }
  return result;
}

export function redactSensitive<T = unknown>(
  input: T,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === "string") {
    return redactString(input);
  }

  if (
    typeof input === "number" ||
    typeof input === "boolean" ||
    typeof input === "bigint"
  ) {
    return input;
  }

  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? "Invalid Date" : input.toISOString();
  }

  if (input instanceof Error) {
    if (seen.has(input)) {
      return "[Circular]";
    }
    seen.add(input);
    const serialized: Record<string, unknown> = {
      name: input.name,
      message: redactString(input.message),
    };
    if (input instanceof AppError) {
      serialized.code = input.code;
      serialized.status = input.status;
      if (input.details !== undefined) {
        serialized.details = redactSensitive(input.details, seen);
      }
    }
    return serialized;
  }

  if (typeof Headers !== "undefined" && input instanceof Headers) {
    const out: Record<string, unknown> = {};
    input.forEach((value, key) => {
      out[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? REDACTED
        : redactString(value);
    });
    return out;
  }

  if (Array.isArray(input)) {
    if (seen.has(input)) {
      return "[Circular]";
    }
    seen.add(input);
    return input.map((item) => redactSensitive(item, seen));
  }

  if (typeof input === "object") {
    if (seen.has(input)) {
      return "[Circular]";
    }
    seen.add(input);

    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>,
    )) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = redactSensitive(value, seen);
      }
    }
    return out;
  }

  return String(input);
}

export function logError(
  scope: string,
  error: unknown,
  meta?: Record<string, unknown>,
): void {
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level: "error",
    scope,
    error: redactSensitive(error),
  };

  if (meta !== undefined) {
    payload.meta = redactSensitive(meta);
  }

  console.error(`[Romi:${scope}]`, JSON.stringify(payload));
}

export function getRequestId(headers?: Headers): string {
  const fromHeader = headers?.get("x-request-id")?.trim();
  if (fromHeader) return fromHeader;
  return typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `req-${Date.now()}`;
}

export function errorResponse(
  err: unknown,
  requestId?: string,
): NextResponse<{
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}> {
  const resolvedRequestId =
    requestId ??
    (typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : "req-unknown");

  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: redactString(err.message),
          requestId: resolvedRequestId,
        },
      },
      { status: err.status },
    );
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
        requestId: resolvedRequestId,
      },
    },
    { status: 500 },
  );
}
