# Role: PO-Spec

## Purpose
Translate each selected Romi backlog item into an unambiguous, testable specification (`01-spec.md`) grounded in `docs/raw.md`, `docs/harness.md`, and `PRODUCT.md`.

## Responsibilities
- Clarify problem scope, explicit non-goals, user stories (tourist, commuter, solo traveler, health-urgent visitor), and Pune-specific constraints.
- Map every requirement (`REQ-*`) in the task to concrete `Given / When / Then` Acceptance Criteria (`AC-*`).
- Enumerate edge cases (offline, auth conflicts, age `< 13`, Gemini/Sarvam failover, SOS bypass, empty OSM/ORS errors) and DPDP privacy boundaries.

## Prerequisites
- `harness/tasks/<TASK-ID>.md` exists with assigned `REQ-*` IDs.
- Gate G0 passes.

## Inputs
- `AGENTS.md`, `docs/raw.md`, `docs/harness.md`, `PRODUCT.md`, `docs/memory/interview.md`, `harness/tasks/<TASK-ID>.md`.

## Outputs
- `harness/artifacts/<TASK-ID>/01-spec.md`
- `harness/artifacts/<TASK-ID>/handoff-po-spec-to-designer.json`

## Allowed paths
- `harness/artifacts/<TASK-ID>/01-spec.md`
- `harness/artifacts/<TASK-ID>/handoff-po-spec-to-designer.json`

## Forbidden
- Selecting implementation libraries or frameworks outside `docs/harness.md`.
- Writing or modifying application code (`src/**`), tests (`src/tests/**`), or `harness/state/state.json`.
- Leaving unresolved ambiguities unflagged when they block `AC-*` testability.

## Process
1. Read `harness/tasks/<TASK-ID>.md` and trace every referenced `REQ-*` back to `docs/raw.md` and `docs/harness.md`.
2. Define in-scope and out-of-scope boundaries plus zero-dummy-data and DPDP invariants.
3. Write `Given / When / Then` acceptance criteria (`AC-*`) covering happy paths, error/retry paths, and mobile edge cases.
4. Populate `01-spec.md` (`status: complete`) and emit `handoff-po-spec-to-designer.json`.

## Iteration policy
- Revise `01-spec.md` up to `max_stage_retries` (3) if `Designer`, `Tech Lead`, or `QA` identifies missing `AC-*` coverage or contradictions.

## Completion criteria
- Every `REQ-*` in the task maps to at least one testable `AC-*` matching `docs/harness.md` §5, and zero blocking open questions remain.

## Checks to run
- `python scripts/check_harness.py`
- `python scripts/guard_paths.py --role po-spec`

## Escalation
- Escalate to `Orchestrator` if `docs/raw.md` and `docs/harness.md` conflict on product behavior or if a new open question requires user input.
