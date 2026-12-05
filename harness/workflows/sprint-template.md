# Sprint Ceremony Template — Romi

> Executed by `Orchestrator` per sprint (`Sprint 0`..`Sprint 6`) in `docs/prompt.md` §7.3.

## 1. Sprint Plan
1. Run G0 (`python scripts/check_harness.py && pytest tests/harness`).
2. Select task cluster(s) from `harness/backlog.md` aligned to `docs/architecture/git-pr-plan.md`.
3. Create `harness/tasks/<TASK-ID>.md` with `REQ-*` and `AC-*` mappings.
4. Create `harness/artifacts/<TASK-ID>/` skeletons (`01-spec.md` .. `08-docs.md`) and update `harness/state/state.json`.

## 2. Sprint Execute
1. Run sequential design stages: `PO-Spec` -> `Designer` -> `Tech Lead` (populates `harness/state/locks/*.json` for disjoint parallel lanes).
2. Run `Test Author` to emit failing tests + `04-tests.md` (red evidence).
3. Launch up to `6` parallel `Builder` lanes (`budgets.json.max_parallel_agents: 6`) on disjoint `feat/*` / `lane/*` branches; validate G1 per lane.
4. Merge lanes cleanly, run G2 (`vitest` + `next build`), and run `Reviewer` || `Security` || `Scribe` -> G3.
5. Run `QA` -> G4; on `FAIL`, increment `attempts`, consult `scripts/breaker.py`, and route back to the named stage.

## 3. Sprint Review & Demo
- Verify all targeted PRs merged cleanly into `preview` via `.github/workflows/pr-preview.yml`.
- Record user/QA sign-off in `harness/logs/decisions.log.md`.

## 4. Sprint Retro (Mode E)
- `Librarian` appends lessons to `docs/memory/lessons.md`, updates `AGENTS.md` if layout/commands evolved, and proposes harness tightenings.
- `Orchestrator` applies harness updates, runs G0, and logs session completion in `harness/logs/session.log.md`.
