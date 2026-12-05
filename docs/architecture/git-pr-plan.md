# Git, PR & 200-Commit Execution Plan (`Precise-Goals/Romi`)

> Remote: `https://github.com/Precise-Goals/Romi.git`
> Branch Model: `feat/*` / `fix/*` / `chore/*` → Pull Request + Code Review + CI Gates → **`preview`** → Release PR → **`master`**
> Target Cadence: **200 valid atomic commits** grouped across **55 Pull Requests** (within the 50–60 PR requirement).

---

## Governance Rules Per Commit & PR
1. **Valid Atomic Commits:** Every commit passes `bunx tsc --noEmit` (once TS enabled), `bun run lint`, and targeted tests — zero WIP broken builds, zero secrets, zero dummy data.
2. **PR Code Review on `preview`:** Every PR (`PR-01`..`PR-55`) targets `preview`, triggers `.github/workflows/pr-preview.yml` (G0–G2/G4), and requires `Reviewer` (`0 BLOCKER/MAJOR`), `Security` (`0 High/Critical`), and (for UI PRs) `jakubkrehel/skills` `interface-review` sign-off before merge.

---

## Complete 55-PR / 200-Commit Ledger

### Sprint 0 — Harness Engineering & Documentation (PR #1–6 · Commits C001–C022 · 22 commits)
- **PR-01 (C001–C004):** Normalize `docs/Mcp.md` -> `docs/mcp.md`, finalize `docs/harness.md` (`skipped-pending-supply` for `docs/mcpcheck.md` Part A/B/C), `PRODUCT.md`, `DESIGN.md`, `docs/mcpguide.md` (4 commits).
- **PR-02 (C005–C008):** Add ADRs `0001..0005`, `docs/memory/*`, and `docs/architecture/*` specs (4 commits).
- **PR-03 (C009–C012):** TDD red suite `tests/harness/*.py` + `scripts/{check_harness,guard_paths,breaker}.py` until G0 green (4 commits).
- **PR-04 (C013–C016):** Create `harness/{profile.yaml,skills.lock.yaml,backlog.md}`, 11 roles & 11 skinny agents, standards & workflows (4 commits).
- **PR-05 (C017–C019):** Create `harness/{tools,state,logs}`, `.mcp.json` (`romi-firebase`), `AGENTS.md` + IDE adapters (3 commits).
- **PR-06 (C020–C022):** Install & pin `jakubkrehel/skills` + core skills, project-local `.claude/skills/*`, GitHub Actions `harness.yml` & `pr-preview.yml`, branch `preview` setup (3 commits).

### Sprint 1 — TypeScript, Firebase `asia-southeast1`, Cloud Run & Design System (PR #7–14 · Commits C023–C052 · 30 commits)
- **PR-07 (C023–C026):** Install dependencies (`firebase`, `firebase-admin`, `@google/genai`, `maplibre-gl`, `framer-motion`, `lucide-react`, `zod`), TypeScript `tsconfig.json`, migrate `src/` base files (4 commits).
- **PR-08 (C027–C030):** Update `next.config.mjs` (`output: "standalone"`, security/SW headers, `cacheComponents`), add `src/proxy.ts` and `/api/health` route + tests (4 commits).
- **PR-09 (C031–C034):** Add `src/lib/env.ts`, `src/lib/errors.ts` (`console.error` PII-redacted logging), `src/lib/crypto.ts` (AES-256-GCM PAN) + unit tests (4 commits).
- **PR-10 (C035–C038):** Add `src/lib/firebase/client.ts` (singleton, `asia-southeast1` persistent cache, SSR-guarded `getAnalytics`) + PII-scrubbing `trackEvent` tests (4 commits).
- **PR-11 (C039–C042):** Add `src/lib/firebase/admin.ts`, session cookie helpers, `firestore.rules`, `firestore.indexes.json`, `storage.rules` + tests (4 commits).
- **PR-12 (C043–C045):** Configure `Plus Jakarta Sans` in `src/app/layout.tsx`, mobile `viewport` (`100dvh`, `viewportFit: cover`), and `@theme inline` CSS tokens (3 commits).
- **PR-13 (C046–C049):** Build Apple Liquid Glass + inline SVG film-grain noise primitives (`GlassSurface`, `GlassButton`, `GlassSheet`, `ErrorBanner`, `OfflineBanner`, `Skeleton`) + `better-ui` review (4 commits).
- **PR-14 (C050–C052):** Add hardened multi-stage `Dockerfile`, `.dockerignore`, `cloudbuild.yaml`, `.github/workflows/deploy-cloud-run.yml`, verify container `/api/health` (3 commits).

### Sprint 2 — UserID Creation, Onboarding Flow & Edge Hardening (PR #15–22 · Commits C053–C082 · 30 commits)
- **PR-15 (C053–C056):** Shared Zod schemas (`src/lib/validators/onboarding.ts`) for all 10 phases, `+91` phone, Indian PIN, PAN, age `>= 13` (4 commits).
- **PR-16 (C057–C060):** `POST /api/onboarding/init` atomic `ROMI-PUN-XXXXXX` transaction + idempotency key tests (4 commits).
- **PR-17 (C061–C064):** `PATCH /api/onboarding/checkpoint`, `POST /api/onboarding/complete` (AES-256-GCM PAN write to `private/kyc` + `__session` cookie), and `POST|DELETE /api/auth/session` (4 commits).
- **PR-18 (C065–C068):** Client `AuthGate`, Anonymous bootstrap, IndexedDB draft mirror (PAN-excluded), and `src/proxy.ts` route enforcement (4 commits).
- **PR-19 (C069–C072):** `PhaseStage` fade-up (`prefers-reduced-motion`, keyboard `Enter`, `visualViewport` sticky CTA) + Phases 1–4 (`Name`, `Email/Google link`, `Mobile`, `Address`) (4 commits).
- **PR-20 (C073–C075):** `auth/credential-already-in-use` sign-in merge recovery modal (`POST /api/auth/session` with `mergeAnonIdToken`) & offline onboarding guard (3 commits).
- **PR-21 (C076–C079):** Phases 5–10 (`DOB` age block/minor notice, optional `PAN`, `Designation`, optional `Workplace`, `Consent + Trusted Contact != own phone`, `Welcome` + Passenger Pass) (4 commits).
- **PR-22 (C080–C082):** Playwright mobile onboarding E2E + `jakubkrehel/skills` `break` & `interface-review` fixes (3 commits).

### Sprint 3 — Real Pune Mobility Data, MapLibre & Explore (PR #23–30 · Commits C083–C112 · 30 commits)
- **PR-23 (C083–C086):** Overpass API fetch script (`scripts/fetch-osm.ts`) + curated Pune Metro `metro.json` (Purple & Aqua corridors) + non-empty GeoJSON verification (4 commits).
- **PR-24 (C087–C090):** Dijkstra Metro graph router + ORS walking route/isochrone client (`src/lib/routing/*`) with error/retry tests (4 commits).
- **PR-25 (C091–C094):** API routes `/api/places`, `/api/route`, `/api/isochrone`, `/api/weather` (Open-Meteo + OpenAQ + `cacheLife`) (4 commits).
- **PR-26 (C095–C098):** Floating Liquid Glass 5-tab `BottomNav` + `(tabs)/layout.tsx` + `<Suspense>` shell + `Home` hero & quick actions (4 commits).
- **PR-27 (C099–C102):** `Home` live weather/AQI card, crowd ticker marquee, "Near you now" real-GeoJSON cards, profile drawer with `romiId`, `DELETE /api/auth/session` sign-out, and DPDP export/delete triggers (4 commits).
- **PR-28 (C103–C106):** Full-bleed MapLibre GL `Explore` map, Pune Metro lines, rail/bus/POI symbol layers, floating toggle chips, local autocomplete search (4 commits).
- **PR-29 (C107–C109):** Draggable 3-snap `StationSheet` (`peek/half/full`), walking-time POIs, nearest hospital/police, 5/10/15-min isochrone layer (3 commits).
- **PR-30 (C110–C112):** Mobile Playwright Explore E2E + `better-layout`/`break` responsive audit on `375x812` & `390x844` (3 commits).

### Sprint 4 — Saathi AI Agent & ChatGPT-Style Voice Engine (PR #31–39 · Commits C113–C146 · 34 commits)
- **PR-31 (C113–C116):** Grounded 12-tool registry & executor (`search_places`, `get_station_info`, `plan_route`, `get_isochrone`, `get_crowd_level`, `nearest_emergency`, `build_itinerary`, `get_weather_aqi`, `log_issue`, `trip_control`, `trigger_sos`, `map_action`) + unit tests (4 commits).
- **PR-32 (C117–C120):** Deterministic pre-LLM emergency SOS keyword router + Zero-PII prompt builder (`src/lib/ai/prompt.ts`) + tests (4 commits).
- **PR-33 (C121–C124):** Gemini 2.5 Flash primary client (`@google/genai` `AQ.` auth compatible) + `/api/saathi` streaming tool loop + rate limiting (4 commits).
- **PR-34 (C125–C128):** Sarvam AI secondary chat client (`sarvam-m`) + automatic failover integration tests (`Gemini 429/500 -> Sarvam -> 503 if both fail`) (4 commits).
- **PR-35 (C129–C132):** `POST /api/saathi/live-token` ephemeral token endpoint, `POST /api/saathi/tool` Live WS server tool executor (`409` write-confirm guard), and `POST /api/saathi/voice` Sarvam `saarika:v2.5 -> sarvam-m -> bulbul:v3` pipeline (4 commits).
- **PR-36 (C133–C136):** Browser `AudioContext` unlock, Web Audio RMS/VAD barge-in detector, PCM recorder/Worklet, and Gemini Live WebSocket session manager (4 commits).
- **PR-37 (C137–C140):** `Saathi` chat page, interactive place/route/itinerary cards with `Show on map`, visible tool status pills, write-confirm dialogs (4 commits).
- **PR-38 (C141–C143):** Full-screen ChatGPT-style `VoiceCallSheet` with audio-reactive Liquid Glass Orb, mute/interrupt/end controls, failover banner (3 commits).
- **PR-39 (C144–C146):** Playwright Saathi text/voice E2E + `better-motion` & `better-accessibility` audit (3 commits).

### Sprint 5 — Trips, Crowd Engine, Issues, Safety Score & SOS (PR #40–47 · Commits C147–C176 · 30 commits)
- **PR-40 (C147–C150):** Crowd decay formula (`src/lib/crowd.ts`) + `GET/POST /api/crowd` + unit tests (4 commits).
- **PR-41 (C151–C154):** Transparent station safety score (`src/lib/safetyScore.ts`) + formula disclosure drawer + unit tests (4 commits).
- **PR-42 (C155–C158):** `GET/POST/PATCH /api/trips` (idempotent start/end, CO2 saved formula, breadcrumb append) + Firestore tests (4 commits).
- **PR-43 (C159–C162):** `Trips` 3-tab UI (`Plan`, `Live` with Wake Lock foreground GPS, `History` timeline + delete/export) (4 commits).
- **PR-44 (C163–C166):** `GET/POST /api/issues` + Firebase Storage signed/scoped photo upload + `public_issues_coarse` ~200m anonymizer (4 commits).
- **PR-45 (C167–C170):** `POST /api/sos` + 2s haptic Hold-to-SOS + 5s cancel countdown + `tel:112` & `sms:` trusted-contact links (4 commits).
- **PR-46 (C171–C173):** Public expiring `/live/[token]` tracker page, `Safety` tab heatmap & station leaderboard, plus DPDP `GET /api/profile/export` and `DELETE /api/profile` cascade routes (3 commits).
- **PR-47 (C174–C176):** Playwright safety/SOS/trip E2E, `/api/profile/*` DPDP export/delete integration tests, and Firestore security rule isolation tests (3 commits).

### Sprint 6 — PWA Offline, Anti-Slop Polish, Security & Release (PR #48–55 · Commits C177–C200 · 24 commits)
- **PR-48 (C177–C179):** `src/app/manifest.ts`, maskable icons (`192/512`), `public/sw.js` caching app shell & GeoJSON, `useOffline` sync queue (3 commits).
- **PR-49 (C180–C182):** Full `jakubkrehel/skills` (`better-interface`, `interface-review`, `break`) & `web-design-guidelines` mobile defect sweep (3 commits).
- **PR-50 (C183–C185):** Accessibility (`44px` targets, ARIA map labels, contrast AA, `prefers-reduced-motion`) & Chrome DevTools LCP/CLS/INP tuning (3 commits).
- **PR-51 (C186–C188):** Security audit per `docs/CVE.md` checklist + `semgrep` fixes + bundle verification (zero server keys, zero secondary fonts) (3 commits).
- **PR-52 (C189–C191):** Cloud Run production `Dockerfile` verification (`inlaid-micron-471322-u5` / `#944613412108`, Secret Manager bindings, `/api/health` smoke) (3 commits).
- **PR-53 (C192–C194):** Full 22-point end-to-end verification checklist pass (`docs/raw.md` §18 adapted) + Playwright regression suite (3 commits).
- **PR-54 (C195–C197):** Documentation final sync (`README.md`, `WRITEUP.md`, `AGENTS.md`, `docs/memory/lessons.md`, changelog) (3 commits).
- **PR-55 (C198–C200):** Sprint retro, final G5 gate sign-off, and Release PR **`preview` -> `master`** (3 commits).

> **Verification Totals:** `6 + 8 + 8 + 8 + 9 + 8 + 8 = 55 PRs` · `22 + 30 + 30 + 30 + 34 + 30 + 24 = 200 commits`.
