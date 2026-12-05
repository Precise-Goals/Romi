# Definition of Done — Romi

> Derived from `docs/prompt.md` §12, `docs/harness.md` §16, and `SPEC.md` §1.

A task is **Done** only when **all** items below are verified with recorded evidence:

- [ ] **Artifacts & Handoffs:** Stages `01-spec.md` through `08-docs.md` exist under `harness/artifacts/<TASK-ID>/` and every `handoff-*.json` passed validation.
- [ ] **Gate G0 (Harness Integrity):** `python scripts/check_harness.py && pytest tests/harness` exits `0` (`mcpcheck` Parts A/B/C recorded as `skipped-pending-supply` until `docs/mcpcheck.md` is supplied).
- [ ] **Gate G1 & G2 (Lane & Merge):** `bun run lint`, `bunx prettier --check "src/**/*.{ts,tsx,css}"`, `bunx tsc --noEmit`, `bunx vitest run` (`>= 80%` coverage on changed lines), and `bun run build` (emitting `.next/standalone/server.js`) exit `0`.
- [ ] **Gate G3 (Review & Security):** `Reviewer` reports `0 BLOCKER` and `0 MAJOR`; `Security` reports `0 High/Critical` findings, `0` leaked secrets (`SECRET_RE`), and `0` PII exposure; `Scribe` updated relevant docs.
- [ ] **Gate G4 (QA & Mobile E2E):** Every `AC-*` has passing automated test evidence (`vitest` / `playwright` at `375x812` & `390x844`), zero skipped/xfail tests, and `jakubkrehel/skills` (`interface-review` & `break`) + `web-design-guidelines` report zero critical UI defects.
- [ ] **Romi Product Invariants:** Zero dummy data or silent mock fallbacks; `logError()` writes structured `console.error` on errors; only `Plus Jakarta Sans` loads; Next.js 16 `src/proxy.ts` and `<Suspense>`/`<Activity>` rules respected.
- [ ] **Guard & State Clean:** `python scripts/guard_paths.py` exits `0`, no circuit breaker tripped, `harness/state/state.json`, `harness/logs/events.jsonl`, `docs/memory/lessons.md`, and `AGENTS.md` updated.
