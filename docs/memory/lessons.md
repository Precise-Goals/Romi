# lessons.md — Append-Only Engineering Lessons

> Format: `- [L-NNN] Symptom -> Cause -> Rule (source)`

- `[L-001]` Next.js 16 `middleware.ts` assumption vs actual API -> Next.js `16.4.6` replaced Middleware with `src/proxy.ts` (`export function proxy`) and enables `cacheComponents: true` + `partialPrefetching: true` in `next.config.mjs` -> Always read `node_modules/next/dist/docs/` before modifying Next.js config/routing and wrap uncached runtime components in `<Suspense>` (source: Sprint 0 repo inspection).
- `[L-002]` Firebase `getAnalytics(app)` crashes Next.js SSR / prerendering -> Analytics requires browser `window` and `IndexedDB` -> Always initialize `getAnalytics` lazily behind `typeof window !== "undefined"` + `await isSupported()`, and never log PII (`pan`, `email`, `phone`, `address`) in events (source: Architecture planning).
- `[L-003]` `AQ.` prefix Gemini keys fail legacy `AIza...` validators -> Newer Google AI Studio Auth keys start with `AQ.` while Sarvam keys start with `sk_` -> Extend `check_harness.py` `SECRET_RE` to catch `AQ\.[A-Za-z0-9_-]{20,}` and `sk_[A-Za-z0-9_]{20,}`, and use official `@google/genai` SDK directly without custom `AIza` regexes (source: Key inspection).
- `[L-004]` Windows NTFS masks `docs/Mcp.md` vs `docs/mcp.md` case mismatch -> Linux CI runners fail file checks expecting lowercase `docs/mcp.md` -> Explicitly normalize filenames via `git mv` in Sprint 0 (source: Repo scan).
