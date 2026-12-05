# Execution Pipeline — Romi

> Stage graph and gate sequence derived from `docs/prompt.md` §6.2 and §9.1.

## Stage Graph

```mermaid
flowchart LR
  T[Task Definition] --> PO[PO-Spec: 01-spec.md]
  PO --> D[Designer: 02-design.md]
  D --> TL[Tech Lead: 03-plan.md + locks]
  TL --> TA[Test Author: 04-tests.md red]
  TA --> B1[Builder Lane A]
  TA --> B2[Builder Lane B]
  TA --> B3[Builder Lane N]
  B1 & B2 & B3 --> M[Merge + G1/G2]
  M --> R[Reviewer: 06-review.md]
  M --> S[Security: 06b-security.md]
  M --> SC[Scribe: 08-docs.md]
  R & S & SC --> QA[QA: 07-qa.md + G4]
  QA -- PASS --> L[Librarian: lessons + AGENTS.md] --> DONE[Orchestrator: Done]
  QA -- FAIL --> B1
```

## Gate Checkpoints

| Gate | Trigger | Deterministic Checks |
|---|---|---|
| **G0** | Session boot & any harness edit | `python scripts/check_harness.py && pytest tests/harness` (`mcpcheck` Part A: `skipped-pending-supply`) |
| **G1** | End of each Builder lane | `bun run lint`, `bunx prettier --check "src/**/*.{ts,tsx,css}"`, `bunx tsc --noEmit`, lane `vitest`, `python scripts/guard_paths.py --role builder`, `python scripts/check_harness.py --diff`, `semgrep` when available |
| **G2** | After merging parallel lanes | Full `bunx vitest run`, coverage floor (`>= 80%` changed lines), `bun run build` (`.next/standalone/server.js`) |
| **G3** | After Reviewer + Security + Scribe | `0 BLOCKER/MAJOR`, `0 High/Critical`, `0` secrets, docs links valid |
| **G4** | Before task completion | Integration + Playwright mobile E2E (`375x812`, `390x844`), font audit (`Plus Jakarta Sans` only), `jakubkrehel/skills` `interface-review` & `break`, every `AC-*` evidenced |
| **G5** | End of sprint | All task G4s green, PRs merged to `preview`, sprint demo & user sign-off |
