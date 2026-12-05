import { NextResponse, type NextRequest } from "next/server";
import { logError } from "@/lib/errors";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/firebase/session";

const PROTECTED_TAB_PREFIXES = [
  "/home",
  "/explore",
  "/saathi",
  "/trips",
  "/safety",
] as const;

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)"],
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isProtectedTabRoute(pathname: string): boolean {
  return PROTECTED_TAB_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix),
  );
}

function isOnboardingRoute(pathname: string): boolean {
  return matchesPrefix(pathname, "/start");
}

function applyResponseHeaders(
  response: NextResponse,
  requestId: string,
): NextResponse {
  response.headers.set("x-request-id", requestId);
  for (const [key, value] of SECURITY_HEADERS) {
    response.headers.set(key, value);
  }
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const requestId = globalThis.crypto.randomUUID();
  const { pathname } = request.nextUrl;

  const isProtected = isProtectedTabRoute(pathname);
  const isOnboarding = isOnboardingRoute(pathname);

  if (isProtected || isOnboarding) {
    const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    let session: SessionPayload | null = null;

    if (rawCookie) {
      try {
        session = await verifySessionToken(rawCookie);
      } catch (err) {
        logError("Proxy", err, { pathname, requestId });
        session = null;
      }
    }

    const hasCompletedOnboarding = Boolean(session?.onboardingComplete);

    if (isProtected && !hasCompletedOnboarding) {
      return applyResponseHeaders(
        NextResponse.redirect(new URL("/start", request.url)),
        requestId,
      );
    }

    if (isOnboarding && hasCompletedOnboarding) {
      return applyResponseHeaders(
        NextResponse.redirect(new URL("/home", request.url)),
        requestId,
      );
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  return applyResponseHeaders(response, requestId);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|data/|worklets/|workers/|robots.txt|sitemap.xml|api/health).*)",
  ],
};
