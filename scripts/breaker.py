#!/usr/bin/env python3
"""Circuit breaker evaluator (docs/prompt.md §9.4) and handoff validator (§6.3)."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Iterable

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import guard_paths  # noqa: E402

ROOT = SCRIPT_DIR.parent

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

ROLES_REQUIRING_CHECKS = {"test-author", "builder", "reviewer", "security", "qa"}
VALID_HANDOFF_STATUSES = {"complete", "blocked", "needs-info"}
REQUIRED_HANDOFF_KEYS = {
    "task_id",
    "from",
    "to",
    "artifact",
    "status",
    "summary",
    "inputs_consumed",
    "acceptance_refs",
    "open_questions",
    "assumptions",
    "files_touched",
    "checks_run",
    "next_expected_artifact",
}


def load_budgets(root: Path = ROOT) -> dict[str, int]:
    p = root / "harness/state/budgets.json"
    if not p.exists():
        return dict(DEFAULT_BUDGETS)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            merged = dict(DEFAULT_BUDGETS)
            merged.update(data)
            return merged
    except Exception:
        pass
    return dict(DEFAULT_BUDGETS)


def load_state(root: Path = ROOT) -> dict:
    p = root / "harness/state/state.json"
    if not p.exists():
        return {}
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def compute_failure_signature(test_names: str | Iterable[str], error_text: str) -> str:
    """SHA-256 signature of normalized failing test names + error text."""
    if isinstance(test_names, str):
        names = [test_names.strip()] if test_names.strip() else []
    else:
        names = sorted(str(n).strip() for n in test_names if str(n).strip())
    payload = "\n".join(names) + "\n" + error_text.strip()
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _no_progress_tripped(failing_counts: list[int], window: int) -> bool:
    if window <= 1 or len(failing_counts) < window:
        return False
    if len(failing_counts) == window:
        return all(failing_counts[i] >= failing_counts[i - 1] for i in range(1, window))
    start = len(failing_counts) - window
    return all(failing_counts[i] >= failing_counts[i - 1] for i in range(start, len(failing_counts)))


def evaluate_breaker(
    root: Path = ROOT,
    stage: str | None = None,
    retries: int | None = None,
    failure_signatures: list[str] | None = None,
    diff_lines: int = 0,
    files_changed: int = 0,
    guard_violation: bool = False,
    forbidden_tool: bool = False,
    failing_counts: list[int] | None = None,
    elapsed_minutes: int | float = 0,
    tool_calls: int = 0,
    malformed_streak: int = 0,
) -> dict:
    budgets = load_budgets(root)
    state = load_state(root)
    reasons: list[str] = []

    active_stage = stage or state.get("current_stage")
    if retries is None and active_stage:
        retries = int((state.get("attempts") or {}).get(active_stage, 0))
    retries = retries or 0

    # 1. max_stage_retries
    if retries > budgets["max_stage_retries"]:
        reasons.append(
            f"max_stage_retries exceeded: {retries} > {budgets['max_stage_retries']}"
        )

    # 2. max_identical_failures
    if failure_signatures:
        counts = Counter(failure_signatures)
        top_sig, top_count = counts.most_common(1)[0]
        if top_count >= budgets["max_identical_failures"]:
            reasons.append(
                f"max_identical_failures reached: signature {top_sig[:12]} repeated {top_count} times"
            )

    # 3. diff size limits
    if diff_lines > budgets["max_diff_lines_per_lane"]:
        reasons.append(
            f"max_diff_lines_per_lane exceeded: {diff_lines} > {budgets['max_diff_lines_per_lane']}"
        )
    if files_changed > budgets["max_files_per_lane"]:
        reasons.append(
            f"max_files_per_lane exceeded: {files_changed} > {budgets['max_files_per_lane']}"
        )

    # 4. guard violation (immediate)
    if guard_violation:
        reasons.append("guard_violation: write outside allow-list")

    # 5. forbidden tool (immediate)
    if forbidden_tool:
        reasons.append("forbidden_tool: forbidden or unapproved tool use attempted")

    # 6. no_progress_window
    if failing_counts and _no_progress_tripped(failing_counts, budgets["no_progress_window"]):
        reasons.append(
            f"no_progress_window triggered: no reduction in failing tests over last {budgets['no_progress_window']} iterations"
        )

    # 7. budget exhaustion (time, tool calls)
    if elapsed_minutes > budgets["max_session_minutes"]:
        reasons.append(
            f"max_session_minutes exhausted: {elapsed_minutes} > {budgets['max_session_minutes']}"
        )
    if tool_calls > budgets["max_tool_calls_per_stage"]:
        reasons.append(
            f"max_tool_calls_per_stage exhausted: {tool_calls} > {budgets['max_tool_calls_per_stage']}"
        )

    # 8. malformed artifact or handoff twice in a row
    if malformed_streak >= 2:
        reasons.append(
            f"malformed artifact/handoff twice in a row (streak={malformed_streak})"
        )

    return {
        "tripped": bool(reasons),
        "reasons": reasons,
        "budgets": budgets,
    }


def trip_state(root: Path, reasons: list[str]) -> dict:
    state_path = root / "harness/state/state.json"
    state = load_state(root)
    state["breaker"] = {"tripped": True, "reason": "; ".join(reasons)}
    tmp_path = state_path.with_suffix(".json.tmp")
    tmp_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp_path, state_path)
    return state


def _extract_ac_ids(harness_md: Path) -> set[str]:
    if not harness_md.exists():
        return set()
    text = harness_md.read_text(encoding="utf-8", errors="ignore")
    return set(re.findall(r"\bAC-\d{3,}-[a-z0-9]+\b", text, re.I))


def validate_handoff(handoff: Path | str | dict, root: Path = ROOT) -> list[str]:
    """Validate handoff JSON against docs/prompt.md §6.3 contract."""
    if isinstance(handoff, (Path, str)):
        p = Path(handoff) if Path(handoff).is_absolute() else root / handoff
        if not p.exists():
            return [f"handoff file missing: {p}"]
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            return [f"malformed handoff JSON: {exc}"]
    elif isinstance(handoff, dict):
        data = handoff
    else:
        return ["malformed handoff: expected dict or file path"]

    if not isinstance(data, dict):
        return ["malformed handoff: root must be JSON object"]

    errs: list[str] = []
    missing_keys = sorted(REQUIRED_HANDOFF_KEYS - set(data.keys()))
    if missing_keys:
        errs.append(f"malformed handoff missing keys: {', '.join(missing_keys)}")
        return errs

    artifact_rel = str(data.get("artifact") or "").strip()
    if not artifact_rel or not (root / artifact_rel).exists():
        errs.append(f"artifact missing: {artifact_rel or '<empty>'}")

    if data.get("status") != "complete":
        errs.append(f"handoff status must be 'complete', got {data.get('status')!r}")

    summary_words = str(data.get("summary") or "").split()
    if len(summary_words) > 120:
        errs.append(f"summary exceeds 120 words ({len(summary_words)})")

    ac_refs = data.get("acceptance_refs")
    if not isinstance(ac_refs, list):
        errs.append("acceptance_refs must be a list")
    else:
        known_acs = _extract_ac_ids(root / "docs/harness.md")
        for ac in ac_refs:
            if ac not in known_acs:
                errs.append(f"unknown acceptance_ref '{ac}' not found in docs/harness.md")

    from_role = str(data.get("from") or "").strip()
    files_touched = data.get("files_touched")
    if not isinstance(files_touched, list):
        errs.append("files_touched must be a list")
    elif from_role:
        errs.extend(guard_paths.check_paths(role=from_role, files=[str(x) for x in files_touched], root=root))

    checks_run = data.get("checks_run")
    if from_role in ROLES_REQUIRING_CHECKS:
        if not isinstance(checks_run, list) or len(checks_run) == 0:
            errs.append(f"checks_run cannot be empty for role '{from_role}'")

    return errs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Evaluate circuit breaker conditions")
    parser.add_argument("--root", type=Path, default=None, help="Override repo root")
    parser.add_argument("--stage", default=None)
    parser.add_argument("--retries", type=int, default=None)
    parser.add_argument("--failure-sig", action="append", default=[])
    parser.add_argument("--diff-lines", type=int, default=0)
    parser.add_argument("--files-changed", type=int, default=0)
    parser.add_argument("--guard-violation", action="store_true")
    parser.add_argument("--forbidden-tool", action="store_true")
    parser.add_argument("--failing-counts", nargs="*", type=int, default=None)
    parser.add_argument("--elapsed-minutes", type=float, default=0)
    parser.add_argument("--tool-calls", type=int, default=0)
    parser.add_argument("--malformed-streak", type=int, default=0)
    parser.add_argument("--apply", action="store_true", help="Write breaker trip to state.json")
    parser.add_argument("--json", action="store_true", help="Print JSON verdict")
    args = parser.parse_args(argv)

    root = args.root.resolve() if args.root else ROOT
    verdict = evaluate_breaker(
        root=root,
        stage=args.stage,
        retries=args.retries,
        failure_signatures=args.failure_sig or None,
        diff_lines=args.diff_lines,
        files_changed=args.files_changed,
        guard_violation=args.guard_violation,
        forbidden_tool=args.forbidden_tool,
        failing_counts=args.failing_counts,
        elapsed_minutes=args.elapsed_minutes,
        tool_calls=args.tool_calls,
        malformed_streak=args.malformed_streak,
    )

    if verdict["tripped"] and args.apply:
        trip_state(root, verdict["reasons"])

    if args.json:
        print(json.dumps(verdict, indent=2))
    else:
        if verdict["tripped"]:
            for r in verdict["reasons"]:
                print(f"BREAKER TRIP  {r}")
        else:
            print("BREAKER OK")

    return 1 if verdict["tripped"] else 0


if __name__ == "__main__":
    sys.exit(main())
