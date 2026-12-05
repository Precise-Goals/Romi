#!/usr/bin/env python3
"""Deterministic linter and reconcile detector for the Romi harness. Exit 0 = healthy."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

REQUIRED = [
    "AGENTS.md",
    "docs/raw.md",
    "docs/harness.md",
    "docs/prompt.md",
    "docs/mcp.md",
    "docs/mcpguide.md",
    "harness/profile.yaml",
    "harness/skills.lock.yaml",
    "harness/state/state.json",
    "harness/state/state.schema.json",
    "harness/state/budgets.json",
    "harness/tools/registry.yaml",
    "harness/tools/sandbox.md",
    "harness/workflows/pipeline.md",
    "harness/workflows/sprint-template.md",
    "harness/workflows/parallel-lanes.md",
    "harness/standards/coding.md",
    "harness/standards/testing.md",
    "harness/standards/git.md",
    "harness/standards/handoff-contract.md",
    "harness/standards/definition-of-done.md",
    "harness/logs/events.jsonl",
]

HARNESS_HEADINGS = [
    "Problem Statement",
    "Goals & Non-Goals",
    "Users & Use Cases",
    "Requirements",
    "Acceptance Criteria",
    "Architecture & Tech Stack",
    "Project Structure",
    "Commands",
    "Coding & Testing Standards",
    "Tools, APIs & MCP Servers",
    "Autonomy & Approval Matrix",
    "Sprint Plan",
    "Risks & Mitigations",
    "Assumptions",
    "Open Questions",
    "Definition of Done",
    "Glossary",
]

ROLE_SECTIONS = [
    "Purpose",
    "Responsibilities",
    "Prerequisites",
    "Inputs",
    "Outputs",
    "Allowed paths",
    "Forbidden",
    "Process",
    "Iteration policy",
    "Completion criteria",
    "Checks to run",
    "Escalation",
]

BREAKER_KEYS = [
    "max_stage_retries",
    "max_identical_failures",
    "max_diff_lines_per_lane",
    "max_files_per_lane",
    "max_parallel_agents",
    "max_session_minutes",
    "max_tool_calls_per_stage",
    "no_progress_window",
]

STATE_KEYS = [
    "harness_version",
    "mode",
    "sprint",
    "current_stage",
    "attempts",
    "breaker",
    "updated_at",
]

VALID_MODES = {"DISCOVERY", "CURATION", "SCAFFOLD", "EXECUTE", "RETRO"}

SECRET_RE = re.compile(
    r"(AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|sk_[A-Za-z0-9_]{20,}|AQ\.[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)"
)

PLACEHOLDER_RE = re.compile(r"\b(TODO|TBD|FIXME)\b|<describe here>|\{\{[^}]*\}\}")

CONFIGURABLE = [
    "AGENTS.md",
    "harness/agents",
    "harness/roles",
    "harness/standards",
    "harness/workflows",
    "harness/tools",
    "harness/backlog.md",
]

GENERATED_HEADER_RE = re.compile(
    r"^<!--\s*generated-by:\s*harness\s+v1\s*\|\s*source:\s*([^|@]+)@([0-9a-fA-F]+)\s*\|\s*hash:\s*([0-9a-fA-F]+)\s*-->\s*(?:\r?\n)?"
)

NEXTJS_RULES_RE = re.compile(
    r"<!--\s*BEGIN:nextjs-agent-rules\s*-->.*?<!--\s*END:nextjs-agent-rules\s*-->\s*",
    re.S,
)

DIFF_CHEAT_PATTERNS = [
    ("test.skip", re.compile(r"\btest\.skip\b")),
    ("it.skip", re.compile(r"\bit\.skip\b")),
    ("describe.skip", re.compile(r"\bdescribe\.skip\b")),
    ("xit", re.compile(r"\bxit\s*\(")),
    ("xdescribe", re.compile(r"\bxdescribe\s*\(")),
    ("eslint-disable", re.compile(r"eslint-disable")),
    ("# noqa", re.compile(r"#\s*noqa\b")),
    ("empty catch {}", re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}")),
]


def _load(p: Path) -> dict:
    try:
        data = json.loads(Path(p).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def parse_disabled_roles(root: Path = ROOT) -> set[str]:
    """Parse disabled_roles from harness/profile.yaml using stdlib only."""
    profile = root / "harness/profile.yaml"
    if not profile.exists():
        return set()
    lines = profile.read_text(encoding="utf-8", errors="ignore").splitlines()
    disabled: set[str] = set()
    in_block = False
    base_indent = 0
    for raw in lines:
        line = raw.split("#", 1)[0].rstrip()
        if not line.strip():
            continue
        m_inline = re.match(r"^(\s*)disabled_roles\s*:\s*\[(.*?)\]\s*$", line)
        if m_inline:
            items = [x.strip().strip("'\"") for x in m_inline.group(2).split(",")]
            disabled.update(x for x in items if x)
            in_block = False
            continue
        m_key = re.match(r"^(\s*)disabled_roles\s*:\s*$", line)
        if m_key:
            in_block = True
            base_indent = len(m_key.group(1))
            continue
        if in_block:
            indent = len(line) - len(line.lstrip())
            stripped = line.strip()
            if indent > base_indent and stripped.startswith("-"):
                val = stripped[1:].strip().strip("'\"")
                if val:
                    disabled.add(val)
            else:
                in_block = False
    return disabled


def strip_nextjs_agent_rules(text: str) -> str:
    """Exclude the Next.js-managed agent rules block when hashing AGENTS.md."""
    cleaned = NEXTJS_RULES_RE.sub("", text)
    return cleaned.rstrip("\r\n") + ("\n" if text.endswith("\n") and cleaned else "")


def compute_body_hash(body: str, is_agents_md: bool = False) -> str:
    normalized = strip_nextjs_agent_rules(body) if is_agents_md else body
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def stamp_generated_header(
    body: str,
    source_sha: str,
    source_name: str = "harness.md",
    is_agents_md: bool = False,
) -> str:
    clean_body = GENERATED_HEADER_RE.sub("", body, count=1)
    body_sha = compute_body_hash(clean_body, is_agents_md=is_agents_md)
    header = f"<!-- generated-by: harness v1 | source: {source_name}@{source_sha} | hash: {body_sha} -->\n"
    return header + clean_body


def check_required_files(root: Path = ROOT) -> list[str]:
    return [f"missing: {p}" for p in REQUIRED if not (root / p).exists()]


def check_mcpcheck_status(root: Path = ROOT) -> dict[str, str]:
    p = root / "docs/mcpcheck.md"
    if not p.exists():
        return {"status": "skipped-pending-supply", "detail": "docs/mcpcheck.md absent"}
    return {"status": "ok", "detail": "docs/mcpcheck.md present"}


def check_harness_md(root: Path = ROOT) -> list[str]:
    p = root / "docs/harness.md"
    if not p.exists():
        return ["missing: docs/harness.md"]
    text = p.read_text(encoding="utf-8")
    errs = [
        f"harness.md missing heading: {h}"
        for h in HARNESS_HEADINGS
        if not re.search(rf"^#+\s*(\d+\.\s*)?{re.escape(h)}", text, re.M | re.I)
    ]
    m = re.search(
        r"^#+\s*(\d+\.\s*)?Open Questions\s*\n(.*?)(?=^#+\s|\Z)",
        text,
        re.M | re.S | re.I,
    )
    state = _load(root / "harness/state/state.json")
    if (
        m
        and isinstance(state.get("sprint"), int)
        and state.get("sprint", 0) >= 1
        and re.search(r"\S", re.sub(r"<!--.*?-->|\(.*?\)", "", m.group(2), flags=re.S))
    ):
        errs.append("harness.md Open Questions must be empty when sprint >= 1")
    return errs


def check_agents_and_roles(root: Path = ROOT) -> list[str]:
    errs: list[str] = []
    agents = root / "harness/agents"
    roles = root / "harness/roles"
    disabled = parse_disabled_roles(root)

    a_names = {p.stem for p in agents.glob("*.md")} if agents.exists() else set()
    r_names = {p.stem for p in roles.glob("*.md")} if roles.exists() else set()

    active_agents = a_names - disabled
    active_roles = r_names - disabled

    if len(active_agents) > 12:
        errs.append(f"too many enabled agents ({len(active_agents)} > 12)")

    errs += [f"agent without role: {n}" for n in sorted(active_agents - active_roles)]
    errs += [f"role without agent: {n}" for n in sorted(active_roles - active_agents)]

    for n in sorted(active_agents & active_roles):
        a = (agents / f"{n}.md").read_text(encoding="utf-8")
        if len(a.splitlines()) > 40:
            errs.append(f"agent too long (>40 lines): {n}")
        if f"role_file: harness/roles/{n}.md" not in a:
            errs.append(f"agent {n} missing role_file front-matter")
        r = (roles / f"{n}.md").read_text(encoding="utf-8")
        errs += [
            f"role {n} missing section: {s}"
            for s in ROLE_SECTIONS
            if not re.search(rf"^#+\s*{re.escape(s)}", r, re.M | re.I)
        ]
    return errs


def check_agents_md(root: Path = ROOT) -> list[str]:
    p = root / "AGENTS.md"
    if not p.exists():
        return ["missing: AGENTS.md"]
    text = p.read_text(encoding="utf-8")
    errs = ["AGENTS.md exceeds 150 lines"] if len(text.splitlines()) > 150 else []
    for link in re.findall(r"\]\((?!https?://|#|mailto:)([^)\s]+)\)", text):
        target = link.split("#", 1)[0]
        if target and not (root / target).exists():
            errs.append(f"AGENTS.md broken link: {link}")
    return errs


def check_state(root: Path = ROOT) -> list[str]:
    s = _load(root / "harness/state/state.json")
    if not s:
        return ["state.json missing or invalid JSON"]
    errs = [f"state.json missing key: {k}" for k in STATE_KEYS if k not in s]
    if s.get("mode") not in VALID_MODES:
        errs.append("state.json invalid mode")
    return errs


def check_budgets(root: Path = ROOT) -> list[str]:
    b = _load(root / "harness/state/budgets.json")
    if not b:
        return ["budgets.json missing or invalid JSON"]
    errs = []
    for k in BREAKER_KEYS:
        val = b.get(k)
        if isinstance(val, bool) or not isinstance(val, int) or val <= 0:
            errs.append(f"budgets.json bad/missing: {k}")
    return errs


def _paths_overlap(a: str, b: str) -> bool:
    na = a.strip().lstrip("./").rstrip("/")
    nb = b.strip().lstrip("./").rstrip("/")
    if na == nb:
        return True
    return na.startswith(nb + "/") or nb.startswith(na + "/")


def check_locks(root: Path = ROOT) -> list[str]:
    owners: list[tuple[str, str]] = []
    errs: list[str] = []
    d = root / "harness/state/locks"
    for f in sorted(d.glob("*.json")) if d.exists() else []:
        data = _load(f)
        for path in data.get("owns", []):
            for prev_path, prev_file in owners:
                if prev_file != f.name and _paths_overlap(path, prev_path):
                    errs.append(
                        f"path {path} owned by both {prev_file} and {f.name}"
                    )
            owners.append((path, f.name))
    return errs


def check_secrets(root: Path = ROOT) -> list[str]:
    errs: list[str] = []
    for base in ("harness", "docs", "AGENTS.md", ".mcp.json", "CLAUDE.md", ".cursor", ".github"):
        p = root / base
        files = [p] if p.is_file() else sorted(p.rglob("*")) if p.exists() else []
        for f in files:
            if not f.is_file() or f.suffix not in {".md", ".json", ".yaml", ".yml", ".jsonl", ".mdc", ""}:
                continue
            rel = f.relative_to(root).as_posix()
            content = f.read_text(encoding="utf-8", errors="ignore")
            if rel == "docs/prompt.md":
                # prompt.md §9.6 contains a literal unit-test fixture string for secret scanning.
                content = content.replace("key=AKIAABCDEFGHIJKLMNOP", "")
            if SECRET_RE.search(content):
                errs.append(f"possible secret in {rel}")
    return errs


def check_unconfigured(root: Path = ROOT) -> list[str]:
    """Existing-but-not-configured files: blank or still holding template placeholders."""
    errs: list[str] = []
    for base in CONFIGURABLE:
        p = root / base
        files = [p] if p.is_file() else sorted(p.rglob("*")) if p.exists() else []
        for f in files:
            if not f.is_file():
                continue
            txt = f.read_text(encoding="utf-8", errors="ignore")
            rel = f.relative_to(root).as_posix()
            if not txt.strip():
                errs.append(f"unconfigured: {rel} is blank")
            elif PLACEHOLDER_RE.search(txt):
                errs.append(f"unconfigured: {rel} still contains placeholders")
    return errs


def check_stale(root: Path = ROOT) -> list[str]:
    """Derived files older than the problem statement / plan they were generated from."""
    d = _load(root / "harness/state/state.json").get("derived_from") or {}
    errs: list[str] = []
    for key, rel in (("raw_md_sha", "docs/raw.md"), ("harness_md_sha", "docs/harness.md")):
        f = root / rel
        if key in d and f.exists() and d[key] != hashlib.sha256(f.read_bytes()).hexdigest():
            errs.append(f"stale: {rel} changed since harness was generated (re-run reconcile)")
    return errs


def inspect_reconcile_status(path: Path, root: Path = ROOT) -> dict[str, str]:
    rel = path.relative_to(root).as_posix() if path.is_absolute() else path.as_posix()
    target = path if path.is_absolute() else root / path

    if not target.exists():
        return {"path": rel, "status": "MISSING", "reason": f"{rel} does not exist"}

    text = target.read_text(encoding="utf-8", errors="ignore")
    is_agents = rel == "AGENTS.md"
    effective_text = strip_nextjs_agent_rules(text) if is_agents else text

    if not effective_text.strip() or PLACEHOLDER_RE.search(effective_text):
        return {"path": rel, "status": "UNCONFIGURED", "reason": f"{rel} blank or has placeholders"}

    m = GENERATED_HEADER_RE.match(effective_text)
    if m:
        source_name, source_sha, expected_hash = m.group(1).strip(), m.group(2), m.group(3)
        body = effective_text[m.end() :]
        actual_hash = compute_body_hash(body, is_agents_md=is_agents)
        if actual_hash != expected_hash:
            return {
                "path": rel,
                "status": "DRIFTED",
                "reason": f"{rel} hand-edited (header hash mismatch)",
            }

        source_path = root / "docs" / source_name
        if source_path.exists():
            current_source_sha = hashlib.sha256(source_path.read_bytes()).hexdigest()
            if current_source_sha != source_sha:
                return {
                    "path": rel,
                    "status": "STALE",
                    "reason": f"{rel} derived from older {source_name}",
                }

    return {"path": rel, "status": "OK", "reason": "up to date"}


def check_reconcile_hashes(root: Path = ROOT) -> list[str]:
    errs: list[str] = []
    candidates: list[Path] = []
    for base in ("AGENTS.md", "CLAUDE.md", "harness"):
        p = root / base
        if p.is_file():
            candidates.append(p)
        elif p.exists():
            candidates.extend(
                sorted(f for f in p.rglob("*.md") if ".backup" not in f.parts and "artifacts" not in f.parts)
            )
    for f in candidates:
        txt = f.read_text(encoding="utf-8", errors="ignore")
        rel = f.relative_to(root).as_posix()
        effective = strip_nextjs_agent_rules(txt) if rel == "AGENTS.md" else txt
        if not GENERATED_HEADER_RE.match(effective):
            continue
        info = inspect_reconcile_status(f, root=root)
        if info["status"] == "DRIFTED":
            errs.append(f"drifted: {info['reason']}")
        elif info["status"] == "STALE":
            errs.append(f"stale: {info['reason']}")
    return errs


def safe_reconcile_write(
    path: Path,
    new_body: str,
    source_sha: str,
    root: Path = ROOT,
    source_name: str = "harness.md",
) -> dict[str, str]:
    target = path if path.is_absolute() else root / path
    rel = target.relative_to(root).as_posix()
    info = inspect_reconcile_status(target, root=root)
    stamped = stamp_generated_header(
        new_body,
        source_sha=source_sha,
        source_name=source_name,
        is_agents_md=(rel == "AGENTS.md"),
    )

    if info["status"] == "DRIFTED":
        proposed_path = root / "harness/.backup" / f"{rel}.proposed"
        proposed_path.parent.mkdir(parents=True, exist_ok=True)
        proposed_path.write_text(stamped, encoding="utf-8")
        return {
            "action": "PROPOSED_ONLY",
            "status": "DRIFTED",
            "proposed_path": proposed_path.relative_to(root).as_posix(),
        }

    if target.exists():
        backup_path = root / "harness/.backup" / f"{rel}.bak"
        backup_path.parent.mkdir(parents=True, exist_ok=True)
        backup_path.write_text(target.read_text(encoding="utf-8", errors="ignore"), encoding="utf-8")

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(stamped, encoding="utf-8")
    return {"action": "WRITTEN", "status": info["status"], "path": rel}


def check_diff(diff_text: str | None = None, root: Path = ROOT) -> list[str]:
    if diff_text is None:
        proc = subprocess.run(
            ["git", "diff", "HEAD"],
            cwd=str(root),
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            proc = subprocess.run(
                ["git", "diff"],
                cwd=str(root),
                capture_output=True,
                text=True,
                check=False,
            )
        diff_text = proc.stdout

    findings: list[str] = []
    current_file = "<diff>"
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            current_file = line[4:].strip()
            continue
        if not line.startswith("+"):
            continue
        added = line[1:]
        for label, pattern in DIFF_CHEAT_PATTERNS:
            if pattern.search(added):
                findings.append(f"forbidden diff pattern ({label}) in {current_file}: {added.strip()}")
    return findings


CHECKS = [
    check_required_files,
    check_harness_md,
    check_agents_and_roles,
    check_agents_md,
    check_state,
    check_budgets,
    check_locks,
    check_secrets,
    check_unconfigured,
    check_stale,
    check_reconcile_hashes,
]


def classify(msg: str) -> str:
    head = msg.split(":", 1)[0].strip().lower()
    return {
        "missing": "MISSING",
        "unconfigured": "UNCONFIGURED",
        "stale": "STALE",
        "drifted": "DRIFTED",
    }.get(head, "INVALID")


def run_all_checks(root: Path = ROOT) -> list[str]:
    failures: list[str] = []
    for check in CHECKS:
        try:
            failures.extend(check(root))
        except TypeError:
            failures.extend(check())
    return failures


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Romi harness integrity linter")
    parser.add_argument("--json", action="store_true", help="Emit JSON gap list")
    parser.add_argument("--diff", action="store_true", help="Scan git diff for forbidden patterns")
    parser.add_argument("--root", type=Path, default=None, help="Override repo root")
    args = parser.parse_args(argv)

    root = args.root.resolve() if args.root else ROOT

    if args.diff:
        diff_failures = check_diff(root=root)
        if args.json:
            print(json.dumps([{"status": "INVALID", "detail": e} for e in diff_failures], indent=2))
            return 1 if diff_failures else 0
        for e in diff_failures:
            print(f"FAIL  {e}")
        print(f"{'DIFF OK' if not diff_failures else 'DIFF UNHEALTHY'} — {len(diff_failures)} problem(s)")
        return 1 if diff_failures else 0

    failures = run_all_checks(root=root)
    mcp_status = check_mcpcheck_status(root=root)

    if args.json:
        print(json.dumps([{"status": classify(e), "detail": e} for e in failures], indent=2))
        return 1 if failures else 0

    for e in failures:
        print(f"FAIL  {e}")
    print(f"mcpcheck: {mcp_status['status']} ({mcp_status['detail']})")
    print(f"{'OK' if not failures else 'HARNESS UNHEALTHY'} — {len(failures)} problem(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
