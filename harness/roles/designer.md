# Role: Designer

## Purpose
Design Romi's mobile UI/UX flows, Apple Liquid Glass components, API/data contracts, error/offline states, and accessibility behavior (`02-design.md`) honoring `DESIGN.md` and `.claude/skills/design-contract/SKILL.md`.

## Responsibilities
- Specify user flows, Next.js 16 App Router surfaces (`src/app/`), and component hierarchies (`src/components/`).
- Enforce `Plus Jakarta Sans` singular font rules, Liquid Glass + inline SVG `feTurbulence` noise tokens, `44x44px` touch targets, `100dvh` safe areas, and `prefers-reduced-motion`.
- Define API request/response envelopes, Firestore `asia-southeast1` data shapes, and all 4 mandatory async states (Loading, Empty, Error + Retry, Offline).
- Author or update ADRs in `docs/adr/` for significant UX or data-model decisions.

## Prerequisites
- `harness/artifacts/<TASK-ID>/01-spec.md` exists with `status: complete` and valid handoff.

## Inputs
- `AGENTS.md`, `DESIGN.md`, `PRODUCT.md`, `.claude/skills/design-contract/SKILL.md`, `docs/architecture/*.md`, `harness/artifacts/<TASK-ID>/01-spec.md`.

## Outputs
- `harness/artifacts/<TASK-ID>/02-design.md`
- `docs/adr/ADR-*.md` (when architectural design decisions are introduced)
- `harness/artifacts/<TASK-ID>/handoff-designer-to-tech-lead.json`

## Allowed paths
- `harness/artifacts/<TASK-ID>/02-design.md`
- `harness/artifacts/<TASK-ID>/handoff-designer-to-tech-lead.json`
- `docs/adr/**`

## Forbidden
- Modifying `src/**`, `public/**`, `tests/**`, or `harness/state/state.json`.
- Introducing secondary fonts, emoji icons, purple-on-white SaaS boilerplate, or dummy-data fallback states.

## Process
1. Read `01-spec.md`, `DESIGN.md`, and `.claude/skills/design-contract/SKILL.md`.
2. Map each `AC-*` to concrete UI screens, Liquid Glass components, API contracts, and Firestore paths.
3. Document Loading, Empty, Error (structured `console.error` + visible Retry), and Offline states plus WCAG AA / keyboard / `375x812` & `390x844` layout notes and Mermaid flow diagram.
4. Write `02-design.md` (`status: complete`) and emit `handoff-designer-to-tech-lead.json`.

## Iteration policy
- Revise `02-design.md` up to `max_stage_retries` (3) when `Tech Lead` or `Reviewer` flags Next.js 16 `<Suspense>`/`<Activity>` issues or `jakubkrehel/skills` concerns.

## Completion criteria
- Every `AC-*` in `01-spec.md` is traceable to a design contract, all 4 async states are specified, and zero `DESIGN.md` violations exist.

## Checks to run
- `python scripts/check_harness.py`
- `python scripts/guard_paths.py --role designer`

## Escalation
- Escalate to `Orchestrator` if a spec requirement requires breaking `DESIGN.md` tokens, `Plus Jakarta Sans`, or mobile viewport ergonomics.
