import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import breaker as br


DEFAULT_BUDGETS = {
    "max_stage_retries": 3,
    "max_identical_failures": 2,
    "max_diff_lines_per_lane": 800,
    "max_files_per_lane": 30,
    "max_parallel_agents": 6,
    "max_session_minutes": 180,
    "max_tool_calls_per_stage": 250,
    "no_progress_window": 3,
}


def _setup_state(root: Path, budgets=None, state=None) -> Path:
    (root / "harness/state").mkdir(parents=True, exist_ok=True)
    (root / "harness/state/budgets.json").write_text(
        json.dumps(budgets or DEFAULT_BUDGETS), encoding="utf-8"
    )
    (root / "harness/state/state.json").write_text(
        json.dumps(
            state
            or {
                "harness_version": "1.0.0",
                "mode": "EXECUTE",
                "sprint": 1,
                "current_stage": "build",
                "attempts": {"build": 1},
                "breaker": {"tripped": False, "reason": None},
                "updated_at": "2026-12-05T00:00:00Z",
            }
        ),
        encoding="utf-8",
    )
    return root


def test_healthy_context_does_not_trip(tmp_path: Path):
    r = _setup_state(tmp_path)
    res = br.evaluate_breaker(
        root=r,
        stage="build",
        retries=3,
        failure_signatures=["sig1"],
        diff_lines=200,
        files_changed=10,
        guard_violation=False,
        forbidden_tool=False,
        failing_counts=[10, 6, 3],
        elapsed_minutes=45,
        tool_calls=80,
        malformed_streak=1,
    )
    assert res["tripped"] is False
    assert res["reasons"] == []


def test_condition_1_max_stage_retries(tmp_path: Path):
    r = _setup_state(tmp_path)
    res = br.evaluate_breaker(root=r, stage="build", retries=4)
    assert res["tripped"] is True
    assert any("max_stage_retries" in reason for reason in res["reasons"])


def test_condition_2_max_identical_failures_sha256(tmp_path: Path):
    r = _setup_state(tmp_path)
    sig = br.compute_failure_signature(["test_a", "test_b"], "AssertionError: 503 != 200")
    expected = hashlib.sha256(b"test_a\ntest_b\nAssertionError: 503 != 200").hexdigest()
    assert sig == expected

    res = br.evaluate_breaker(root=r, failure_signatures=[sig, sig])
    assert res["tripped"] is True
    assert any("max_identical_failures" in reason for reason in res["reasons"])


def test_condition_3_diff_size_and_file_count_limits(tmp_path: Path):
    r = _setup_state(tmp_path)
    res_lines = br.evaluate_breaker(root=r, diff_lines=801, files_changed=5)
    assert res_lines["tripped"] is True
    assert any("max_diff_lines_per_lane" in reason for reason in res_lines["reasons"])

    res_files = br.evaluate_breaker(root=r, diff_lines=100, files_changed=31)
    assert res_files["tripped"] is True
    assert any("max_files_per_lane" in reason for reason in res_files["reasons"])


def test_condition_4_guard_violation_immediate_trip(tmp_path: Path):
    r = _setup_state(tmp_path)
    res = br.evaluate_breaker(root=r, guard_violation=True)
    assert res["tripped"] is True
    assert any("guard_violation" in reason for reason in res["reasons"])


def test_condition_5_forbidden_tool_immediate_trip(tmp_path: Path):
    r = _setup_state(tmp_path)
    res = br.evaluate_breaker(root=r, forbidden_tool=True)
    assert res["tripped"] is True
    assert any("forbidden_tool" in reason for reason in res["reasons"])


def test_condition_6_no_progress_window(tmp_path: Path):
    r = _setup_state(tmp_path)
    # Improving counts do NOT trip
    assert br.evaluate_breaker(root=r, failing_counts=[8, 5, 2])["tripped"] is False
    # Stalled counts over window=3 DO trip
    res = br.evaluate_breaker(root=r, failing_counts=[5, 5, 5])
    assert res["tripped"] is True
    assert any("no_progress_window" in reason for reason in res["reasons"])
    # Regression over window=3 also trips
    res_worse = br.evaluate_breaker(root=r, failing_counts=[10, 4, 4, 5, 6])
    assert res_worse["tripped"] is True


def test_condition_7_budget_exhaustion_time_and_tool_calls(tmp_path: Path):
    r = _setup_state(tmp_path)
    res_time = br.evaluate_breaker(root=r, elapsed_minutes=181)
    assert res_time["tripped"] is True
    assert any("max_session_minutes" in reason for reason in res_time["reasons"])

    res_tools = br.evaluate_breaker(root=r, tool_calls=251)
    assert res_tools["tripped"] is True
    assert any("max_tool_calls_per_stage" in reason for reason in res_tools["reasons"])


def test_condition_8_malformed_artifact_or_handoff_twice_in_a_row(tmp_path: Path):
    r = _setup_state(tmp_path)
    assert br.evaluate_breaker(root=r, malformed_streak=1)["tripped"] is False
    res = br.evaluate_breaker(root=r, malformed_streak=2)
    assert res["tripped"] is True
    assert any("malformed" in reason for reason in res["reasons"])


def test_breaker_cli_updates_state_json_on_trip(tmp_path: Path):
    r = _setup_state(tmp_path)
    code = br.main(["--root", str(r), "--guard-violation", "--apply"])
    assert code != 0
    state = json.loads((r / "harness/state/state.json").read_text(encoding="utf-8"))
    assert state["breaker"]["tripped"] is True
    assert "guard_violation" in state["breaker"]["reason"]
