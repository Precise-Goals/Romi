# interview.md — Discovery & `/grill-me` Interview Record

> Recorded per [prompt.md](../prompt.md) §2.1 after inspecting `docs/raw.md` and the Next.js `16.4.6` repository.

## Initial User Mandates (Pre-Q&A + Constraints)
- Include provided **Firebase (`romi-e2521`)** Web SDK configuration (`initializeApp`, `getAnalytics`) with proper UserID creation, onboarding, edge cases, and mobile-first ergonomics.
- Database region: **`asia-southeast1`** (Firestore).
- GitHub repository: `https://github.com/Precise-Goals/Romi.git` — **200 valid commits** organized across **50–60 PRs** with code reviews into a **`preview` branch**.
- Data & error discipline: **no dummy data, no fallback** (explicit `console.error` handling, no database issues; real Sarvam AI key acts only as secondary AI/voice engine if Gemini fails).
- UI/UX & Anti-AI-Slop: **`npx skills add jakubkrehel/skills`** + anti-AI-slop repositories, **Apple Liquid Glass + noisy UI/UX**, **single Google Font**, **ChatGPT-call-style conversational Voice Agent**.
- Cloud Run Deployment Target: **Google Cloud Run** project number **`944613412108`**, project ID **`inlaid-micron-471322-u5`**, with `.env` populated for local/cloud configuration.

---

## `/grill-me` Verbatim Q&A

### Q1 — Singular Google Font Selection
- **Question:** Segoe UI is proprietary to Microsoft and does not exist on Google Fonts. Which single Google Font should we lock into `layout.tsx` and `globals.css` for every piece of text (including numbers and code)?
- **Answer:** `(Recommended) Plus Jakarta Sans — closest Apple/Segoe UI geometric-humanist aesthetic on Google Fonts (used for all text, UI, and tabular numbers)`

### Q2 — Firebase Auth, UserID (`uid` + `romiId`) & Onboarding Persistence
- **Question:** How should Firebase Auth + UserID (`uid` + human-readable `romiId`) creation work with the 10-phase fade-up onboarding and edge cases (refresh, offline, duplicate email/phone)?
- **Answer:** `(Recommended) Seamless Anonymous Auth at Phase 1 + atomic ROMI-ID minting, then link Email/Password or Google at Phase 2 (zero lost drafts, instant resume across refreshes/offline, full upgrade via linkWithCredential)`

### Q3 — Firebase Sign-In Providers, Phase 3 Phone & Phase 6 PAN Policy
- **Question:** Which Firebase Auth sign-in methods are/will be enabled on project `romi-e2521`, and how should Phase 3 (Mobile OTP) and Phase 6 (PAN) behave under your strict no-dummy-data rule?
- **Answer:** `(Recommended) Anonymous + Email/Password + Google Sign-In enabled in Firebase; Phone formatted/validated (+91) & stored without mandatory SMS OTP; PAN stays optional with real regex check + AES-256-GCM server encryption (never dummy data)`

### Q4 — Language, Package Manager & Server Verification Stack
- **Question:** The repo is currently bootstrapped in JavaScript with `bun@1.4.4` under `src/app/`, whereas `docs/raw.md` assumes TypeScript. How should we standardize the codebase and server-side Firebase verification?
- **Answer:** `(Recommended) Migrate src/ to strict TypeScript (tsconfig.json, .ts/.tsx) with bun, keep Next.js 16 src/app/ layout, use firebase-admin in server Route Handlers + OpenFreeMap tiles (keyless) & ORS walking API`

### Q5 — ChatGPT-Style Voice Agent ("Saathi Voice")
- **Question:** How should the ChatGPT-call-style Voice Agent ("Saathi Voice") work across mobile browsers (Android Chrome & iOS Safari PWA) with Gemini primary and Sarvam secondary?
- **Answer:** `(Recommended) Hybrid Conversational Call Engine: Ephemeral-token Gemini Live WebSocket (full-duplex barge-in + tool calls) with automatic failover to /api/saathi/voice (Sarvam saarika:v2.5 STT -> sarvam-m -> bulbul:v3 TTS), plus explicit console error + retry banner if both fail`

### Q6 — Missing `docs/mcpguide.md` & `docs/mcpcheck.md` ([prompt.md](../prompt.md) §5.3)
- **Question:** Per `prompt.md` §5.3 ('If `docs/mcpcheck.md` is missing, tell the user — do not improvise checks'), `docs/mcpguide.md` and `docs/mcpcheck.md` are missing in `docs/` (and `Mcp.md` has a capital M). How should we handle this?
- **Answer:** `(Recommended) Normalize docs/Mcp.md -> docs/mcp.md, create docs/mcpguide.md from Mcp.md policy references, and mark mcpcheck Part A/B/C as skipped-pending-supply in docs/harness.md (never improvise mcpcheck.md) until you supply it`

### Q7 — Team Mode, Concurrency, MCP Preset & GitHub PR Workflow
- **Question:** Final harness configuration: what team mode, lane concurrency, MCP preset, and GitHub PR workflow to `preview` (`https://github.com/Precise-Goals/Romi.git`) should we lock into `profile.yaml` and `docs/harness.md`?
- **Answer:** `(Recommended) solo + max 3 parallel builder lanes + adapted romi-firebase preset (context7, github, semgrep, playwright, chrome-devtools, shadcn, next-devtools, vercel) + branch model feat/* -> PR to preview -> release to master`
