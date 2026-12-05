# Coding Standards — Romi

> Derived from `docs/harness.md` §9, `DESIGN.md`, `PRODUCT.md`, and `.claude/skills/{design-contract,backend-conventions}/SKILL.md`.

1. **Strict TypeScript (`tsconfig.json`):** `strict: true`, `noUncheckedIndexedAccess: true`, `@/*` -> `./src/*`. Zero `@ts-ignore` or `any` escapes at API boundaries.
2. **Next.js `16.4.6` App Router & Proxy Compliance:**
   - Read `node_modules/next/dist/docs/` before modifying routing, caching, or config.
   - Use `src/proxy.ts` exporting `proxy(request: NextRequest)` (never `middleware.ts`).
   - Keep `cacheComponents: true`, `partialPrefetching: true`, `output: "standalone"`, and `experimental.agentFeedback: true` in `next.config.mjs`.
   - Wrap dynamic reads (`cookies`, `headers`, `searchParams`, `useSearchParams`, `usePathname` in shared layouts, `params`) inside `<Suspense>` and call `await connection()` before non-deterministic runtime IO in RSCs.
   - Clean up and idempotently re-attach persistent effects (`MapLibre`, `AudioContext`, WebSocket, `WakeLock`, `geolocation.watchPosition`) across React `<Activity mode="hidden">` transitions.
3. **Zero Dummy Data / Zero Silent Fallbacks:**
   - Every station, POI, route, isochrone, weather/AQI reading, crowd estimate, safety score, and AI response uses real Overpass GeoJSON, verified `metro.json`, real external APIs, or Cloud Firestore (`asia-southeast1`).
   - On missing credentials (`FIREBASE_ADMIN_*`, `ORS_API_KEY`) or upstream failure, throw `AppError` (`503`/`502`), call `logError(scope, error, meta)` (structured `console.error`), and surface an explicit UI Retry banner.
4. **Backend Layering (`route -> service -> repository`):**
   - Route Handlers validate boundaries with `zod`, enforce auth/rate-limits/idempotency, and delegate to `src/lib/*` services and `src/lib/repositories/*`.
   - Server-only secrets (`src/lib/firebase/admin.ts`, `src/lib/crypto.ts`, repositories) import `"server-only"`.
5. **DPDP Privacy, Crypto & Logging Hygiene:**
   - Block age `< 13` without permanent account persistence; show minor notice for `13–17`.
   - Encrypt optional PAN server-side (`AES-256-GCM`) into `users/{uid}/private/kyc` and store `ABCDE****F` on `users/{uid}`.
   - Never log PII (`pan`, `email`, `phone`, `address`, `dob`) or secrets (`AQ.*`, `sk_*`, `ghp_*`) in `console.error`, Firebase Analytics, or AI prompts.
6. **Singular Font & Liquid Glass UI (`DESIGN.md`):**
   - Only `Plus Jakarta Sans` (`--font-jakarta`) across `--font-sans`, `--font-mono`, and `--font-display`, with `.tabular-nums` on telemetry.
   - Ship Loading, Empty, Error, and Offline states on every async screen; enforce `44x44px` touch targets and `prefers-reduced-motion`.
