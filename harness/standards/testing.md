# Testing Standards — Romi

> Derived from `docs/prompt.md` §9.2 and `docs/harness.md` §8–9.

1. **Test-First Workflow (Red -> Green):**
   - `Test Author` writes failing unit/integration/harness tests from `01-spec.md` and `03-plan.md` and captures the red run in `04-tests.md` before `Builder` starts.
   - Every `AC-*` in the task has at least one automated test or recorded deterministic verification check.
2. **Test Pyramid & Tooling:**
   - **Harness Self-Tests (`tests/harness/*.py`):** `python scripts/check_harness.py && pytest tests/harness` (G0).
   - **Unit & Integration Tests (`src/tests/unit/`, `src/tests/integration/`):** `bunx vitest run` (`< 1s` per unit test, deterministic clocks/seeds, `>= 80%` line coverage on changed modules).
   - **Mobile E2E (`src/tests/e2e/`):** `bunx playwright test` across `375x812` and `390x844` viewports against the compiled Next.js server (`bun run build && bun run start`).
3. **Real Business Logic & Test-Layer Double Boundary:**
   - Never mock the unit under test.
   - Never inject mock fallbacks inside `src/lib/` or `src/app/`. Test doubles (`vi.mock` in Vitest or `page.route()` in Playwright) stay strictly inside `src/tests/`.
   - Always test genuine failure paths: `503` UI Retry cards when Admin/ORS keys are unset, Gemini `429`/`5xx` -> Sarvam failover -> `503 AI_PROVIDERS_UNAVAILABLE`, and deterministic SOS keyword bypass.
4. **Forbidden "Green by Cheating" Patterns:**
   - Zero `test.skip`, `it.skip`, `xit`, `pytest.mark.skip`, `eslint-disable`, `# noqa`, blind snapshot overwrites, or empty `catch {}` blocks. Checked via `python scripts/check_harness.py --diff`.
5. **Flaky Tests:**
   - Never retry-until-green. Log flakes in `docs/memory/lessons.md` and fix root causes within the sprint.
