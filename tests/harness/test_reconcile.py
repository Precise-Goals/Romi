import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import check_harness as ch


NEXTJS_BLOCK = """<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

Heed deprecation notices.

<!-- END:nextjs-agent-rules -->"""


def _setup_repo(root: Path) -> tuple[Path, str]:
    (root / "docs").mkdir(parents=True, exist_ok=True)
    (root / "harness/state").mkdir(parents=True, exist_ok=True)
    harness_md = root / "docs/harness.md"
    harness_md.write_text("# harness.md\n## 1. Problem Statement\nRomi.\n", encoding="utf-8")
    harness_sha = hashlib.sha256(harness_md.read_bytes()).hexdigest()
    (root / "harness/state/state.json").write_text(
        json.dumps(
            {
                "harness_version": "1.0.0",
                "mode": "EXECUTE",
                "sprint": 1,
                "current_stage": "build",
                "attempts": {},
                "breaker": {"tripped": False},
                "derived_from": {"harness_md_sha": harness_sha},
                "updated_at": "2026-12-05T00:00:00Z",
            }
        ),
        encoding="utf-8",
    )
    return root, harness_sha


def test_reconcile_detects_missing_file(tmp_path: Path):
    r, _ = _setup_repo(tmp_path)
    status = ch.inspect_reconcile_status(r / "AGENTS.md", root=r)
    assert status["status"] == "MISSING"


def test_reconcile_detects_unconfigured_blank_and_placeholder(tmp_path: Path):
    r, _ = _setup_repo(tmp_path)
    agents = r / "AGENTS.md"
    agents.write_text("   \n", encoding="utf-8")
    assert ch.inspect_reconcile_status(agents, root=r)["status"] == "UNCONFIGURED"

    agents.write_text("# AGENTS.md\nCommands: TODO\n", encoding="utf-8")
    assert ch.inspect_reconcile_status(agents, root=r)["status"] == "UNCONFIGURED"


def test_reconcile_detects_stale_sha_mismatch(tmp_path: Path):
    r, harness_sha = _setup_repo(tmp_path)
    body = "# AGENTS.md — Romi\nReal content.\n"
    stamped = ch.stamp_generated_header(body, source_sha=harness_sha, is_agents_md=True)
    agents = r / "AGENTS.md"
    agents.write_text(stamped, encoding="utf-8")
    assert ch.inspect_reconcile_status(agents, root=r)["status"] == "OK"

    # Mutate docs/harness.md so source SHA changes -> STALE
    (r / "docs/harness.md").write_text("# harness.md\nUpdated requirements.\n", encoding="utf-8")
    res = ch.inspect_reconcile_status(agents, root=r)
    assert res["status"] == "STALE"
    assert any(e.startswith("stale:") for e in ch.check_reconcile_hashes(r))


def test_reconcile_detects_drifted_and_never_overwrites(tmp_path: Path):
    r, harness_sha = _setup_repo(tmp_path)
    body = "# AGENTS.md — Romi\nGenerated index.\n"
    stamped = ch.stamp_generated_header(body, source_sha=harness_sha, is_agents_md=True)
    agents = r / "AGENTS.md"
    agents.write_text(stamped, encoding="utf-8")

    # Hand-edit the generated file without updating the header hash -> DRIFTED
    hand_edited = stamped + "\n## Hand Note\nCustom human note.\n"
    agents.write_text(hand_edited, encoding="utf-8")

    res = ch.inspect_reconcile_status(agents, root=r)
    assert res["status"] == "DRIFTED"
    assert any(e.startswith("drifted:") for e in ch.check_reconcile_hashes(r))

    # Attempt reconcile write: must NOT overwrite DRIFTED file; must write .proposed backup
    outcome = ch.safe_reconcile_write(
        agents, new_body="# AGENTS.md — Romi\nNew generated.\n", source_sha=harness_sha, root=r
    )
    assert outcome["action"] == "PROPOSED_ONLY"
    assert agents.read_text(encoding="utf-8") == hand_edited
    proposed = r / "harness/.backup/AGENTS.md.proposed"
    assert proposed.exists()


def test_nextjs_agent_rules_block_does_not_trigger_false_drifted(tmp_path: Path):
    r, harness_sha = _setup_repo(tmp_path)
    body = "# AGENTS.md — Romi\nCanonical content.\n"
    stamped = ch.stamp_generated_header(body, source_sha=harness_sha, is_agents_md=True)
    agents = r / "AGENTS.md"

    # Simulate `next dev` injecting/updating the Next.js rules block at bottom OR top of AGENTS.md
    agents.write_text(stamped + "\n" + NEXTJS_BLOCK + "\n", encoding="utf-8")
    assert ch.inspect_reconcile_status(agents, root=r)["status"] == "OK"
    assert ch.check_reconcile_hashes(r) == []

    agents.write_text(NEXTJS_BLOCK + "\n\n" + stamped, encoding="utf-8")
    assert ch.inspect_reconcile_status(agents, root=r)["status"] == "OK"
    assert ch.check_reconcile_hashes(r) == []
