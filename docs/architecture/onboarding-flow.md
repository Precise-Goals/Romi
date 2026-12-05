# UserID Creation, Onboarding State Machine & Edge-Case Specification

> Resolves [ADR-0002](../adr/ADR-0002-userid-onboarding-edge-flow.md) and guarantees resilient onboarding across mobile browsers, PWA standalone mode, and flaky Pune cellular links.

---

## 1. End-to-End UserID & Auth Flow

1. **First Load (`/start` or `/`):**
   - `AuthGate` checks Firebase `onAuthStateChanged`.
   - If signed in & `users/{uid}.onboardingStatus === "complete"` → redirect to `/home`.
   - If unsigned → call `signInAnonymously(auth)` to mint Firebase `uid`, then call `POST /api/onboarding/init` with `Authorization: Bearer <idToken>` and `X-Idempotency-Key`.
2. **Atomic `romiId` Generation (`/api/onboarding/init`):**
   - Verifies Firebase ID token via `firebase-admin`.
   - Runs Firestore `runTransaction`:
     - If `users/{uid}.romiId` already exists → return `{ uid, romiId, currentPhase, resumeData }` immediately (100% idempotent).
     - Otherwise generate candidate `ROMI-PUN-` + 6 Crockford-Base32 characters (cryptographically random via `crypto.randomBytes`), confirm `romi_ids/{romiId}` does not exist (retry up to 5 times in transaction), write `romi_ids/{romiId}` and initial `users/{uid}` skeleton atomically.
3. **10-Phase Fade-Up Sequence (`PhaseStage`):**
   - Phase 1: Full Name (`2..60` chars, letters/spaces/`.`/`'`, live `firstName` extraction).
   - Phase 2: Email + Account Upgrade — link anonymous account to Email/Password or Google Sign-In (`linkWithCredential` / `linkWithPopup` fallback `linkWithRedirect` on iOS standalone PWA!).
   - Phase 3: Mobile Number (`+91` prefix, `^[6-9]\d{9}$`, explicit validation).
   - Phase 4: Permanent Address (`line1`, `area`, `city`, `state`, 6-digit PIN `^[1-9][0-9]{5}$`).
   - Phase 5: Date of Birth (real calendar check, age `>= 13` enforced).
   - Phase 6: PAN Number (**optional**, auto-uppercase, `^[A-Z]{5}[0-9]{4}[A-Z]$`, DPDP purpose disclosure, held strictly in memory until server `AES-256-GCM` encryption — never persisted unencrypted locally).
   - Phase 7: Designation (`Student | Tourist | Employee | Business | Other` + custom text).
   - Phase 8: Workplace (**optional**, explicit Skip action).
   - Phase 9: DPDP 2023 Consent + Optional Trusted Contact (`name`, `+91 phone`, cannot match own Phase 3 phone).
   - Phase 10: Welcome & Confetti (`prefers-reduced-motion` aware) + `romiId` Passenger Pass card + "Meet Saathi" CTA -> `/home`.

---

## 2. 12 Edge Cases & Deterministic Mitigations

| # | Edge Problem | Deterministic Handling |
|---|---|---|
| 1 | **`auth/credential-already-in-use` at Phase 2** | Intercept error, keep anonymous draft in memory, show glass modal: *"Account exists for this email. Sign in to resume your saved profile?"*. If user confirms, sign in as existing account, read existing `users/{existingUid}`, delete empty anonymous shell cleanly, never overwrite existing trips/profile. |
| 2 | **iOS Safari PWA `signInWithPopup` blocked** | Detect standalone iOS or popup-blocked error (`auth/popup-blocked`), automatically use `linkWithRedirect` / `signInWithRedirect` and restore phase from Firestore/IndexedDB upon return. |
| 3 | **Double-tap / Concurrent `/api/onboarding/init`** | `X-Idempotency-Key` + Firestore `runTransaction` guarantees exactly one `ROMI-PUN-XXXXXX` per `uid`. |
| 4 | **Mid-onboarding app kill / tab refresh** | Each phase checkpoint saves `currentPhase` + validated fields to `users/{uid}` (and non-PAN IndexedDB backup) so `/start` resumes at exact phase. |
| 5 | **Offline during onboarding** | `useOffline` banner disables Phase 2 Firebase linking and Phase 9 final server commit with explicit *"Connect to internet to verify & finish"* + Retry button; non-auth text fields remain queued locally. |
| 6 | **Back-button & deep-link bypass (`/home` before consent)** | `src/proxy.ts` checks `__session` cookie; client `AuthGate` checks `onboardingStatus === "complete"`, redirecting incomplete users back to `/start?phase={currentPhase}` and completed users away from `/start`. |
| 7 | **Under-13 age submission** | Phase 5 blocks dates `< 13` years ago, shows clear age notice, sets `onboardingStatus: "blocked_underage"`, and halts further progression without collecting PAN/contacts. |
| 8 | **13–17 Minor safety handling** | Permits progression with an inline minor-safety banner recommending adding a parent/guardian Trusted Contact in Phase 9. |
| 9 | **Self-reference Trusted Contact** | Phase 9 validates normalized `+91` contact number !== Phase 3 user mobile number. |
| 10 | **PAN privacy / leaked draft** | PAN is **never** written to `localStorage`, `sessionStorage`, `IndexedDB`, Firebase Analytics, `console.log`, or Gemini/Sarvam prompts; transmitted only in `POST /api/onboarding/complete` over HTTPS and encrypted with `AES-256-GCM`. |
| 11 | **Android/iOS Soft Keyboard hiding Next CTA** | Sticky footer uses `visualViewport` height tracking + `100dvh` so keyboard opening keeps Back/Next visible and taps never clip. |
| 12 | **Multi-tab conflicting edits** | `persistentMultipleTabManager` + server `updatedAt` timestamp check flags stale tabs with a reload-latest prompt. |
