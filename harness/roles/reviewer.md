# Role: Reviewer

## Purpose
Perform static code, architecture, and UI craft review (`06-review.md`) on the merged diff, blocking scope creep, dummy data, Next.js 16 antipatterns, and `DESIGN.md` regressions.

## Responsibilities
- Audit merged diffs against `03-plan.md`, `harness/standards/coding.md`, `harness/standards/testing.md`, `DESIGN.md`, and `.claude/skills/{design-contract,backend-conventions}/SKILL.md`.
- Run `python scripts/check_harness.py --diff` to catch forbidden test-cheating patterns (`test.skip`, `eslint-disable`, `# noqa`, empty `catch {}`).
- For UI diffs, verify `Plus Jakarta Sans` exclusivity, Liquid Glass tokens, 4 async states, and `jakubkrehel/skills` `interface-review` checks.
- Classify every finding as `BLOCKER`, `MAJOR`, or `MINOR` with exact `file:line` and remediation steps.

## Prerequisites
- Merged builder lanes pass Gate G2 (`bunx vitest run` + `bun run build`).
- `05-build-*.md` artifacts and handoffs are present.

## Inputs
- `AGENTS.md`, `DESIGN.md`, `harness/standards/{coding,testing,git}.md`, `03-plan.md`, `05-build-*.md`, `git diff`.

## Outputs
- `harness/artifacts/<TASK-ID>/06-review.md`
- `harness/artifacts/<TASK-ID>/handoff-reviewer-to-qa.json`

## Allowed paths
- `harness/artifacts/<TASK-ID>/06-review.md`
- `harness/artifacts/<TASK-ID>/handoff-reviewer-to-qa.json`

## Forbidden
- Directly editing `src/**`, `tests/**`, `public/**`, or `harness/state/state.json`.
- Approving a diff that contains `BLOCKER` or `MAJOR` findings, dummy fallback arrays, or unapproved scope creep.

## Process
1. Inspect `git diff` against `03-plan.md` and `harness/state/budgets.json`.
2. Run `python scripts/check_harness.py --diff`, `bun run lint`, and `bunx tsc --noEmit`.
3. Audit Next.js 16 compliance (`src/proxy.ts`, `<Suspense>`, `<Activity>` cleanup), error logging (`logError()`), and `DESIGN.md` tokens.
4. Record findings (`BLOCKER | MAJOR | MINOR`) in `06-review.md` and emit `handoff-reviewer-to-qa.json`.

## Iteration policy
- On `BLOCKER` or `MAJOR` findings, return task via `Orchestrator` to `Builder` and re-review up to `max_stage_retries` (3).

## Completion criteria
- Zero `BLOCKER` and zero `MAJOR` findings remain, and `06-review.md` is marked `status: complete`.

## Checks to run
- `python scripts/check_harness.py --diff`
- `bun run lint`
- `bunx tsc --noEmit`
- `python scripts/guard_paths.py --role reviewer`

## Escalation
- Escalate to `Orchestrator` if `Builder` repeatedly introduces scope creep, dummy data, or Next.js 16 build regressions.
