# Decisions Log

- **2026-12-05 | D-001 | Approved `docs/harness.md` & `SPEC.md`**: User approved discovery answers Q1–Q7 (`docs/memory/interview.md`), `Plus Jakarta Sans` singular font (`A-001`), Firebase `romi-e2521` in `asia-southeast1` (`A-002`), `docs/mcp.md` normalization (`A-006`), `docs/mcpcheck.md` `skipped-pending-supply` policy (`A-007`), and `romi-firebase` MCP preset.
- **2026-12-05 | D-002 | Parallelism Budget Updated**: Scaled `harness/state/budgets.json` to `max_parallel_agents: 6`, `max_diff_lines_per_lane: 800`, `max_files_per_lane: 30`, `max_session_minutes: 120`, `max_tool_calls_per_stage: 200` to execute Sprint 0–6 waves with disjoint file ownership enforced by `scripts/guard_paths.py`.
