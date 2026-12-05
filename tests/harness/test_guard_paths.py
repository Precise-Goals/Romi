import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import guard_paths as gp


BUILDER_ROLE = """## Purpose
Build features in lane.
## Responsibilities
Implement code.
## Prerequisites
Plan ready.
## Inputs
- `03-plan.md`
## Outputs
- `05-build-*.md`
## Allowed paths
- `src/lib/**`
- `src/app/api/**`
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
- `bun run lint`
## Escalation
Orchestrator
"""


def _setup_roles_and_locks(root: Path) -> Path:
    (root / "harness/roles").mkdir(parents=True, exist_ok=True)
    (root / "harness/state/locks").mkdir(parents=True, exist_ok=True)
    (root / "harness/roles/builder.md").write_text(BUILDER_ROLE, encoding="utf-8")
    return root


def test_parse_allowed_paths_from_role_md(tmp_path: Path):
    r = _setup_roles_and_locks(tmp_path)
    patterns = gp.parse_allowed_paths(r / "harness/roles/builder.md")
    assert "src/lib/**" in patterns
    assert "src/app/api/**" in patterns
    assert "harness/artifacts/<TASK-ID>/05-build-*.md" in patterns


def test_in_lane_writes_pass_zero_exit(tmp_path: Path):
    r = _setup_roles_and_locks(tmp_path)
    exit_code = gp.main(
        [
            "--root",
            str(r),
            "--role",
            "builder",
            "--files",
            "src/lib/crypto.ts",
            "src/app/api/health/route.ts",
            "harness/artifacts/T-0001/05-build-api.md",
        ]
    )
    assert exit_code == 0


def test_out_of_lane_write_exits_nonzero(tmp_path: Path):
    r = _setup_roles_and_locks(tmp_path)
    exit_code = gp.main(
        [
            "--root",
            str(r),
            "--role",
            "builder",
            "--files",
            "src/lib/crypto.ts",
            "docs/harness.md",
        ]
    )
    assert exit_code != 0


def test_lock_ownership_and_overlap_checks(tmp_path: Path):
    r = _setup_roles_and_locks(tmp_path)
    (r / "harness/state/locks/lane-a.json").write_text(
        json.dumps({"lane": "lane-a", "role": "builder", "owns": ["src/lib/**"]}),
        encoding="utf-8",
    )
    (r / "harness/state/locks/lane-b.json").write_text(
        json.dumps({"lane": "lane-b", "role": "builder", "owns": ["src/app/api/**"]}),
        encoding="utf-8",
    )

    # Lane A touching its own lock passes
    assert (
        gp.main(
            [
                "--root",
                str(r),
                "--role",
                "builder",
                "--lane",
                "lane-a",
                "--files",
                "src/lib/env.ts",
            ]
        )
        == 0
    )

    # Lane A touching Lane B's owned path fails even though role allows src/app/api/**
    assert (
        gp.main(
            [
                "--root",
                str(r),
                "--role",
                "builder",
                "--lane",
                "lane-a",
                "--files",
                "src/app/api/health/route.ts",
            ]
        )
        != 0
    )

    # Overlapping lock files detected
    (r / "harness/state/locks/lane-c.json").write_text(
        json.dumps({"lane": "lane-c", "role": "builder", "owns": ["src/lib/env.ts"]}),
        encoding="utf-8",
    )
    assert gp.check_lock_overlaps(gp.load_locks(r))


def test_git_diff_fallback_used_when_files_omitted(tmp_path: Path, monkeypatch):
    r = _setup_roles_and_locks(tmp_path)
    monkeypatch.setattr(gp, "get_git_diff_files", lambda root=r: ["src/tests/unit/bad.test.ts"])
    assert gp.main(["--root", str(r), "--role", "builder"]) != 0
