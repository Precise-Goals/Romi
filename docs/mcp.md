# MCP Configuration Reference (v3)

> Machine-consumed by the harness: the **reconcile** step in `docs/prompt.md` §1A reads this file to generate `.mcp.json`
> and `harness/tools/registry.yaml`. Architecture, policy and rationale live in `docs/mcpguide.md`.
> Verify after every edit with `docs/mcpcheck.md` Part A (checks C-01…C-21; no scripts — uses `rg` + `jq`). `ci`/`release` modes require exact version pins (C-05).

> **v3 changes:** added `supabase-readonly`, `supabase`, `vercel`, `figma` servers; added `romi` presets; added **§7 Skills catalog**, **§8 project-local skills** (design contract + backend conventions) and **§9 skills install / verify / policy**. Everything from v2 is unchanged unless marked **(v3)**.
> **Not yet updated (needs your harness docs, which I have not seen):** `docs/mcpcheck.md` checks and `harness/tools/registry.yaml` entries for the new server names and for the skills lock in §7.

## 1. Server catalog (names are canonical — registry keys must match)

| Name | Tier | What it is for | Transport | Needs |
|---|---|---|---|---|
| `context7` | **core** | Current, version-specific library docs (Next.js, FalkorDB client, Sarvam, `@google/genai`, MapLibre…) — kills hallucinated APIs | stdio / HTTP | optional `CONTEXT7_API_KEY` |
| `github` | **core** | PRs, issues, CI check status for gates G2–G4 | HTTP | `GITHUB_PAT` (fine-grained, least privilege) |
| `semgrep` | **core (backend verification)** | SAST + secrets + supply-chain scan of agent-written code | stdio | `semgrep` CLI installed + `semgrep login` |
| `playwright` | frontend | Drive the app: E2E, ARIA snapshots, screenshots | stdio | Node 18+ |
| `chrome-devtools` | frontend | *Measure* the app: perf traces (LCP/CLS/INP), network, source-mapped console errors | stdio | Chrome stable |
| `shadcn` | frontend | Component registry (incl. `@react-bits`) | stdio | `components.json` |
| `magicui` | frontend | Motion / glow primitives (use sparingly — see guide §5) | stdio | — |
| `figma` **(v3)** | frontend (**optional**) | Design context from Figma files for design-to-code. Enable only if the design lives in Figma | HTTP (OAuth) | Figma account |
| `next-devtools` | framework | Route/compile/runtime diagnostics for Next.js | stdio | Next.js project |
| `supabase-readonly` **(v3)** | data (read) | Supabase docs, schema, security/performance advisors, logs. **Scoped to one project and forced read-only — default for agents** | HTTP (OAuth) | `SUPABASE_PROJECT_REF` |
| `supabase` **(v3)** | data (write) | Migrations, edge functions, branching. **Local CLI stack only (`supabase start`); never a hosted/production project** | HTTP (no sign-in locally) | Supabase CLI running |
| `falkordb` | data (write) | OpenCypher execution, **dev only** | stdio | FalkorDB reachable |
| `falkordb-readonly` | data (read) | Same server, forced `GRAPH.RO_QUERY` — **default for agents** | stdio | FalkorDB reachable |
| `sengra-mcp` | project | SENGRA's 15 fraud tools (JSON-RPC) | HTTP | dev server running on :3000 |
| `vercel` **(v3)** | ops | Preview deployments, build/runtime logs, Vercel docs search | HTTP (OAuth) | Vercel account |
| `sentry` | ops | Production errors, traces, release health | HTTP (OAuth) | Sentry org access |
| `linear` | ops | Incident / compliance ticketing | HTTP (OAuth) | Linear workspace |
| `firecrawl` | intel (**untrusted input**) | OSINT scrape/search | HTTP (OAuth) | Firecrawl account |
| `mem0` | memory (**cloud, optional**) | Cross-session dev memory — never case data | HTTP | `MEM0_API_KEY` |
| `sequential-thinking` | reasoning (**optional**) | Explicit stepwise reasoning scratchpad | stdio | — |

### Presets (reconcile picks one from `harness/profile.yaml`, then adds/removes by signal)

| Preset | Servers |
|---|---|
| `minimal` | context7, github, semgrep |
| `fullstack-web` | minimal + playwright, chrome-devtools, shadcn, magicui, next-devtools |
| `graph-backend` | minimal + falkordb-readonly (+ falkordb on the Builder lane only), next-devtools |
| `sengra` (SENGRA project) | fullstack-web + graph-backend + sengra-mcp, sentry, linear |
| `sengra+intel` | sengra + firecrawl (quarantined, see guide §8) |
| `romi` **(v3)** (Romi: Next.js + Supabase PWA) | minimal + playwright, chrome-devtools, shadcn, next-devtools, supabase-readonly, vercel (+ `supabase` write on the Builder lane only) |
| `romi+design` **(v3)** | romi + figma, magicui |

Do **not** enable everything by default: each server adds tool definitions to the context window of every agent that loads it.

---

## 2. `.mcp.json` (full catalog — reconcile copies the subset for the active preset)

```json
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@latest"],
      "env": { "CONTEXT7_API_KEY": "${CONTEXT7_API_KEY}" }
    },
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${GITHUB_PAT}" }
    },
    "semgrep": {
      "command": "semgrep",
      "args": ["mcp"]
    },
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest", "--headless"]
    },
    "chrome-devtools": {
      "command": "npx",
      "args": ["-y", "chrome-devtools-mcp@latest", "--slim", "--headless", "--no-usage-statistics"]
    },
    "shadcn": {
      "command": "npx",
      "args": ["shadcn@latest", "mcp"]
    },
    "magicui": {
      "command": "npx",
      "args": ["-y", "@magicuidesign/mcp@latest"]
    },
    "figma": {
      "url": "https://mcp.figma.com/mcp"
    },
    "next-devtools": {
      "command": "npx",
      "args": ["-y", "next-devtools-mcp@latest"]
    },
    "supabase-readonly": {
      "type": "http",
      "url": "https://mcp.supabase.com/mcp?project_ref=${SUPABASE_PROJECT_REF}&read_only=true&features=docs,database,debugging,development"
    },
    "supabase": {
      "type": "http",
      "url": "http://localhost:54321/mcp"
    },
    "falkordb": {
      "command": "npx",
      "args": ["-y", "@falkordb/mcpserver@latest"],
      "env": {
        "FALKORDB_HOST": "localhost",
        "FALKORDB_PORT": "6379",
        "FALKORDB_PASSWORD": "${FALKORDB_PASSWORD}",
        "FALKORDB_DEFAULT_READONLY": "false"
      }
    },
    "falkordb-readonly": {
      "command": "npx",
      "args": ["-y", "@falkordb/mcpserver@latest"],
      "env": {
        "FALKORDB_HOST": "localhost",
        "FALKORDB_PORT": "6379",
        "FALKORDB_PASSWORD": "${FALKORDB_PASSWORD}",
        "FALKORDB_DEFAULT_READONLY": "true"
      }
    },
    "sengra-mcp": {
      "url": "http://localhost:3000/api/mcp"
    },
    "vercel": {
      "url": "https://mcp.vercel.com"
    },
    "sentry": {
      "url": "https://mcp.sentry.dev/mcp"
    },
    "linear": {
      "url": "https://mcp.linear.app/mcp"
    },
    "firecrawl": {
      "url": "https://mcp.firecrawl.dev/v2/mcp-oauth"
    },
    "mem0": {
      "url": "https://mcp.mem0.ai/mcp",
      "headers": { "Authorization": "Bearer ${MEM0_API_KEY}" }
    },
    "sequential-thinking": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-sequential-thinking"]
    }
  }
}
```

**Notes on this file**
- `@latest` is for first install and local dev only. Before CI/release run the pin procedure (§5); mcpcheck C-05 enforces it (FAIL in `ci`/`release`).
- `${VAR}` expansion works in Claude Code. If your client doesn't expand it, `export` the variable in the shell that launches the client (stdio servers inherit it) and delete the `env` entry; for HTTP servers use the client's secret/header UI. **Never paste real keys into this file.**
- **Windows:** if a stdio server fails to spawn `npx`, wrap it: `"command": "cmd", "args": ["/c", "npx", "-y", "<package>"]`. (Your v1 file hard-coded this for `sequential-thinking` only, which breaks macOS/Linux and CI.)
- `linear` uses direct remote HTTP. Only fall back to `"command": "npx", "args": ["-y", "mcp-remote", "https://mcp.linear.app/mcp"]` for clients that support stdio only.
- `sengra-mcp` is reachable only while the Next.js dev server runs; agents must treat "connection refused" as "start dev server", not as a failure of the harness.
- VS Code uses the key `"servers"` (not `"mcpServers"`) in `.vscode/mcp.json`; every mcpcheck command accepts both.
- **(v3) Supabase.** `supabase-readonly` is scoped to one project with `project_ref` (this also removes account-level tools) and runs every query as a read-only Postgres user. Supabase documents the hosted MCP server as a development/testing tool: do not point it at production data. If you ever must inspect real data, keep it scoped, read-only and with the narrowest `features` list. The write-capable `supabase` entry targets the **local** CLI stack (`supabase start`); it exposes fewer tools than the hosted server and needs no sign-in. Keep it out of the committed project scope (Builder lane only, like `falkordb`). Do not add `skip_elicitations`: it removes a confirmation prompt.
- **(v3) Remote OAuth servers** (`supabase-readonly`, `vercel`, `figma`, `sentry`, `linear`, `firecrawl`) cannot be version-pinned by you. Treat them as trusted vendors, grant the minimum scope in each dashboard, and review the permission screen at first login.
- **(v3) `figma` is optional.** Leave it out of the committed scope unless the team actually designs in Figma; otherwise it only costs context.

---

## 3. Client setup

### Claude Code (recommended — project-scoped, committed `.mcp.json`)
```bash
# local stdio servers
claude mcp add --scope project context7 -- npx -y @upstash/context7-mcp@latest
claude mcp add --scope project semgrep -- semgrep mcp
claude mcp add --scope project playwright -- npx -y @playwright/mcp@latest --headless
claude mcp add --scope project chrome-devtools -- npx -y chrome-devtools-mcp@latest --slim --headless --no-usage-statistics
claude mcp add --scope project shadcn -- npx shadcn@latest mcp
claude mcp add --scope project magicui -- npx -y @magicuidesign/mcp@latest
claude mcp add --scope project next-devtools -- npx -y next-devtools-mcp@latest
claude mcp add --scope project falkordb-readonly -e FALKORDB_HOST=localhost -e FALKORDB_PORT=6379 -e FALKORDB_DEFAULT_READONLY=true -- npx -y @falkordb/mcpserver@latest
# remote HTTP servers (OAuth in-client where supported)
claude mcp add --scope project --transport http sentry https://mcp.sentry.dev/mcp
claude mcp add --scope project --transport http linear https://mcp.linear.app/mcp
claude mcp add --scope project --transport http github https://api.githubcopilot.com/mcp/ --header "Authorization: Bearer $GITHUB_PAT"
claude mcp add --scope project --transport http sengra-mcp http://localhost:3000/api/mcp
# (v3) Romi: backend + deploy
claude mcp add --scope project --transport http supabase-readonly "https://mcp.supabase.com/mcp?project_ref=$SUPABASE_PROJECT_REF&read_only=true&features=docs,database,debugging,development"
claude mcp add --scope project --transport http vercel https://mcp.vercel.com
# optional / quarantined
claude mcp add --scope user --transport http firecrawl https://mcp.firecrawl.dev/v2/mcp-oauth
claude mcp add --scope user --transport http mem0 https://mcp.mem0.ai/mcp --header "Authorization: Bearer $MEM0_API_KEY"
claude mcp add --scope user --transport http figma https://mcp.figma.com/mcp
# (v3) write-capable Supabase: Builder lane, local stack only (run `supabase start` first)
claude mcp add --scope user --transport http supabase http://localhost:54321/mcp
```
Use `--scope user` for anything that must **not** be committed. Write-capable `falkordb` and `supabase` are deliberately absent from the project scope — add them per-lane (guide §6).

After adding an OAuth server, authenticate from a regular terminal: run `claude /mcp`, select the server, choose **Authenticate**.

### Cursor — Settings → MCP → paste the matching entries from §2 (same names).
### VS Code / Copilot — `.vscode/mcp.json` with the §2 entries under `"servers"`.
### Codex — `~/.codex/config.toml`
```toml
[mcp_servers.context7]
command = "npx"
args = ["-y", "@upstash/context7-mcp@latest"]

[mcp_servers.semgrep]
command = "semgrep"
args = ["mcp"]

[mcp_servers.playwright]
command = "npx"
args = ["-y", "@playwright/mcp@latest", "--headless"]

[mcp_servers.falkordb-readonly]
command = "npx"
args = ["-y", "@falkordb/mcpserver@latest"]
[mcp_servers.falkordb-readonly.env]
FALKORDB_HOST = "localhost"
FALKORDB_PORT = "6379"
FALKORDB_DEFAULT_READONLY = "true"

[mcp_servers.mem0]
url = "https://mcp.mem0.ai/mcp"
bearer_token_env_var = "MEM0_API_KEY"

[mcp_servers.linear]
url = "https://mcp.linear.app/mcp"

[mcp_servers.sentry]
url = "https://mcp.sentry.dev/mcp"

[mcp_servers.vercel]
url = "https://mcp.vercel.com"
```
(v3) For the Supabase read-only URL in Codex, use the same query-string URL as §2 under `[mcp_servers.supabase-readonly]`. Alternatively `npx add-mcp https://mcp.vercel.com` registers Vercel across all detected agents.

### Windsurf / Cline / Antigravity — use the §2 JSON. Config file locations (`.windsurf/mcp.json`, `.agents/mcp_config.json`, `~/.gemini/config/mcp_config.json`) are carried over from your v1 and were not re-verified; confirm in each client's docs.

---

## 4. Environment variables (`.env.mcp.example` — commit this; never commit `.env.mcp`)

| Variable | Used by | Notes |
|---|---|---|
| `CONTEXT7_API_KEY` | context7 | optional; raises rate limits |
| `GITHUB_PAT` | github | fine-grained token: contents/PRs/checks **read**, issues write only if needed |
| `FALKORDB_HOST` / `FALKORDB_PORT` | falkordb* | default `localhost` / `6379` |
| `FALKORDB_USERNAME` / `FALKORDB_PASSWORD` | falkordb* | optional |
| `FALKORDB_DEFAULT_READONLY` | falkordb* | `true` for the readonly server; the server also accepts a per-query `readOnly` flag |
| `SUPABASE_PROJECT_REF` **(v3)** | supabase-readonly | the project ID from Supabase project settings; use a **dev** project |
| `SUPABASE_ACCESS_TOKEN` **(v3)** | supabase-readonly (CI / headless only) | personal access token, sent as `Authorization: Bearer`; interactive use authenticates via OAuth instead, so leave this unset locally |
| `MEM0_API_KEY` | mem0 | starts with `m0-` |
| `SENTRY_*`, `LINEAR_*`, `VERCEL_*`, `FIGMA_*` | — | not needed; all use OAuth in the client |
| `SARVAM_API_KEY` | app runtime (**not an MCP var**) | keep in the app's own `.env`, not here |
| `SARVAM_BASE_URL` | app runtime | `https://api.sarvam.ai` |
| `SARVAM_MODEL` | app runtime | `sarvam-105b-conversations` |

> ⚠️ **Your v1 `mcp.md` contained what looks like a real `SARVAM_API_KEY` prefix (`sk_mhp6zj2k…`) as a "default".** Treat it as exposed: rotate it in the Sarvam dashboard, and never put key material (even partial) in docs.

---

## 5. Pin procedure (supply-chain control; required before CI/release)

```bash
for p in @upstash/context7-mcp @playwright/mcp chrome-devtools-mcp @magicuidesign/mcp next-devtools-mcp @falkordb/mcpserver @modelcontextprotocol/server-sequential-thinking; do
  echo "$p"; npm view "$p" time --json | tail -n 6   # pick a version published ≥ 14 days ago
done
# then replace @latest with @x.y.z in .mcp.json and run:
# then run mcpcheck C-05 in ci mode (docs/mcpcheck.md) — it must print nothing
```
`shadcn@latest` is pinned the same way (`shadcn@x.y.z`). Record chosen versions and dates in `docs/memory/assumptions.md`.

**(v3)** Remote HTTP servers have no version to pin. **Skills** are pinned differently — see §9 (record repo + commit SHA, review before install).

## 6. Smoke test (per server)
```bash
npx -y @modelcontextprotocol/inspector npx -y @upstash/context7-mcp@latest   # swap in any stdio server
```
Then run `/mcp` (Claude Code) or your client's equivalent and confirm each expected server is **connected** and lists tools. A server that is configured but not connected counts as a G0 failure for roles that depend on it.

**(v3) Supabase quick check:** with `supabase-readonly` connected, ask the agent to run the Supabase security advisors and list tables. Then ask it to create a table: it **must refuse or the call must fail** (read-only). If a write succeeds, the URL is missing `read_only=true`: fix before continuing.

---

## 7. Skills catalog (v3)

Skills are folders of instructions (`SKILL.md` + optional scripts/references) that an agent loads on demand. They are **not MCP servers**: they cost almost no context until triggered, but they are still instructions that steer the agent, so they carry supply-chain risk (§9).

Installer: the open `skills` CLI (`npx skills add <owner/repo> --skill <name> -a claude-code -y`). Skills install at project scope by default, so teammates and cloud agents share them; add `-g` for global.

### 7.1 Frontend / UI-UX (anti-"AI slop")

| Skill | Source | Role | Tier |
|---|---|---|---|
| `frontend-design` | `anthropics/skills` | **Creative direction.** Pushes bold, intentional, non-generic interfaces (typography, colour, motion, layout) | **core** |
| `web-design-guidelines` | `vercel-labs/agent-skills` | **Quality gate.** Audits existing UI code against Vercel's Web Interface Guidelines (accessibility, focus states, forms, `prefers-reduced-motion`, typography details, dark mode, touch) and reports `file:line` findings. Run it before every PR that touches UI | **core** |
| `vercel-react-best-practices` | `vercel-labs/agent-skills` | React / Next.js performance rules applied while generating or refactoring code | **core** (Next.js projects) |
| `vercel-composition-patterns` | `vercel-labs/agent-skills` | Component composition patterns that scale (avoids boolean-prop sprawl) | recommended |
| `design-md` | `google-labs-code/stitch-skills` | Analyses the project and writes a `DESIGN.md` design spec, which becomes the single source of truth for tokens | optional |

How they divide the work: `frontend-design` for taste, `web-design-guidelines` as the pre-ship check, and a project `DESIGN.md` (§8.1) to keep decisions consistent across sessions.

### 7.2 Backend / data

| Skill | Source | Role | Tier |
|---|---|---|---|
| `supabase` | `supabase/agent-skills` | Any Supabase task: Auth + `@supabase/ssr` in Next.js, RLS, migrations, Edge Functions, Realtime, Storage, CLI/MCP use, debugging, logs | **core** (Supabase projects) |
| `supabase-postgres-best-practices` | `supabase/agent-skills` | Postgres rules (query performance, connection management, schema design, locking, RLS, data access patterns, monitoring). Load **before** writing or changing schema, migrations, RLS or SQL | **core** (any Postgres) |
| `mcp-builder` | `anthropics/skills` | Guidance for building MCP servers (e.g. extending `sengra-mcp`) | optional |

> **Gap, stated honestly:** I did not find a widely adopted, publisher-maintained skill for *general* backend organisation (service/repository layering, error envelopes, validation, idempotency, logging) for Next.js route handlers. Rather than install an unvetted community skill, §8.2 gives you a project-local `backend-conventions` skill to write once and own.

### 7.3 Process / implementation discipline

| Skill set | Source | Role | Tier |
|---|---|---|---|
| `superpowers` (brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, requesting-code-review, verification-before-completion, subagent-driven-development, using-git-worktrees, finishing-a-development-branch) | `obra/superpowers` | Design-before-code, written plans, TDD (red-green-refactor), root-cause debugging, evidence before "done", two-stage review | recommended |
| `skill-creator` | `anthropics/skills` | Create and test your own skills (use it to write §8) | optional |

> **Overlap warning:** your harness (`docs/prompt.md`) already defines gates G0–G4. `superpowers` brings its own mandatory workflow (including strict TDD that discards code written before tests). Pick **one** source of process truth: either enable `superpowers` as the process layer and map its steps onto G0–G4, or install only `systematic-debugging`, `verification-before-completion` and `requesting-code-review` and leave the rest. For a time-boxed hackathon, the strict TDD flow is usually too heavy.

### 7.4 Not recommended by default

| Skill | Why |
|---|---|
| `find-skills` (`vercel-labs/skills`) | Lets the agent discover and install new skills on its own. That bypasses the review and pinning policy in §9. Use it manually, never as an always-on skill |
| `webapp-testing` (`anthropics/skills`), `agent-browser` (`vercel-labs/agent-browser`) | Overlap with the `playwright` MCP. Use one browser-driving path per project |
| Large "all-in-one" community bundles | Hard to review; load many skills you will never trigger |

### 7.5 Skills lock (machine-readable; reconcile reads this)

```yaml
# harness/skills.lock.yaml (generated from this block)
skills:
  - name: frontend-design
    source: anthropics/skills
    tier: core
    presets: [romi, romi+design, fullstack-web, sengra]
  - name: web-design-guidelines
    source: vercel-labs/agent-skills
    tier: core
    presets: [romi, romi+design, fullstack-web, sengra]
  - name: vercel-react-best-practices
    source: vercel-labs/agent-skills
    tier: core
    presets: [romi, romi+design, fullstack-web, sengra]
  - name: vercel-composition-patterns
    source: vercel-labs/agent-skills
    tier: recommended
    presets: [romi, romi+design, fullstack-web]
  - name: design-md
    source: google-labs-code/stitch-skills
    tier: optional
    presets: [romi+design]
  - name: supabase
    source: supabase/agent-skills
    tier: core
    presets: [romi, romi+design]
  - name: supabase-postgres-best-practices
    source: supabase/agent-skills
    tier: core
    presets: [romi, romi+design, graph-backend]
  - name: superpowers
    source: obra/superpowers
    tier: recommended
    install: plugin   # /plugin install superpowers@claude-plugins-official
    presets: [romi, romi+design]
  - name: mcp-builder
    source: anthropics/skills
    tier: optional
    presets: [sengra]
  - name: skill-creator
    source: anthropics/skills
    tier: optional
    presets: []
# Pin: after install, record commit SHA + date for each source in docs/memory/assumptions.md
```

---

## 8. Project-local skills (v3): write these once, they are yours

Place them in `.claude/skills/<name>/SKILL.md` and commit. Use `skill-creator` to refine them. They exist because generic skills cannot know your brand, your fonts, or your backend layering.

### 8.1 `design-contract` (keeps UI consistent and non-generic)

```markdown
---
name: design-contract
description: Use whenever building or changing any UI, component, page, style or animation in this project. Enforces the project's design tokens, typography and motion rules from DESIGN.md before generating code.
---

# Design contract

1. Read `DESIGN.md` first. It is the source of truth for tokens, type, spacing, radii, motion.
2. **Fonts:** only the fonts listed in `DESIGN.md`. Romi: **Poppins only** (weights 300 to 800, latin + devanagari), including mono/numeric text. If another skill (for example `frontend-design`) suggests a different typeface, this contract wins.
3. No generic defaults: no unstyled shadcn look, no purple-on-white gradients, no emoji as icons, no lorem ipsum. Use lucide icons with text labels.
4. Every screen needs: loading (skeleton), empty, error, and offline states.
5. Motion: purposeful (entrance, state change). Respect `prefers-reduced-motion`.
6. Accessibility: AA contrast, 44px touch targets, visible focus, labelled icon buttons.
7. Before finishing: run `web-design-guidelines` on changed files and fix findings; then verify in a browser with `playwright` and measure with `chrome-devtools` (LCP/CLS/INP).
```

### 8.2 `backend-conventions` (proper backend organisation)

```markdown
---
name: backend-conventions
description: Use whenever adding or changing API routes, server actions, services, database schema, migrations, auth or background jobs in this project.
---

# Backend conventions

## Layering (Next.js route handlers)
route handler (HTTP only: parse, authz, respond)  →  service (business rules, no HTTP types)  →  repository (the only code that touches the database)
- Handlers stay thin: validate with zod, call one service function, map the result.
- No database calls in components or handlers. No business logic in repositories.

## Contracts
- Validate every input and output at the boundary with zod; share the schema with the client.
- One error envelope: `{ error: { code, message, details? } }` with correct HTTP status; never leak stack traces or SQL.
- Mutations accept an idempotency key where retries are possible (payments, SOS, trip start/end).

## Database (Supabase / Postgres)
- Schema changes only through migration files, never ad-hoc in the dashboard. Load `supabase-postgres-best-practices` first.
- RLS on every user table (`user_id = auth.uid()`); public data through views that expose only coarse, non-identifying columns.
- Index foreign keys and every column used in RLS or frequent filters.
- Secrets and sensitive identifiers (for example government IDs) are encrypted server-side, masked for display, never logged, never sent to an LLM.

## Operations
- Structured logs with a request id; no PII in logs.
- Rate-limit public and AI endpoints; cap tool-call loops and set timeouts.
- External API keys only on the server; check the client bundle for leaks.
- Every endpoint has at least one happy-path and one failure-path test; run `semgrep` before opening a PR.
```

---

## 9. Skills: install, verify, policy (v3)

### Install (core set for `romi`)
```bash
# UI
npx skills add anthropics/skills --skill frontend-design -a claude-code -y
npx skills add vercel-labs/agent-skills --skill web-design-guidelines --skill vercel-react-best-practices --skill vercel-composition-patterns -a claude-code -y
# Backend
npx skills add supabase/agent-skills --skill supabase --skill supabase-postgres-best-practices -a claude-code -y
# Process (optional; see overlap warning in §7.3)
# inside Claude Code:
#   /plugin install superpowers@claude-plugins-official
# optional design spec generator
npx skills add google-labs-code/stitch-skills --skill design-md -a claude-code -y
```
Preview what a repo offers before installing: `npx skills add <owner/repo> --list`.

### Verify and maintain
```bash
npx skills ls -a claude-code           # list installed skills for Claude Code
npx skills update                      # update all installed skills (review the diff first)
npx skills remove <name>               # uninstall
```
Then confirm each skill appears in the client's skill list and triggers on a matching prompt (for example, ask for "a new settings screen" and check that `design-contract` / `frontend-design` load).

### Policy
1. **Prefer publisher-maintained sources:** `anthropics`, `vercel-labs`, `supabase`, `google-labs-code`. Third-party sources (including `obra/superpowers`, which is very widely used) are fine but must be reviewed.
2. **Read `SKILL.md` and any bundled scripts before install.** A skill is executable guidance and may run shell commands.
3. **Pin:** after install, record the source repo, commit SHA and date in `docs/memory/assumptions.md`; update deliberately with `npx skills update`, never automatically in CI.
4. **No self-installing skills** (`find-skills` stays manual).
5. **Keep the set small.** More skills means more competing instructions. If two skills disagree, the project-local skills in §8 win.
6. `web-design-guidelines` fetches the latest guideline text when it runs, so it needs network access; in offline or locked-down CI, run it locally instead of as a CI step.
7. **Skills vs the harness:** `reconcile` and `mcpcheck` currently know only about MCP servers. Add a skills check (every entry in §7.5 is installed, a SHA is recorded) when you next edit `docs/mcpcheck.md`.