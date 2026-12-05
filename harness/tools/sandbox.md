# Sandbox Rules — Romi

> Enforced for every `bash` tool invocation (`docs/prompt.md` §5.2).

1. **Workspace Containment:** Operate strictly inside `D:\Workspace\Projects\romi` and designated temp directories. Never modify user home (`~`), `/etc`, system registries, or other repositories.
2. **Canonical Commands Only:** Run only commands defined in `docs/harness.md` §8 (`bun install --frozen-lockfile`, `bun run dev|lint|build`, `bunx prettier`, `bunx tsc --noEmit`, `bunx vitest run`, `bunx playwright test`, `bun run fetch:osm`, `python scripts/check_harness.py`, `python scripts/guard_paths.py`, `python scripts/breaker.py`, `pytest tests/harness`), plus read-only inspection (`git status|diff|log`, `ls`, `rg`, `jq`).
3. **Allow-Listed Network Hosts:**
   - Package & Skill Registries: `registry.npmjs.org`, `github.com`, `api.github.com`
   - Pune Geo & Weather/Routing APIs: `overpass-api.de`, `api.openrouteservice.org`, `api.open-meteo.com`, `api.openaq.org`, `tiles.openfreemap.org`
   - AI & Cloud Services (server/runtime tests only): `generativelanguage.googleapis.com`, `api.sarvam.ai`, `*.googleapis.com`, `*.firebaseio.com`, `identitytoolkit.googleapis.com`
   - Never run `curl | sh` or unreviewed remote install scripts.
4. **Destructive & Secret Prohibitions:**
   - Never run `rm -rf` outside temporary or `.next`/build caches, never run `sudo`, and never read or print `.env` secrets (`GEMINI_API_KEY`, `SARVAM_API_KEY`, `PAN_ENCRYPTION_KEY`, `SESSION_COOKIE_SECRET`, `FIREBASE_ADMIN_PRIVATE_KEY`) to stdout or logs.
   - Redact `*_KEY`, `*_TOKEN`, `*_SECRET`, `AQ.*`, `sk_*`, and `ghp_*` in all outputs.
5. **Resource Budgets:** Default command timeout `120s`; respect `harness/state/budgets.json` (`max_session_minutes: 120`, `max_tool_calls_per_stage: 200`). Summarize every gate command and exit code into `harness/logs/events.jsonl`.
