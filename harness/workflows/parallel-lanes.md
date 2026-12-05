# Parallel Lanes Protocol — Romi

> Up to `6` concurrent Builder lanes (`harness/state/budgets.json`: `max_parallel_agents: 6`).

## 1. Disjoint File Ownership Rules
- Before any parallel `Builder` lane begins, `Tech Lead` writes `03-plan.md` and one lock file per lane under `harness/state/locks/<lane>.json`:
  ```json
  {
    "lane": "api-saathi",
    "task_id": "T-0006",
    "owner": "builder",
    "owns": ["src/app/api/saathi/**"]
  }
  ```
- **Zero Overlap:** No two lock files may claim the same path or overlapping glob prefixes (enforced by `check_locks` in `scripts/check_harness.py`).
- **Shared Contracts First (Wave 1):** Shared types, Zod schemas, domain formulas (`crowd.ts`, `safetyScore.ts`), and repositories always land in Wave 1 before parallel Wave 2 UI/API/Test lanes branch.

## 2. Lane Verification & Merge Order
1. Each `Builder` lane executes strictly inside its assigned lock and `max_diff_lines_per_lane: 800` / `max_files_per_lane: 30`.
2. On lane completion, `Orchestrator` runs `python scripts/guard_paths.py --role builder` and Gate G1.
3. Any attempt to edit unowned files triggers Circuit Breaker #4 immediately (`scripts/breaker.py`).
4. Parallel post-merge review stages (`Reviewer`, `Security`, `Scribe`) write strictly to their distinct artifact files (`06-review.md`, `06b-security.md`, `08-docs.md`).
