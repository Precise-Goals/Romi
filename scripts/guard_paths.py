#!/usr/bin/env python3
"""Role allow-list and parallel lane ownership guard. Exit non-zero on out-of-lane writes."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _normalize_path(p: str) -> str:
    norm = p.replace("\\", "/").strip()
    while norm.startswith("./"):
        norm = norm[2:]
    return norm


def parse_allowed_paths(role_file: Path) -> list[str]:
    """Extract write allow-list patterns from `## Allowed paths` in a role markdown file."""
    text = role_file.read_text(encoding="utf-8")
    m = re.search(
        r"^#+\s*Allowed paths[^\n]*\n(.*?)(?=^#+\s|\Z)",
        text,
        re.M | re.S | re.I,
    )
    if not m:
        return []

    patterns: list[str] = []
    for raw_line in m.group(1).splitlines():
        line = raw_line.strip()
        if not line or line.startswith("<!--"):
            continue
        backticked = re.findall(r"`([^`]+)`", line)
        if backticked:
            for item in backticked:
                cleaned = _normalize_path(item)
                if cleaned:
                    patterns.append(cleaned)
            continue
        if line.startswith(("-", "*")):
            candidate = line[1:].strip()
            candidate = re.split(r"\s+(?:—|--|\(|#)", candidate, maxsplit=1)[0].strip()
            cleaned = _normalize_path(candidate)
            if cleaned and cleaned.lower() not in {"none", "nothing", "n/a"}:
                patterns.append(cleaned)
    return patterns


def _glob_to_regex(pattern: str) -> re.Pattern[str]:
    pat = _normalize_path(pattern)
    if pat.endswith("/"):
        pat = pat + "**"
    # Support placeholders such as <TASK-ID> inside artifact paths
    tokens: list[str] = []
    i = 0
    while i < len(pat):
        if pat[i] == "<" and ">" in pat[i:]:
            end = pat.index(">", i)
            tokens.append("[^/]+")
            i = end + 1
        elif pat[i : i + 3] == "**/":
            tokens.append("(?:.+/)?")
            i += 3
        elif pat[i : i + 2] == "**":
            tokens.append(".*")
            i += 2
        elif pat[i] == "*":
            tokens.append("[^/]*")
            i += 1
        elif pat[i] == "?":
            tokens.append("[^/]")
            i += 1
        else:
            tokens.append(re.escape(pat[i]))
            i += 1
    return re.compile("^" + "".join(tokens) + "$")


def path_matches(path: str, pattern: str) -> bool:
    norm_path = _normalize_path(path)
    return bool(_glob_to_regex(pattern).match(norm_path))


def load_locks(root: Path = ROOT) -> list[dict]:
    locks_dir = root / "harness/state/locks"
    if not locks_dir.exists():
        return []
    locks: list[dict] = []
    for f in sorted(locks_dir.glob("*.json")):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict):
            data = dict(data)
            data.setdefault("_file", f.name)
            data.setdefault("lane", f.stem)
            locks.append(data)
    return locks


def _patterns_overlap(p1: str, p2: str) -> bool:
    a = _normalize_path(p1).rstrip("/")
    b = _normalize_path(p2).rstrip("/")
    if a == b:
        return True
    if path_matches(a, b) or path_matches(b, a):
        return True
    base_a = a.split("*", 1)[0].rstrip("/")
    base_b = b.split("*", 1)[0].rstrip("/")
    if base_a and base_b and (base_a == base_b or base_a.startswith(base_b + "/") or base_b.startswith(base_a + "/")):
        if ("*" not in a and "*" not in b) or path_matches(base_a, b) or path_matches(base_b, a):
            return True
    return False


def check_lock_overlaps(locks: list[dict]) -> list[str]:
    errs: list[str] = []
    seen: list[tuple[str, str]] = []
    for lock in locks:
        fname = str(lock.get("_file") or lock.get("lane") or "unknown")
        for own in lock.get("owns", []):
            for prev_own, prev_file in seen:
                if prev_file != fname and _patterns_overlap(own, prev_own):
                    errs.append(f"lock overlap: {own} ({fname}) overlaps {prev_own} ({prev_file})")
            seen.append((own, fname))
    return errs


def check_paths(
    role: str,
    files: list[str],
    root: Path = ROOT,
    lane: str | None = None,
) -> list[str]:
    role_file = root / "harness/roles" / f"{role}.md"
    if not role_file.exists():
        return [f"role file missing: harness/roles/{role}.md"]

    allowed = parse_allowed_paths(role_file)
    if not allowed:
        return [f"role {role} defines no Allowed paths"]

    locks = load_locks(root)
    errs = check_lock_overlaps(locks)

    active_lock = None
    if lane:
        for lk in locks:
            if lk.get("lane") == lane or lk.get("_file") == f"{lane}.json":
                active_lock = lk
                break

    for raw_file in files:
        norm = _normalize_path(raw_file)
        if not norm:
            continue
        if not any(path_matches(norm, pat) for pat in allowed):
            errs.append(f"out-of-lane write for role '{role}': {norm}")
            continue

        if active_lock is not None:
            owns = active_lock.get("owns", [])
            if not any(path_matches(norm, pat) for pat in owns):
                errs.append(f"path '{norm}' not in lane '{lane}' ownership lock")
                continue

        for lk in locks:
            lk_lane = lk.get("lane")
            lk_role = lk.get("role")
            if lane and lk_lane == lane:
                continue
            if not lane and lk_role == role:
                continue
            if any(path_matches(norm, pat) for pat in lk.get("owns", [])):
                errs.append(f"lock violation: '{norm}' is owned by lane '{lk_lane}' ({lk.get('_file')})")

    return errs


def get_git_diff_files(root: Path = ROOT) -> list[str]:
    files: set[str] = set()
    for cmd in (
        ["git", "diff", "--name-only"],
        ["git", "diff", "--cached", "--name-only"],
    ):
        proc = subprocess.run(cmd, cwd=str(root), capture_output=True, text=True, check=False)
        if proc.returncode == 0:
            for line in proc.stdout.splitlines():
                if line.strip():
                    files.add(_normalize_path(line))
    return sorted(files)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate modified paths against role allow-list and lane locks")
    parser.add_argument("--role", required=True, help="Role name (matches harness/roles/<role>.md)")
    parser.add_argument("--files", nargs="*", default=None, help="Explicit list of modified files")
    parser.add_argument("--lane", default=None, help="Optional parallel lane lock name")
    parser.add_argument("--root", type=Path, default=None, help="Override repo root")
    args = parser.parse_args(argv)

    root = args.root.resolve() if args.root else ROOT
    files = list(args.files) if args.files is not None else get_git_diff_files(root=root)

    errs = check_paths(role=args.role, files=files, root=root, lane=args.lane)
    if errs:
        for e in errs:
            print(f"GUARD FAIL  {e}")
        return 1
    print(f"GUARD OK ({args.role}) — {len(files)} file(s) checked")
    return 0


if __name__ == "__main__":
    sys.exit(main())
