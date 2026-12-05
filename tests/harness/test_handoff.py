import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import breaker as br


BUILDER_ROLE = """## Purpose
Build features.
## Responsibilities
Implement lane.
## Prerequisites
Plan ready.
## Inputs
- `03-plan.md`
## Outputs
- `05-build-*.md`
## Allowed paths
- `src/lib/**`
- `harness/artifacts/<TASK-ID>/05-build-*.md`
## Forbidden
- `tests/**`
## Process
1. Code
## Iteration policy
Max 3
## Completion criteria
Green
## Checks to run
- `bunx vitest run`
## Escalation
Orchestrator
"""


def _setup_handoff_env(root: Path) -> Path:
    (root / "docs").mkdir(parents=True, exist_ok=True)
    (root / "harness/roles").mkdir(parents=True, exist_ok=True)
    (root / "harness/artifacts/T-0001").mkdir(parents=True, exist_ok=True)
    (root / "docs/harness.md").write_text(
        "# harness.md\n## 5. Acceptance Criteria\n- `AC-001-a`: First AC\n- `AC-001-b`: Second AC\n",
        encoding="utf-8",
    )
    (root / "harness/roles/builder.md").write_text(BUILDER_ROLE, encoding="utf-8")
    (root / "harness/artifacts/T-0001/05-build-api.md").write_text(
        "# Build\nDone.\n", encoding="utf-8"
    )
    return root


def _valid_handoff() -> dict:
    return {
        "task_id": "T-0001",
        "from": "builder",
        "to": "reviewer",
        "artifact": "harness/artifacts/T-0001/05-build-api.md",
        "status": "complete",
        "summary": "Implemented src/lib/crypto.ts with AES-256-GCM.",
        "inputs_consumed": ["03-plan.md", "04-tests.md"],
        "acceptance_refs": ["AC-001-a"],
        "open_questions": [],
        "assumptions": [],
        "files_touched": ["src/lib/crypto.ts", "harness/artifacts/T-0001/05-build-api.md"],
        "checks_run": [{"cmd": "bunx vitest run", "exit": 0}],
        "next_expected_artifact": "06-review.md",
    }


def test_valid_handoff_passes(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    hp = r / "harness/artifacts/T-0001/handoff-builder-to-reviewer.json"
    hp.write_text(json.dumps(_valid_handoff()), encoding="utf-8")
    assert br.validate_handoff(hp, root=r) == []


def test_missing_artifact_rejected(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    (r / "harness/artifacts/T-0001/05-build-api.md").unlink()
    errs = br.validate_handoff(_valid_handoff(), root=r)
    assert any("artifact" in e.lower() for e in errs)


def test_status_not_complete_rejected(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    payload = _valid_handoff()
    payload["status"] = "blocked"
    errs = br.validate_handoff(payload, root=r)
    assert any("status" in e.lower() for e in errs)


def test_unknown_ac_ref_rejected(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    payload = _valid_handoff()
    payload["acceptance_refs"] = ["AC-999-z"]
    errs = br.validate_handoff(payload, root=r)
    assert any("AC-999-z" in e for e in errs)


def test_files_touched_outside_role_allowlist_rejected(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    payload = _valid_handoff()
    payload["files_touched"] = ["src/tests/unit/cheating.test.ts"]
    errs = br.validate_handoff(payload, root=r)
    assert any("allow" in e.lower() or "out-of-lane" in e.lower() for e in errs)


def test_empty_checks_run_rejected_for_roles_requiring_checks(tmp_path: Path):
    r = _setup_handoff_env(tmp_path)
    payload = _valid_handoff()
    payload["checks_run"] = []
    errs = br.validate_handoff(payload, root=r)
    assert any("checks_run" in e for e in errs)
