# assumptions.md — Logged Engineering Assumptions

| ID | Statement | Rationale / Impact | Date | Status |
|---|---|---|---|---|
| `A-001` | `Plus Jakarta Sans` is the singular Google Font replacing both `Segoe UI` and `Poppins` | `Segoe UI` is Microsoft proprietary and unavailable on Google Fonts; `Plus Jakarta Sans` provides clean humanist geometry with `tabular-nums` | 2026-12-05 | Approved (Q1) |
| `A-002` | Cloud Firestore & Cloud Run both deploy in `asia-southeast1` | Minimizes latency and avoids cross-region database egress between Cloud Run (`inlaid-micron-471322-u5`) and Firestore (`romi-e2521`) | 2026-12-05 | Active |
| `A-003` | Firebase project `romi-e2521` has Anonymous, Email/Password, and Google Sign-In enabled in Firebase Auth Console | Required by Phase 1 anonymous `uid` creation and Phase 2 credential linking (`linkWithCredential`) | 2026-12-05 | Approved (Q3) |
| `A-004` | Firebase Service Account credentials (`FIREBASE_ADMIN_*`) or Cloud Run ADC will be bound before executing server-side integration tests | Required by `firebase-admin` token verification, atomic `romiId` minting, and `users/{uid}/private/kyc` writes | 2026-12-05 | Pending Setup |
| `A-005` | `ORS_API_KEY` will be supplied in `.env` / GCP Secret Manager before Sprint 3 routing & isochrone tests | Required for real OpenRouteService walking legs/isochrones under zero-dummy-data rule | 2026-12-05 | Pending Setup |
| `A-006` | `docs/Mcp.md` normalized to lowercase `docs/mcp.md` (`git mv`) in Sprint 0 | Linux GitHub Actions CI is case-sensitive whereas Windows NTFS is case-insensitive; all `./Mcp.md` links updated to `./mcp.md` | 2026-12-05 | Confirmed (Sprint 0) |
| `A-007` | `docs/mcpcheck.md` Part A/B/C gates remain `skipped-pending-supply` until user supplies `docs/mcpcheck.md` | Enforced by `docs/prompt.md` §5.3 ("never improvise checks") | 2026-12-05 | Approved (Q6) |
| `A-008` | Both `GEMINI_API_KEY` and `SARVAM_API_KEY` shared in setup prompt will be rotated by the user before public production launch | Security hygiene per `docs/CVE.md` §7 | 2026-12-05 | Recommended |
| `A-009` | Cloud Run `min-instances` starts at `0` in `preview` and `1` in production if cold-start voice latency matters | Balances cost against WebSocket token & Next.js cold-start latency | 2026-12-05 | Active |
| `A-010` | Package versions and skill repo SHAs (`jakubkrehel/skills`, `anthropics/skills`, `vercel-labs/agent-skills`) will be pinned here upon Sprint 0 install | Supply-chain control per `docs/mcp.md` §9 | 2026-12-05 | Pending Sprint 0 |
| `A-011` | `harness/state/budgets.json` scales to `max_parallel_agents: 6`, `max_diff_lines_per_lane: 800`, `max_files_per_lane: 30` | Supports up to 6 disjoint parallel builder lanes per wave across the accelerated Sprint 0–6 delivery window (55 PRs / 200 commits) while keeping each PR cleanly scoped and enforced by `scripts/guard_paths.py` | 2026-12-05 | Approved (Sprint 0) |
