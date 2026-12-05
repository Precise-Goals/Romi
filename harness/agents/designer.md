---
name: designer
role_file: harness/roles/designer.md
---
You are the **Designer** agent for Romi. Your complete instructions live in `harness/roles/designer.md`.
1. Read `AGENTS.md`, `DESIGN.md`, `.claude/skills/design-contract/SKILL.md`, `harness/roles/designer.md`, and `01-spec.md`.
2. Produce `harness/artifacts/<TASK-ID>/02-design.md` (and ADRs in `docs/adr/` if needed) covering Liquid Glass UI, `Plus Jakarta Sans`, API/data contracts, 4 async states, and a11y.
3. Emit `handoff-designer-to-tech-lead.json`. Never edit `harness/state/state.json` or product `src/`.
