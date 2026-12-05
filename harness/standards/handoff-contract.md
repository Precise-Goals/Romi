# Handoff Contract — Romi

> Every stage transition emits `harness/artifacts/<TASK-ID>/handoff-<from>-to-<to>.json`.

## Schema

```json
{
  "task_id": "T-0001",
  "from": "tech-lead",
  "to": "test-author",
  "artifact": "harness/artifacts/T-0001/03-plan.md",
  "status": "complete",
  "summary": "Concise summary in 120 words or fewer describing outputs and key decisions.",
  "inputs_consumed": ["01-spec.md", "02-design.md"],
  "acceptance_refs": ["AC-001-a", "AC-002-a"],
  "open_questions": [],
  "assumptions": [],
  "files_touched": ["harness/artifacts/T-0001/03-plan.md"],
  "checks_run": [{"cmd": "python scripts/check_harness.py", "exit": 0}],
  "next_expected_artifact": "04-tests.md"
}
```

## Validation Rules (enforced by Orchestrator & `tests/harness/test_handoff.py`)

The Orchestrator **rejects** a handoff if any of the following hold:
1. Required JSON keys (`task_id`, `from`, `to`, `artifact`, `status`, `summary`, `inputs_consumed`, `acceptance_refs`, `open_questions`, `assumptions`, `files_touched`, `checks_run`, `next_expected_artifact`) are missing.
2. `artifact` file does not exist or still contains `status: pending` front-matter.
3. `status` is not `"complete"` (note `"blocked"` and `"needs-info"` trigger escalation instead of advancing).
4. `summary` exceeds 120 words.
5. Any `acceptance_refs` ID does not exist in `docs/harness.md` §5.
6. Any path in `files_touched` falls outside the sender role's `Allowed paths` or active `harness/state/locks/*.json`.
7. `checks_run` is empty for roles required to execute checks (`test-author`, `builder`, `reviewer`, `security`, `qa`), or any check recorded a non-zero exit code when claiming `"complete"`.
8. Two consecutive malformed handoffs trip Circuit Breaker #8 (`scripts/breaker.py`).
