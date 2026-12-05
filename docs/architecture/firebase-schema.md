# Firebase Schema, Rules & Offline Architecture (`romi-e2521` · `asia-southeast1`)

> Supersedes the Supabase SQL schema in [raw.md](../raw.md) §13 per [ADR-0001](../adr/ADR-0001-firebase-asia-southeast1.md).

---

## 1. Web SDK Initialization & Analytics Guard

```ts
// src/lib/firebase/client.ts (blueprint)
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent } from "firebase/analytics";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getStorage } from "firebase/storage";
```

- **Credentials source:** Read strictly from `process.env.NEXT_PUBLIC_FIREBASE_*` (configured in gitignored `.env` for project `romi-e2521`, measurementId `G-17384Z035N`).
- **SSR & Analytics Guard:** `getAnalytics(app)` executes **only** inside browser hooks after `typeof window !== "undefined" && (await isAnalyticsSupported())`.
- **Zero-PII Analytics Wrapper (`trackEvent`):** Rejects/strips `pan`, `email`, `phone`, `address`, `dob`, `fullName`, and precise user coordinates before dispatching events.
- **Database Region:** Cloud Firestore provisioned in **`asia-southeast1`** with multi-tab IndexedDB persistence (`persistentMultipleTabManager`).

---

## 2. Firestore Collections (`asia-southeast1`)

```mermaid
erDiagram
    USERS ||--o| PRIVATE_KYC : "subcollection"
    USERS ||--o{ TRUSTED_CONTACTS : "subcollection"
    USERS ||--o{ TRIPS : "owns"
    USERS ||--o{ ISSUES : "submits"
    USERS ||--o{ SOS_EVENTS : "triggers"
    USERS ||--o{ AGENT_MESSAGES : "chats"
    TRIPS ||--o{ TRIP_POINTS : "subcollection"
    ROMI_IDS ||--|| USERS : "uniqueness index"
    CROWD_REPORTS }o--|| STATIONS : "stationId"
```

| Collection / Path | Key Fields | Access / Write Path |
|---|---|---|
| `users/{uid}` | `uid`, `romiId`, `authProvider`, `onboardingStatus` (`in_progress\|complete\|blocked_underage`), `currentPhase` (`1..10`), `firstName`, `fullName`, `email`, `phone`, `permanentAddress`, `dob`, `panMasked`, `verifiedTravellerBadge`, `designation`, `workplace`, `consentGiven`, `consentTimestamp`, `createdAt`, `updatedAt` | Owner read; non-sensitive checkpoint client write or Admin SDK; `romiId` & `verifiedTravellerBadge` server-only |
| `users/{uid}/private/kyc` | `panCiphertext`, `panIv`, `panAuthTag`, `keyVersion`, `updatedAt` | **Server Admin SDK only** (`firestore.rules` denies all client reads/writes) |
| `users/{uid}/trusted_contacts/{contactId}` | `name`, `phone`, `relationship`, `createdAt` | Owner read/write (verified != own phone) |
| `romi_ids/{romiId}` | `uid`, `createdAt` | **Server Admin SDK only** (atomic uniqueness reservation) |
| `idempotency_keys/{uid}_{key}` | `route`, `status`, `responseJson`, `expiresAt` | **Server Admin SDK only** (prevents duplicate mutations) |
| `trips/{tripId}` | `userId`, `title`, `status` (`planned\|active\|completed`), `startedAt`, `endedAt`, `distanceKm`, `modes`, `co2SavedG`, `stationsTouched` | Owner read; Route Handler / owner write with `userId == request.auth.uid` |
| `trips/{tripId}/points/{pointId}` | `lat`, `lng`, `accuracyM`, `ts` | Owner read/write while `trips/{tripId}.userId == request.auth.uid` |
| `issues/{issueId}` | `userId`, `tripId`, `stationId`, `category`, `severity` (`1..3`), `note`, `photoStoragePath`, `lat`, `lng`, `anonymous`, `createdAt` | Owner read/write; `public_issues_coarse` mirrored server-side |
| `public_issues_coarse/{issueId}` | `stationId`, `category`, `severity`, `coarseLat` (~200m grid), `coarseLng`, `createdAt` (NO `userId`) | Public read; **Server Admin SDK write only** |
| `crowd_reports/{reportId}` | `stationId`, `userId`, `level` (`0..100`), `trustWeight`, `createdAt`, `expiresAt` | Authenticated read/create (`userId == auth.uid`); rate-limited server-side |
| `sos_events/{sosId}` | `userId`, `lat`, `lng`, `liveTokenHash`, `active`, `expiresAt`, `createdAt` | Owner read; **Server Admin SDK** updates & validates `/live/[token]` |
| `agent_messages/{msgId}` | `userId`, `sessionId`, `role` (`user\|model\|tool`), `provider` (`gemini\|sarvam`), `content`, `toolCalls`, `createdAt` | Owner read; Server Route Handler writes |

---

## 3. Firestore Composite Indexes (`firestore.indexes.json`)

1. `trips`: `(userId ASC, startedAt DESC)` — Trip History timeline
2. `trips`: `(userId ASC, status ASC, startedAt DESC)` — Active Live Trip lookup
3. `issues`: `(userId ASC, createdAt DESC)` — Personal Issue History
4. `public_issues_coarse`: `(stationId ASC, createdAt DESC)` — Station safety score 90-day window
5. `crowd_reports`: `(stationId ASC, expiresAt ASC, createdAt DESC)` — Active 45-min crowd decay query
6. `sos_events`: `(liveTokenHash ASC, active ASC)` — Expiring `/live/[token]` lookup
7. `agent_messages`: `(userId ASC, sessionId ASC, createdAt ASC)` — Saathi conversation replay

---

## 4. Security Rules & Storage Isolation

- **`firestore.rules`:** Deny by default (`allow read, write: if false`). Every user document verifies `request.auth != null && request.auth.uid == userId`, blocks modifying immutable fields (`uid`, `romiId`, `createdAt`), and forbids client access to `private/kyc`, `romi_ids`, and `idempotency_keys`.
- **`storage.rules`:** Issue photos live under `issues/{uid}/{issueId}.{jpg|webp|png}`, capped at `5 MB`, restricted to `image/*` content types and authenticated owner upload.
- **No Database Silent Fallbacks:** All Firestore/Admin queries log failures via `console.error("[Romi:DB]", ...)` and propagate structured `503` errors to UI Retry components.
