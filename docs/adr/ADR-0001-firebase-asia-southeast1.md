# ADR-0001 — Firebase (`romi-e2521`, `asia-southeast1`) Replacing Supabase

- **Status:** Accepted
- **Date:** 2026-12-05
- **Supersedes:** [raw.md](../raw.md) §8, §13, §17 Supabase schema

## Context
[docs/raw.md](../raw.md) originally drafted PostgreSQL/Supabase with RLS. Project infrastructure has now been provisioned on Firebase (`romi-e2521`) with Cloud Firestore located in `asia-southeast1` and Firebase Web Analytics (`G-17384Z035N`).

## Decision
1. Adopt **Firebase (`romi-e2521`)** as the sole auth, database, object storage, and analytics platform: Firebase Auth (Anonymous + Email/Password + Google), Cloud Firestore (`asia-southeast1`), Firebase Storage (`romi-e2521.firebasestorage.app`), and Firebase Analytics.
2. Enable Firestore client persistence (`persistentLocalCache` + `persistentMultipleTabManager`) for offline mobile PWA support.
3. Enforce owner-only security in `firestore.rules` and `storage.rules`; restrict `users/{uid}/private/kyc` (encrypted PAN) to Firebase Admin SDK server Route Handlers only.
4. Guard `getAnalytics(app)` behind `typeof window !== "undefined"` and `await isSupported()`, scrubbing all PII before event dispatch.

## Consequences
- No relational JOINs or Postgres SQL views: public issue heatmaps use a dedicated anonymized `public_issues_coarse` collection written via server Route Handler (`~200m` rounded coords) with read-only public access and zero `uid` fields.
- Spatial queries over Pune POIs remain fast via committed static Overpass GeoJSON (`/public/data/*.geojson`) + Firestore composite indexes (`firestore.indexes.json`).
