import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import check_harness as ch


ROLE = "\n".join(f"## {s}\n- content" for s in ch.ROLE_SECTIONS)
AGENT = "---\nname: builder\nrole_file: harness/roles/builder.md\n---\nPointer.\n"


def make_minimal_harness(root: Path) -> Path:
    for d in (
        "harness/agents",
        "harness/roles",
        "harness/state/locks",
        "harness/standards",
        "harness/workflows",
        "harness/tools",
        "harness/logs",
        "docs",
    ):
        (root / d).mkdir(parents=True, exist_ok=True)

    (root / "harness/agents/builder.md").write_text(AGENT, encoding="utf-8")
    (root / "harness/roles/builder.md").write_text(ROLE, encoding="utf-8")
    (root / "harness/state/budgets.json").write_text(
        json.dumps({k: 1 for k in ch.BREAKER_KEYS}), encoding="utf-8"
    )
    (root / "harness/state/state.json").write_text(
        json.dumps(
            {
                "harness_version": "1.0.0",
                "mode": "EXECUTE",
                "sprint": 1,
                "current_stage": "build",
                "attempts": {},
                "breaker": {"tripped": False, "reason": None},
                "updated_at": "2026-12-05T00:00:00Z",
            }
        ),
        encoding="utf-8",
    )
    (root / "harness/state/state.schema.json").write_text(
        json.dumps({"type": "object", "required": ch.STATE_KEYS}), encoding="utf-8"
    )
    (root / "harness/profile.yaml").write_text(
        "project_type: web-app\ndisabled_roles: []\n", encoding="utf-8"
    )
    (root / "harness/skills.lock.yaml").write_text("skills: []\n", encoding="utf-8")
    (root / "harness/tools/registry.yaml").write_text(
        "tools:\n  - name: file_read\n    kind: builtin\n    allowed_roles: [all]\n    approval: auto\n",
        encoding="utf-8",
    )
    (root / "harness/tools/sandbox.md").write_text("# Sandbox\nRules.\n", encoding="utf-8")
    for wf in ("pipeline.md", "sprint-template.md", "parallel-lanes.md"):
        (root / "harness/workflows" / wf).write_text(f"# {wf}\nConfigured.\n", encoding="utf-8")
    for std in (
        "coding.md",
        "testing.md",
        "git.md",
        "handoff-contract.md",
        "definition-of-done.md",
    ):
        (root / "harness/standards" / std).write_text(f"# {std}\nConfigured.\n", encoding="utf-8")
    (root / "harness/backlog.md").write_text("# Backlog\n- REQ-001\n", encoding="utf-8")
    (root / "harness/logs/events.jsonl").write_text("", encoding="utf-8")

    (root / "AGENTS.md").write_text(
        "# Index\n[roles](harness/roles/builder.md)\n", encoding="utf-8"
    )
    (root / "docs/raw.md").write_text("# Raw\nRomi Pune mobility.\n", encoding="utf-8")
    (root / "docs/prompt.md").write_text("# Prompt\nManual.\n", encoding="utf-8")
    (root / "docs/mcp.md").write_text("# MCP\nCatalog.\n", encoding="utf-8")
    (root / "docs/mcpguide.md").write_text("# MCP Guide\nPolicy.\n", encoding="utf-8")
    (root / "docs/harness.md").write_text(
        "\n".join(
            f"## {i}. {h}\n" + ("" if h == "Open Questions" else "Configured content.")
            for i, h in enumerate(ch.HARNESS_HEADINGS, 1)
        ),
        encoding="utf-8",
    )
    return root


def test_valid_minimal_harness_passes_all_checks(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    for fn in (
        ch.check_required_files,
        ch.check_harness_md,
        ch.check_agents_and_roles,
        ch.check_agents_md,
        ch.check_state,
        ch.check_budgets,
        ch.check_locks,
        ch.check_secrets,
        ch.check_unconfigured,
        ch.check_stale,
    ):
        assert fn(r) == [], fn.__name__


def test_missing_required_files_detected(tmp_path: Path):
    errs = ch.check_required_files(tmp_path)
    assert any("missing:" in e for e in errs)
    assert any("AGENTS.md" in e for e in errs)


def test_required_files_does_not_fail_when_mcpcheck_absent(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    assert not (r / "docs/mcpcheck.md").exists()
    assert ch.check_required_files(r) == []
    status = ch.check_mcpcheck_status(r)
    assert status["status"] == "skipped-pending-supply"


def test_mcpcheck_status_present_when_supplied(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "docs/mcpcheck.md").write_text("# mcpcheck\nPart A\n", encoding="utf-8")
    status = ch.check_mcpcheck_status(r)
    assert status["status"] == "ok"


def test_harness_md_missing_heading_and_glossary(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    assert "Glossary" in ch.HARNESS_HEADINGS
    txt = (r / "docs/harness.md").read_text(encoding="utf-8").replace("## 17. Glossary", "## 17. Misc")
    (r / "docs/harness.md").write_text(txt, encoding="utf-8")
    errs = ch.check_harness_md(r)
    assert any("Glossary" in e for e in errs)


def test_open_questions_block_sprint_one(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    txt = (r / "docs/harness.md").read_text(encoding="utf-8").replace(
        "## 15. Open Questions\n", "## 15. Open Questions\nWhich DB?\n"
    )
    (r / "docs/harness.md").write_text(txt, encoding="utf-8")
    assert any("Open Questions" in e for e in ch.check_harness_md(r))


def test_agent_without_role_detected(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "harness/roles/builder.md").unlink()
    assert any("agent without role" in e for e in ch.check_agents_and_roles(r))


def test_role_missing_section_detected(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "harness/roles/builder.md").write_text("## Purpose\nOnly one.\n", encoding="utf-8")
    assert any("missing section" in e for e in ch.check_agents_and_roles(r))


def test_fat_agent_rejected(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "harness/agents/builder.md").write_text(AGENT + "\n" * 45, encoding="utf-8")
    assert any("too long" in e for e in ch.check_agents_and_roles(r))


def test_disabled_roles_in_profile_yaml_honored(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "harness/roles/designer.md").write_text(ROLE, encoding="utf-8")
    (r / "harness/profile.yaml").write_text(
        "project_type: web-app\ndisabled_roles:\n  - designer\n", encoding="utf-8"
    )
    assert ch.check_agents_and_roles(r) == []


def test_agents_md_broken_link_and_length(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "AGENTS.md").write_text("[x](nope.md)\n" + "line\n" * 160, encoding="utf-8")
    errs = ch.check_agents_md(r)
    assert any("broken link" in e for e in errs) and any("150" in e for e in errs)


def test_bad_state_mode_and_missing_keys_detected(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    s = json.loads((r / "harness/state/state.json").read_text(encoding="utf-8"))
    s["mode"] = "YOLO"
    del s["breaker"]
    (r / "harness/state/state.json").write_text(json.dumps(s), encoding="utf-8")
    errs = ch.check_state(r)
    assert any("invalid mode" in e for e in errs)
    assert any("missing key: breaker" in e for e in errs)


def test_budget_must_be_positive_ints(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    b = {k: 1 for k in ch.BREAKER_KEYS}
    b["max_stage_retries"] = 0
    b["max_parallel_agents"] = True
    (r / "harness/state/budgets.json").write_text(json.dumps(b), encoding="utf-8")
    errs = ch.check_budgets(r)
    assert any("max_stage_retries" in e for e in errs)
    assert any("max_parallel_agents" in e for e in errs)


def test_overlapping_lane_locks_detected(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    for n in ("lane-a", "lane-b"):
        (r / f"harness/state/locks/{n}.json").write_text(
            json.dumps({"owns": ["src/app/page.tsx"]}), encoding="utf-8"
        )
    assert ch.check_locks(r)


def test_secret_detection_includes_gemini_and_sarvam_patterns(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "docs/leak-aws.md").write_text("key=" + "AKIA" + ("A" * 16), encoding="utf-8")
    (r / "docs/leak-gemini.md").write_text("GEMINI=" + "AQ." + ("x" * 26), encoding="utf-8")
    (r / "docs/leak-sarvam.md").write_text("SARVAM=" + "sk_" + "test_" + ("x" * 24), encoding="utf-8")
    errs = ch.check_secrets(r)
    assert any("leak-aws.md" in e for e in errs)
    assert any("leak-gemini.md" in e for e in errs)
    assert any("leak-sarvam.md" in e for e in errs)


def test_placeholder_and_blank_files_flagged_unconfigured(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "AGENTS.md").write_text("# Index\nTODO fill commands\n", encoding="utf-8")
    (r / "harness/roles/builder.md").write_text("   \n", encoding="utf-8")
    errs = ch.check_unconfigured(r)
    assert any("AGENTS.md" in e for e in errs) and any("blank" in e for e in errs)


def test_stale_when_problem_statement_changes(tmp_path: Path):
    r = make_minimal_harness(tmp_path)
    (r / "docs/raw.md").write_text("v1", encoding="utf-8")
    s = json.loads((r / "harness/state/state.json").read_text(encoding="utf-8"))
    s["derived_from"] = {"raw_md_sha": hashlib.sha256(b"v1").hexdigest()}
    (r / "harness/state/state.json").write_text(json.dumps(s), encoding="utf-8")
    assert ch.check_stale(r) == []
    (r / "docs/raw.md").write_text("v2 — requirements changed", encoding="utf-8")
    assert any(e.startswith("stale:") for e in ch.check_stale(r))


def test_classify_maps_messages_to_reconcile_statuses():
    assert ch.classify("missing: AGENTS.md") == "MISSING"
    assert ch.classify("unconfigured: AGENTS.md is blank") == "UNCONFIGURED"
    assert ch.classify("stale: docs/raw.md changed") == "STALE"
    assert ch.classify("drifted: AGENTS.md hand-edited") == "DRIFTED"
    assert ch.classify("state.json invalid mode") == "INVALID"


def test_json_gap_list_and_mcpcheck_exit_zero_when_healthy(tmp_path: Path, monkeypatch, capsys):
    r = make_minimal_harness(tmp_path)
    monkeypatch.setattr(ch, "ROOT", r)
    assert ch.main([]) == 0
    out = capsys.readouterr().out
    assert "skipped-pending-supply" in out
    assert ch.main(["--json"]) == 0
    assert json.loads(capsys.readouterr().out) == []


def test_json_gap_list_reports_missing(tmp_path: Path, monkeypatch, capsys):
    monkeypatch.setattr(ch, "ROOT", tmp_path)
    monkeypatch.setattr(ch, "CHECKS", [lambda root=tmp_path: ch.check_required_files(root)])
    assert ch.main(["--json"]) == 1
    out = json.loads(capsys.readouterr().out)
    assert out and all(o["status"] == "MISSING" for o in out)


def test_diff_catches_forbidden_cheating_patterns(capsys, monkeypatch):
    sample_diff = "\n".join(
        [
            "+++ b/src/tests/unit/foo.test.ts",
            "+test.skip('flaky', () => {});",
            "+it.skip('also skipped', () => {});",
            "+xit('disabled', () => {});",
            "+// eslint-disable-next-line @typescript-eslint/no-explicit-any",
            "+x = 1  # noqa",
            "+try { work(); } catch {} ",
        ]
    )
    findings = ch.check_diff(sample_diff)
    assert len(findings) >= 6
    assert any("test.skip" in f for f in findings)
    assert any("it.skip" in f for f in findings)
    assert any("xit" in f for f in findings)
    assert any("eslint-disable" in f for f in findings)
    assert any("# noqa" in f for f in findings)
    assert any("catch" in f for f in findings)

    monkeypatch.setattr(ch, "check_diff", lambda diff_text=None, root=None: findings)
    assert ch.main(["--diff"]) == 1
    assert "test.skip" in capsys.readouterr().out
