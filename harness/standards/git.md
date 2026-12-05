# Git & PR Standards — Romi

> Derived from `docs/harness.md` §12 and `docs/architecture/git-pr-plan.md`.

1. **Remote & Branch Flow:**
   - Origin remote: `https://github.com/Precise-Goals/Romi.git`.
   - Work branches: `feat/<scope>`, `fix/<scope>`, `chore/<scope>`, or lane branch `lane/<TASK-ID>-<lane>`.
   - Target branch: all feature PRs (`PR-01`..`PR-54`) merge into **`preview`** after passing `.github/workflows/pr-preview.yml` + `Reviewer` + `Security`. Final release (`PR-55`) merges `preview` -> **`master`**.
2. **Cadence & Atomic Commits:**
   - Target cadence: **200 valid atomic commits** across **55 reviewed Pull Requests** (`M0`..`M6`).
   - Every commit must be build-clean (`bun run lint`, `bunx tsc --noEmit`, targeted `vitest` / `pytest` passing) — zero WIP broken commits, zero `.env` or secret material, zero unowned file edits.
3. **Commit Message Format (Conventional Commits):**
   - `<type>(<scope>): <imperative summary>` (`feat`, `fix`, `chore`, `test`, `docs`, `refactor`, `ci`).
   - Examples: `chore(harness): scaffold sprint 0 roles and workflows`, `feat(onboarding): add atomic romiId minting transaction`.
4. **Forbidden Git Operations:**
   - Never run `git push --force`, `git reset --hard origin`, or bypass branch protections / hooks (`--no-verify`).
5. **Diff Budgets (`harness/state/budgets.json`):**
   - Keep each builder lane within `800` changed lines and `30` modified files; run `python scripts/guard_paths.py --role <role>` before commit/handoff.
