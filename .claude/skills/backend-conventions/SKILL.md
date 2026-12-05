---
name: backend-conventions
description: Use whenever adding or changing Next.js 16 Route Handlers, services, repositories, Firebase Auth/Firestore/Storage logic, AI tool loops, routing clients, or crypto helpers in Romi.
---

# Romi Backend Conventions

## 1. Layering & Next.js 16.4.6 Rules
- Enforce thin layering: **Route Handler (`src/app/api/**/route.ts`)** (HTTP parse, auth, rate-limit, Zod validation, status mapping) -> **Service (`src/lib/**`)** (pure business rules, no `NextRequest`/`NextResponse`) -> **Repository (`src/lib/repositories/**`)** (only layer calling Firebase Admin SDK).
- Never call Firestore/Admin SDK directly from React Server/Client Components or Route Handlers without going through `src/lib/repositories/*`.
- Use `import "server-only"` on `src/lib/firebase/admin.ts`, `src/lib/crypto.ts`, and all server repositories.
- Follow Next.js `16.4.6` rules in `node_modules/next/dist/docs/`: use `src/proxy.ts` (`export function proxy`), wrap dynamic reads in `<Suspense>`, call `await connection()` before runtime non-deterministic IO in RSCs, and never export legacy segment configs (`dynamic`, `revalidate`, `fetchCache`).

## 2. Firebase `romi-e2521` & `asia-southeast1` Rules
- Co-locate Cloud Firestore, Cloud Storage, and Cloud Run (`inlaid-micron-471322-u5`) in **`asia-southeast1`**.
- **Explicit Failure on Missing Config:** If `FIREBASE_ADMIN_*` / ADC / Emulator are absent, `src/lib/firebase/admin.ts` MUST throw `AppError("FIREBASE_ADMIN_UNCONFIGURED", 503)` and log via `logError()` — never return mock DB objects.
- **Anti-IDOR & Rules Parity:** Every mutation verifies `Authorization: Bearer <firebaseIdToken>` (or signed `__session` cookie where specified) and scopes reads/writes to `uid`. Issue photo paths must match `^issues/${uid}/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$`.
- **Idempotency:** Mutations (`POST /api/onboarding/init`, `POST /api/onboarding/complete`, `POST /api/trips`, `PATCH /api/trips`, `POST /api/sos`) require/honor `X-Idempotency-Key` stored in `idempotency_keys/{uid}_{key}`.
- **Analytics Isolation:** `getAnalytics()` in `src/lib/firebase/client.ts` runs strictly client-side behind `typeof window !== "undefined" && (await isSupported())` and strips all PII (`pan`, `email`, `phone`, `address`, `dob`, `fullName`, precise coordinates).

## 3. Zero Dummy Data & Structured Error Handling
- **Zero Dummy Data / Zero Silent Fallbacks:** Every station, POI, route, isochrone, weather/AQI reading, crowd metric, safety score, and AI reply comes from verified Overpass GeoJSON, real external APIs, or Firestore. If ORS (`ORS_API_KEY` missing or 5xx) or upstream APIs fail, throw `AppError` (`503`/`502`), log via `logError()`, and return `{ error: { code, message, requestId } }`.
- **Structured `console.error` (`src/lib/errors.ts`):** All catch blocks log structured JSON to `console.error` via `logError(scope, error, meta)` while redacting `pan`, `email`, `phone`, `address`, `dob`, `password`, `token`, `apiKey`, `privateKey`, and secret key patterns (`AQ.*`, `sk_*`, `-----BEGIN`).

## 4. DPDP Privacy, Crypto & AI Guardrails
- Enforce `computeAgeYears(dob, now) >= 13` (`< 13` blocked without permanent user record).
- Optional PAN stays in React memory until HTTPS submit, is encrypted server-side with Node `crypto` `aes-256-gcm` (`PAN_ENCRYPTION_KEY`, 12-byte random IV + authTag) into `users/{uid}/private/kyc` (server-only), and stored masked (`ABCDE****F`) on `users/{uid}`.
- **AI Primary/Secondary Failover:** Gemini (`gemini-2.5-flash` / Live WS) is primary. Sarvam AI (`sarvam-m` / `saarika:v2.5 -> sarvam-m -> bulbul:v3`) activates **only** on genuine Gemini failure (`429`/`5xx`/network/WS drop) with `console.error` logging. If both fail, return `503 AI_PROVIDERS_UNAVAILABLE`.
- **Deterministic SOS Bypass:** Emergency keywords bypass LLM invocation client-side and server-side.
- **Validation & Rate Limits:** Validate all request/response payloads with shared `zod` schemas; rate-limit `/api/saathi*` (`20 req/min`), cap tool loops (`6` steps, `20s` timeout), and gate write tools (`log_issue`, `trip_control`) with explicit user confirmation.
