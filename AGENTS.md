# AGENTS.md — Romi

> Map, not manual. Deep detail lives in [docs/harness.md](docs/harness.md), [PRODUCT.md](PRODUCT.md), and [DESIGN.md](DESIGN.md).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## What this is
**Romi** is a mobile-first Pune urban mobility, transit-hub discovery, and personal safety PWA backed by **Saathi** (Gemini 2.5 Flash + Live WS primary, Sarvam AI secondary). See [docs/harness.md](docs/harness.md) and [docs/raw.md](docs/raw.md).

## Start here (every session)
1. Read `AGENTS.md` -> 2. [harness/state/state.json](harness/state/state.json) -> 3. [docs/prompt.md](docs/prompt.md) §1 Boot Sequence -> 4. Run G0.

## Commands (canonical — [docs/harness.md](docs/harness.md) §8)
| Purpose | Command |
|---|---|
| Install | `bun install --frozen-lockfile` |
| Dev | `bun run dev` |
| Lint | `bun run lint` |
| Format | `bunx prettier --check "src/**/*.{ts,tsx,css}"` |
| Typecheck | `bunx tsc --noEmit` |
| Unit tests | `bunx vitest run` |
| Integration tests | `bunx vitest run src/tests/integration` |
| E2E mobile tests | `bunx playwright test` |
| Build | `bun run build` |
| Fetch OSM data | `bun run fetch:osm` |
| Harness G0 | `python scripts/check_harness.py && pytest tests/harness` |

## Layout
- `src/proxy.ts` — Next.js 16 request proxy (`proxy()`), security headers, optimistic `__session` check.
- `src/app/` — App Router (`(onboarding)/start`, `(tabs)/{home,explore,saathi,trips,safety}`, `live/[token]`, `api/*`).
- `src/components/` — Liquid Glass UI (`glass/`, `nav/`, `onboarding/`, `map/`, `saathi/`, `trips/`, `safety/`).
- `src/lib/` — Domain & integrations (`firebase/{client,admin,session}.ts`, `ai/`, `routing/`, `repositories/`, `validators/`, `crypto.ts`, `errors.ts`, `env.ts`, `crowd.ts`, `safetyScore.ts`).
- `src/tests/` — Product tests (`unit/`, `integration/`, `e2e/`).
- `public/` — Static Pune OSM GeoJSON (`public/data/*.geojson`), `metro.json`, `sw.js`, `worklets/`, `icons/`.
- `docs/`, `harness/`, `scripts/`, `tests/harness/` — Specs, ADRs, harness roles/standards/state, deterministic Python guards.

## Roles (11-agent roster)
| Agent | Role File | Primary Artifact / Output |
|---|---|---|
| `orchestrator` | [harness/roles/orchestrator.md](harness/roles/orchestrator.md) | `harness/state/state.json`, `harness/logs/*` |
| `po-spec` | [harness/roles/po-spec.md](harness/roles/po-spec.md) | `harness/artifacts/<T>/01-spec.md` |
| `designer` | [harness/roles/designer.md](harness/roles/designer.md) | `harness/artifacts/<T>/02-design.md`, `docs/adr/*` |
| `tech-lead` | [harness/roles/tech-lead.md](harness/roles/tech-lead.md) | `harness/artifacts/<T>/03-plan.md`, `harness/state/locks/*` |
| `test-author` | [harness/roles/test-author.md](harness/roles/test-author.md) | `src/tests/**`, `tests/**`, `04-tests.md` |
| `builder` | [harness/roles/builder.md](harness/roles/builder.md) | Lane-owned `src/**`, `05-build-<lane>.md` |
| `reviewer` | [harness/roles/reviewer.md](harness/roles/reviewer.md) | `harness/artifacts/<T>/06-review.md` |
| `security` | [harness/roles/security.md](harness/roles/security.md) | `harness/artifacts/<T>/06b-security.md` |
| `qa` | [harness/roles/qa.md](harness/roles/qa.md) | `harness/artifacts/<T>/07-qa.md` |
| `scribe` | [harness/roles/scribe.md](harness/roles/scribe.md) | `docs/**`, `README.md`, `08-docs.md` |
| `librarian` | [harness/roles/librarian.md](harness/roles/librarian.md) | `docs/memory/lessons.md`, `AGENTS.md` |

## Rules (top 10)
1. **Zero dummy data / silent mock fallbacks:** Real Overpass GeoJSON, ORS, Open-Meteo/OpenAQ, and Firestore `asia-southeast1` only; fail loud via `logError()` (`console.error`) + visible Retry UI ([coding.md](harness/standards/coding.md)).
2. **Real AI failover & SOS bypass:** Gemini primary -> Sarvam secondary on genuine failure (`429`/`5xx`/WS drop) -> `503` if both fail; emergency keywords bypass LLMs ([coding.md](harness/standards/coding.md)).
3. **Singular Google Font & Liquid Glass:** Only `Plus Jakarta Sans` (`--font-jakarta`); obey [DESIGN.md](DESIGN.md) and [design-contract](.claude/skills/design-contract/SKILL.md).
4. **Next.js 16.4.6 compliance:** Read `node_modules/next/dist/docs/` before editing routing/config; use `src/proxy.ts`, `<Suspense>`, `await connection()`, and `<Activity>` cleanup ([coding.md](harness/standards/coding.md)).
5. **DPDP privacy & crypto:** Age `>= 13`; PAN encrypted server-side (`AES-256-GCM`) into `users/{uid}/private/kyc`; never log or prompt PII ([backend-conventions](.claude/skills/backend-conventions/SKILL.md)).
6. **Tests-first (red -> green):** `Test Author` captures red run in `04-tests.md` before `Builder` edits code; >=80% changed-line coverage ([testing.md](harness/standards/testing.md)).
7. **Stay in lane:** Edit only role-allowed & lock-owned paths verified by `python scripts/guard_paths.py` ([parallel-lanes.md](harness/workflows/parallel-lanes.md)).
8. **Valid atomic commits & PR cadence:** 200 commits across 55 PRs (`feat/*` -> `preview` -> `master`) ([git.md](harness/standards/git.md)).
9. **Structured handoffs:** Every stage emits its artifact + validated `handoff-<from>-to-<to>.json` ([handoff-contract.md](harness/standards/handoff-contract.md)).
10. **Strict Definition of Done:** G0–G4 green, zero BLOCKER/MAJOR or High/Critical security findings, zero skipped tests ([definition-of-done.md](harness/standards/definition-of-done.md)).

## Gates & breakers
- Gates `G0`–`G5` and 8 circuit breakers are defined in [docs/prompt.md](docs/prompt.md) §9 and enforced via [harness/state/budgets.json](harness/state/budgets.json).

## Memory map
- **ADRs:** [ADR-0001](docs/adr/ADR-0001-firebase-asia-southeast1.md), [ADR-0002](docs/adr/ADR-0002-userid-onboarding-edge-flow.md), [ADR-0003](docs/adr/ADR-0003-hybrid-gemini-live-sarvam-voice.md), [ADR-0004](docs/adr/ADR-0004-liquid-glass-plus-jakarta-sans.md), [ADR-0005](docs/adr/ADR-0005-google-cloud-run-deployment.md).
- **Memory:** [interview.md](docs/memory/interview.md), [assumptions.md](docs/memory/assumptions.md), [lessons.md](docs/memory/lessons.md), [glossary.md](docs/memory/glossary.md).
- **Backlog & Logs:** [harness/backlog.md](harness/backlog.md), [harness/logs/decisions.log.md](harness/logs/decisions.log.md), [harness/logs/session.log.md](harness/logs/session.log.md).

## Do-not list
- Do NOT invent dummy Pune stations/places/routes or silent mock AI/DB fallbacks.
- Do NOT load any webfont other than `Plus Jakarta Sans`, or leave `<!-- BEGIN:nextjs-agent-rules -->` modified/removed.
- Do NOT commit `.env`, paste literal API keys (`AQ.*`, `sk_*`, `ghp_*`), or bypass [harness/tools/sandbox.md](harness/tools/sandbox.md).
- Do NOT add `test.skip`, `eslint-disable`, `# noqa`, or empty `catch {}` blocks to make gates pass.

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
