# ADR-0002 — Anonymous-First UserID Creation & 10-Phase Onboarding State Machine

- **Status:** Accepted
- **Date:** 2026-12-05

## Context
Mobile users in Pune frequently open Romi while commuting on unstable connections. Requiring upfront account creation before seeing onboarding drops completion, while deferring UserID creation until Phase 10 risks orphaned drafts, duplicate IDs on double-tap, or lost state on iOS PWA reloads.

## Decision
1. **Immediate `uid` + Atomic `romiId`:** On entering `/start`, client executes `signInAnonymously(auth)` (if unsigned) and calls `POST /api/onboarding/init` with an `X-Idempotency-Key` header. The server runs a Firestore `runTransaction` that returns existing `romiId` or atomically reserves `romi_ids/ROMI-PUN-XXXXXX` and initializes `users/{uid}`.
2. **Seamless Account Upgrade at Phase 2:** Email/Password or Google Sign-In links to the active anonymous `uid` via `linkWithCredential`. If Firebase returns `auth/credential-already-in-use`, the UI presents an explicit Sign-In & Resume choice rather than overwriting profiles.
3. **Checkpoint Persistence & Privacy:** Phases 1–8 checkpoint to Firestore + IndexedDB, **except PAN**, which stays strictly in memory until Phase 9/10 server AES-256-GCM encryption into `users/{uid}/private/kyc`.
4. **Age & Self-Reference Guards:** `< 13` years old triggers a hard compliance stop; `13–17` displays a minor notice; Phase 9 Trusted Contact rejects matching the user's own mobile number.

## Consequences
- Eliminates race conditions and partial-onboarding data loss across refreshes/offline drops.
- Requires `firebase-admin` server verification and `src/proxy.ts` `__session` cookie check for fast routing.
