# harness.md — Romi

> **Operating Manual:** [prompt.md](./prompt.md) · **Problem Baseline:** [raw.md](./raw.md)
> **GitHub Remote:** `https://github.com/Precise-Goals/Romi.git` · **Integration Branch:** `preview` → `master`
> **Cloud Run Target:** `inlaid-micron-471322-u5` (Project `#944613412108`, `asia-southeast1`) · **Firebase:** `romi-e2521` (Firestore `asia-southeast1`)

---

## 1. Problem Statement

Romi is a mobile-first, installable Pune urban mobility, discovery, and personal safety PWA backed by **Saathi**, a tool-grounded conversational text and full-duplex voice agent ([raw.md](./raw.md)). Visitors, students, commuters, and solo travelers in Pune lack a unified station-first interface connecting Metro, Rail, PMPML stops, emergency services, real-time crowd estimates, and walkable itineraries. Full interview clarifications and architectural overrides are recorded in [interview.md](./memory/interview.md) and [PRODUCT.md](../PRODUCT.md).

---

## 2. Goals & Non-Goals

### Goals
- **Station-First Pune Discovery:** Interactive MapLibre GL map over real OpenStreetMap/Overpass GeoJSON + verified Pune Metro Purple/Aqua graph (`metro.json`), walking routes/isochrones (OpenRouteService), and live weather/AQI (Open-Meteo / OpenAQ).
- **Resilient UserID & Onboarding Flow:** 10-phase fade-up onboarding starting with immediate Firebase Anonymous Auth (`uid`) + atomic `ROMI-PUN-XXXXXX` `romiId`, upgrading cleanly to Email/Password or Google Sign-In (`linkWithCredential`), handling all 12 auth/offline/race/DPDP edge cases ([onboarding-flow.md](./architecture/onboarding-flow.md)).
- **ChatGPT-Style Voice & Agentic AI (Saathi):** Ephemeral-token Gemini Live WebSocket full-duplex voice + Gemini 2.5 Flash tool calls, with automatic failover to Sarvam AI (`saarika:v2.5` + `sarvam-m` + `bulbul:v3`) and deterministic SOS keyword bypass ([voice-agent.md](./architecture/voice-agent.md)).
- **Apple Liquid Glass + Tactile Noise Mobile UI:** Single Google Font (`Plus Jakarta Sans`), translucent glass layers, subtle SVG film grain, 44px+ touch targets, and anti-AI-slop enforcement via `jakubkrehel/skills` ([DESIGN.md](../DESIGN.md)).
- **Zero Dummy Data / Zero Fake Fallbacks:** Every screen consumes real data or fails explicitly with structured `console.error` + visible retry states.
- **Cloud Run Production Portability:** Standalone Next.js `16.4.6` Docker image deployed to GCP Cloud Run `asia-southeast1` (`inlaid-micron-471322-u5` / `#944613412108`).

### Non-Goals
- Multi-city support outside Pune + PCMC (future roadmap).
- Real-time GPS background tracking when PWA is minimized (explicit PWA foreground Wake Lock limit; Capacitor native background service is out of scope for v1).
- Live PMPML vehicle GPS positions when official GTFS-RT feeds are absent (never fabricate vehicle coordinates).
- Mandatory SMS Phone OTP (requires paid Blaze SMS quota; +91 format & self-contact checks apply).

---

## 3. Users & Use Cases

| Persona | Primary Need | Romi Flow |
|---|---|---|
| First-time Pune tourist | Station orientation, safe stays/food, multi-hour itinerary | Onboard -> Home/Explore -> Saathi Voice itinerary -> Live trip |
| Daily student / commuter | Crowd gauge, walking isochrones, fastest last-mile link | Explore station sheet -> 1-tap crowd report -> Walking route |
| Solo / night traveler | Safety scores, trusted contact live link, instant 112 | Safety tab -> Hold SOS 2s -> `/live/[token]` + `tel:112` |
| Out-of-town visitor (health) | Nearest hospital/clinic/pharmacy/police walking time | Quick action chip or Saathi `nearest_emergency` tool |

---

## 4. Requirements

| ID | Requirement | Priority | Source |
|---|---|---|---|
| `REQ-001` | Strictly typed Next.js `16.4.6` (`src/app/`, `src/proxy.ts`, `cacheComponents: true`) + Bun `1.4.4` + `output: "standalone"` | MUST | Interview, Next 16 docs |
| `REQ-002` | Firebase `romi-e2521` Auth + Cloud Firestore (`asia-southeast1`) + Storage + guarded `getAnalytics()` (zero PII in events) | MUST | User prompt, Q1 |
| `REQ-003` | Atomic `romiId` minting (`ROMI-PUN-XXXXXX`) at Phase 1 + Anonymous-to-Email/Google upgrade + 12 edge-case guards | MUST | User prompt, Q2–Q3 |
| `REQ-004` | 10-phase fade-up mobile onboarding with server AES-256-GCM PAN encryption, DPDP consent, and age >= 13 gate | MUST | [raw.md](./raw.md) §5, Q3 |
| `REQ-005` | Single Google Font (`Plus Jakarta Sans`), Apple Liquid Glass + tactile film noise UI, audited with `jakubkrehel/skills` | MUST | User prompt, Q1 |
| `REQ-006` | Real Pune Overpass OSM GeoJSON (`stations`, `metro`, `places`, `hospitals`, `police`, `stays`) — zero dummy arrays | MUST | [raw.md](./raw.md) §7, User prompt |
| `REQ-007` | MapLibre GL Explore view, layer filters, 3-snap StationSheet, ORS walking routes & 5/10/15m isochrones | MUST | [raw.md](./raw.md) §4.2 |
| `REQ-008` | Saathi 12-tool grounded AI (`/api/saathi`) using Gemini 2.5 Flash primary and Sarvam `sarvam-m` secondary | MUST | [raw.md](./raw.md) §10, User prompt |
| `REQ-009` | ChatGPT-style full-duplex Voice Call (`live-token` Gemini Live WS + `/api/saathi/voice` Sarvam failover + Liquid Orb) | MUST | User prompt, Q5 |
| `REQ-010` | Foreground Live Trips (Wake Lock), Crowd heuristic+reports, Storage photo Issues, Safety Score, 2s Hold SOS + `/live/[token]` | MUST | [raw.md](./raw.md) §11–12 |
| `REQ-011` | Structured error handler (`console.error` + PII redaction + explicit UI retry states, zero silent fallback mocks) | MUST | User prompt |
| `REQ-012` | PWA `manifest.ts` + Turbopack-safe `public/sw.js` offline cache for shell & Pune GeoJSON | SHOULD | [raw.md](./raw.md) §16 |
| `REQ-013` | Non-root hardened Docker image & Cloud Run config (`inlaid-micron-471322-u5`, `#944613412108`, `asia-southeast1`) | MUST | User prompt |
| `REQ-014` | Harness CI + 200 valid atomic commits across 55 reviewed PRs into `preview` on `Precise-Goals/Romi.git` | MUST | User prompt, Q7 |

---

## 5. Acceptance Criteria

- `AC-001-a` (`REQ-001`): Given `tsconfig.json` and `src/proxy.ts`, when `bunx tsc --noEmit && bun run build` runs, then zero type errors occur and `.next/standalone/server.js` builds cleanly.
- `AC-002-a` (`REQ-002`): Given SSR execution on Next.js 16, when Firebase client initializes, then `getAnalytics()` never runs server-side and Firestore targets `asia-southeast1` with `firestore.rules` denying cross-user reads.
- `AC-003-a` (`REQ-003`): Given two concurrent requests to `POST /api/onboarding/init` for one `uid`, when the Firestore transaction runs, then exactly one `ROMI-PUN-XXXXXX` ID is minted and returned idempotently.
- `AC-003-b` (`REQ-003`): Given `auth/credential-already-in-use` at Phase 2, when linking fails, then UI offers explicit account sign-in/merge recovery without losing user data or silently overwriting profiles.
- `AC-004-a` (`REQ-004`): Given PAN `abcde1234f` submitted in Phase 6, when `/api/onboarding/complete` executes, then `users/{uid}/private/kyc` stores AES-256-GCM ciphertext, `users/{uid}` stores `ABCDE****F`, and Gemini/Analytics never receive PAN.
- `AC-004-b` (`REQ-004`): Given DOB < 13 years old, when Phase 5 validates, then onboarding halts with an age-compliance screen and writes no permanent user record.
- `AC-005-a` (`REQ-005`): Given any rendered route at `375x812` and `390x844`, when Network and Computed styles are inspected, then only `Plus Jakarta Sans` loads, touch targets are `>= 44x44px`, and `jakubkrehel/skills` `interface-review` & `break` report zero critical defects.
- `AC-006-a` (`REQ-006`): Given `bun run fetch:osm`, when Overpass returns Pune POIs, then `/public/data/*.geojson` populates with real coordinates; if Overpass fails or returns empty, the script exits non-zero.
- `AC-007-a` (`REQ-007`): Given `/explore`, when user toggles Metro/Rail/Hospital/Police and taps a station, then StationSheet displays real crowd, safety score, nearest emergency walk times, and 5/10/15m ORS isochrones.
- `AC-008-a` (`REQ-008`): Given Gemini API HTTP 429/5xx, when `/api/saathi` runs, then `console.error` logs redacted error context and seamlessly invokes Sarvam AI; if Sarvam also fails, HTTP 503 returns structured JSON and UI shows Retry.
- `AC-009-a` (`REQ-009`): Given an active Saathi Voice Call, when user speaks or interrupts mid-reply, then Gemini Live handles audio + tool actions or fails over to `/api/saathi/voice` (`saarika:v2.5` -> `sarvam-m` -> `bulbul:v3`).
- `AC-009-b` (`REQ-009`): Given emergency keyword (`"help"`, `"madad"`, `"accident"`), when user speaks or types it, then SOS flow launches deterministically before any LLM call.
- `AC-010-a` (`REQ-010`): Given 2-second SOS hold, when 5s cancel countdown finishes, then `sos_events` row writes to Firestore, `/live/[token]` activates, and `tel:112` + `sms:` trusted-contact links appear.
- `AC-011-a` (`REQ-011`): Given Firestore or ORS failure, when any hook/API catches an error, then `logError()` writes structured context to `console.error` and UI renders an explicit error card with zero dummy data.
- `AC-013-a` (`REQ-013`): Given `Dockerfile`, when built cleanly and run on port `8080`, then `/api/health` returns `200 OK`, container runs as non-root `nextjs`, and `docker history` exposes zero secrets.

---

## 6. Architecture & Tech Stack

```mermaid
flowchart LR
    PWA["Mobile PWA (Next 16 / React 19 / Plus Jakarta Sans / MapLibre)"] -->|HTTPS + ID Token| CR["Cloud Run: asia-southeast1 (inlaid-micron-471322-u5)"]
    CR -->|Admin SDK| FS[("Firestore + Storage: asia-southeast1 (romi-e2521)")]
    PWA -->|Firebase Web SDK| FS
    PWA -->|Live WS Ephemeral Token| GM["Gemini Live & 2.5 Flash"]
    CR -->|Failover + Indic Voice| SR["Sarvam AI (saarika, sarvam-m, bulbul)"]
    CR -->|Routing & Geo| EXT["ORS + Open-Meteo + OpenAQ"]
```

- **ADRs:** [ADR-0001](./adr/ADR-0001-firebase-asia-southeast1.md), [ADR-0002](./adr/ADR-0002-userid-onboarding-edge-flow.md), [ADR-0003](./adr/ADR-0003-hybrid-gemini-live-sarvam-voice.md), [ADR-0004](./adr/ADR-0004-liquid-glass-plus-jakarta-sans.md), [ADR-0005](./adr/ADR-0005-google-cloud-run-deployment.md).
- **Deep Architecture Specs:** [firebase-schema.md](./architecture/firebase-schema.md), [onboarding-flow.md](./architecture/onboarding-flow.md), [voice-agent.md](./architecture/voice-agent.md), [cloud-run-deployment.md](./architecture/cloud-run-deployment.md), [git-pr-plan.md](./architecture/git-pr-plan.md).

---

## 7. Project Structure

```text
romi/
├─ AGENTS.md | CLAUDE.md | DESIGN.md | PRODUCT.md | Dockerfile | .dockerignore | .mcp.json
├─ firebase.json | firestore.rules | firestore.indexes.json | storage.rules
├─ docs/ (prompt.md, raw.md, harness.md, mcp.md, mcpguide.md, CVE.md, Impeccable.md, adr/, architecture/, memory/)
├─ harness/ (profile.yaml, skills.lock.yaml, backlog.md, agents/, roles/, standards/, workflows/, tools/, state/, tasks/, artifacts/, logs/)
├─ scripts/ (check_harness.py, guard_paths.py, breaker.py, fetch-osm.ts)
├─ tests/harness/ (test_harness.py, test_reconcile.py, test_guard_paths.py, test_breaker.py, test_handoff.py)
├─ public/ (sw.js, icons/, data/*.geojson)
└─ src/
   ├─ proxy.ts
   ├─ app/ ((onboarding)/start, (tabs)/{home,explore,saathi,trips,safety}, live/[token], api/{health,onboarding,auth/session,places,route,isochrone,weather,saathi,crowd,trips,issues,sos,profile}, manifest.ts, layout.tsx, globals.css)
   ├─ components/ (nav/, onboarding/, map/, saathi/, safety/, glass/)
   ├─ lib/ (firebase/{client,admin,session}.ts, ai/{gemini,sarvam,tools,prompt,voice-session}.ts, routing/, crowd.ts, safetyScore.ts, crypto.ts, errors.ts, env.ts, validators.ts)
   └─ tests/ (unit/, integration/, e2e/)
```

---

## 8. Commands

| Purpose | Command |
|---|---|
| install | `bun install --frozen-lockfile` |
| dev | `bun run dev` |
| lint | `bun run lint` |
| format | `bunx prettier --check "src/**/*.{ts,tsx,css}"` |
| typecheck | `bunx tsc --noEmit` |
| unit test | `bunx vitest run` |
| integration test | `bunx vitest run src/tests/integration` |
| e2e mobile test | `bunx playwright test` |
| build | `bun run build` |
| fetch osm data | `bun run fetch:osm` |
| harness self-test | `python scripts/check_harness.py && pytest tests/harness` |

---

## 9. Coding & Testing Standards

1. **Strict TypeScript + Zod:** All Route Handlers (`route.ts`) validate input/output with Zod and use thin layering: `route -> service -> repository` ([mcp.md](./mcp.md) §8.2).
2. **Error Handling (`lib/errors.ts`):** Catch blocks must invoke `logError(scope, error, context)` (structured `console.error`, zero PII/secrets) and return `{ error: { code, message, requestId } }` — never swallow errors or substitute fake objects.
3. **UI Contract ([DESIGN.md](../DESIGN.md)):** Only `Plus Jakarta Sans`, Liquid Glass tokens, SVG film noise, `44px+` touch targets, loading/empty/error/offline states on every screen, `prefers-reduced-motion` obeyed.
4. **Test Policy:** Tests-first (`Test Author` logs red run in `04-tests.md`), no test skipping, no mocked units-under-test, >=80% line coverage on changed modules, deterministic time/seeds in unit suites.

---

## 10. Tools, APIs & MCP Servers

- **External APIs:** Firebase (`romi-e2521` Auth/Firestore/Storage/Analytics), Google Gemini (`@google/genai`), Sarvam AI (`https://api.sarvam.ai`), OpenRouteService, Open-Meteo, OpenAQ, OpenFreeMap, Overpass OSM.
- **Core App Route Contracts:** `POST|DELETE /api/auth/session` (returning-user session & anon-merge/sign-out), `POST /api/saathi/tool` (server-executed Live WS client tools with `409 CONFIRMATION_REQUIRED` on writes), `GET /api/profile/export`, and `DELETE /api/profile` (DPDP export & cascade erase).
- **Saathi 12-Tool Grounded Contract (`src/lib/ai/tools.ts`):** `search_places`, `get_station_info`, `plan_route`, `get_isochrone`, `get_crowd_level`, `nearest_emergency`, `build_itinerary`, `get_weather_aqi`, `log_issue` (confirm-gated), `trip_control` (`start|end`, confirm-gated), `trigger_sos` (deterministic bypass), `map_action`.
- **GCP Target:** Cloud Run `asia-southeast1` (`inlaid-micron-471322-u5` / `#944613412108`), Secret Manager, Artifact Registry.
- **MCP Preset (`romi-firebase`) & Check Status:** `context7`, `github`, `semgrep`, `playwright`, `chrome-devtools`, `shadcn`, `next-devtools`, `vercel` — policy in [mcpguide.md](./mcpguide.md). `docs/mcpcheck.md` Part A/B/C checks remain explicitly `skipped-pending-supply` until `docs/mcpcheck.md` is supplied.
- **Parallel Execution Budget:** Up to **6 disjoint parallel builder lanes** per wave (`max_parallel_agents: 6` in `harness/state/budgets.json`, guarded by `scripts/guard_paths.py`).
- **Skills:** `jakubkrehel/skills` (`better-*`, `interface-review`, `variant`, `break`), `frontend-design`, `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`, plus project-local `design-contract` & `backend-conventions`.

---

## 11. Autonomy & Approval Matrix

| Action | Approval | Notes |
|---|---|---|
| Read files, lint, typecheck, unit tests, `check_harness.py` | `auto` | Guarded by `sandbox.md` |
| Edit lane-owned `src/`, `tests/`, `docs/` | `auto` | Verified via `guard_paths.py` |
| Install packages (`bun add`, `npx skills add`) | `confirm` | Record versions/SHAs in `assumptions.md` |
| Firestore rules/index deploy or GCP Cloud Run deploy | `confirm` | Requires user go + WIF CI |
| Destructive DB wipes, `git push --force`, secret printing | `forbidden` | Circuit breaker immediate trip |

---

## 12. Sprint Plan

Full 200-commit / 55-PR ledger in [git-pr-plan.md](./architecture/git-pr-plan.md) (`feat/*` -> reviewed PR -> `preview` -> `master`), running up to **6 disjoint parallel builder lanes** per wave (`max_parallel_agents: 6` in `harness/state/budgets.json`):

| Sprint | Goal | PRs / Commits | Exit Gate |
|---|---|---|---|
| **0 — Harness Scaffold** | Self-testing harness + CI + skills lock + `docs/mcp.md` normalization | PR #1–6 (C001–C022) | `check_harness.py` + `pytest tests/harness` + user approval |
| **1 — TS, Firebase & Liquid Glass** | Next 16 TS, `Plus Jakarta Sans`, Liquid Glass, Firebase `asia-southeast1`, Cloud Run Docker | PR #7–14 (C023–C052) | G1/G2 green + container `/api/health` 200 |
| **2 — UserID & Onboarding Flow** | Anon auth + atomic `romiId`, 10-phase flow, `POST\|DELETE /api/auth/session`, 12 edge guards, PAN AES-256-GCM | PR #15–22 (C053–C082) | G4 mobile Playwright + `break` audit |
| **3 — Pune Data & Explore Map** | Overpass GeoJSON, Pune Metro graph, MapLibre layers, 5-tab dock, ORS isochrones | PR #23–30 (C083–C112) | G4 real GeoJSON + StationSheet + ORS green |
| **4 — Saathi AI & Voice Call** | Gemini 12-tool agent (`trip_control`), `POST /api/saathi/tool`, Sarvam failover, Live WS + `bulbul:v3`, SOS router | PR #31–39 (C113–C146) | G4 voice barge-in + failover error verification |
| **5 — Trips, Safety, Crowd, SOS & DPDP** | Wake Lock trips, crowd engine, photo issues, 2s SOS + `/live/[token]`, `GET /api/profile/export`, `DELETE /api/profile` | PR #40–47 (C147–C176) | G4 end-to-end safety workflow + Firestore rules test |
| **6 — PWA, Cloud Run & Release** | `manifest.ts` + `sw.js`, `jakubkrehel/skills` polish, CVE scan, `preview` -> `master` | PR #48–55 (C177–C200) | G5 release checklist + Cloud Run readiness |

---

## 13. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| `docs/mcpcheck.md` not yet supplied | Keep `mcpcheck` marked `skipped-pending-supply`; enforce `check_harness.py` + `semgrep` meanwhile |
| Exposed keys pasted during setup | Stored only in gitignored `.env`; extend `SECRET_RE`; rotate keys in Google AI Studio & Sarvam |
| Overpass API rate limits / missing GTFS | Build-time `fetch-osm.ts` commits verified GeoJSON; no live Overpass dependency or fake transit |
| Next.js 16 `cacheComponents` + Turbopack quirks | Use `src/proxy.ts`, explicit `<Suspense>` boundaries, `public/sw.js` headers, verified against local Next 16 docs |
| Voice call latency or Gemini Live disconnect | Client VAD + automatic Sarvam AI turn pipeline (`/api/saathi/voice`) + explicit retry banner |

---

## 14. Assumptions

All tracked in [assumptions.md](./memory/assumptions.md) (`A-001`..`A-011`): Windows dev host with Bun `1.4.4` & Python `3.15.2`; Blaze billing/ADC configured before Cloud Run deploy; `Plus Jakarta Sans` accepted as single Google Font closest to Segoe UI; `docs/mcp.md` normalized to lowercase in Sprint 0 for Linux CI compatibility; `budgets.json` scaled to `max_parallel_agents: 6` (`800` diff lines, `30` files per lane) for Sprint 0–6 delivery.

---

## 15. Open Questions

## 16. Definition of Done

Task is Done only when [prompt.md](./prompt.md) §12 gates G0–G4 pass: artifacts `01`–`08` and valid handoffs exist; `bun run lint`, `tsc --noEmit`, `vitest`, `playwright`, `bun run build`, `check_harness.py`, and `pytest tests/harness` exit `0`; `Reviewer` (0 BLOCKER/MAJOR), `Security` (0 High/Critical), `jakubkrehel/skills` `interface-review` & `break` pass; zero dummy data; `console.error` structured; `state.json`, `events.jsonl`, `lessons.md`, and `AGENTS.md` updated.

---

## 17. Glossary

Tracked in [glossary.md](./memory/glossary.md) (`Romi`, `Saathi`, `romiId`, `Liquid Glass`, `Peshwai -> Liquid Glass migration`, `G0–G5`, `Cloud Run Standalone`, `Sarvam Failover`).
