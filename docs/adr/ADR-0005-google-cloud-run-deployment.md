# ADR-0005 — Google Cloud Run Standalone Deployment (`inlaid-micron-471322-u5`)

- **Status:** Accepted
- **Date:** 2026-12-05

## Context
Romi requires a production container deployment target on Google Cloud Run (Project ID `inlaid-micron-471322-u5`, Project Number `944613412108`) hosting Next.js `16.4.6` Route Handlers, SSE/streaming AI calls, WebSocket ephemeral token generation, and `firebase-admin` server operations.

## Decision
1. **Region Co-Location:** Deploy Cloud Run service `romi-web` in **`asia-southeast1`**, matching Firebase Firestore (`romi-e2521` in `asia-southeast1`).
2. **Standalone Container:** Enable `output: "standalone"` in `next.config.mjs` and ship a multi-stage Docker build (`oven/bun:1.4.4-alpine` build stage -> `node:22-alpine` minimal non-root runtime UID `1001`, listening on `0.0.0.0:${PORT:-8080}`) with `.dockerignore` excluding `.env*`, `.git`, `docs/`, `harness/`, and `tests/`.
3. **Secret Separation & Multi-Instance Safety:** Client `NEXT_PUBLIC_*` variables enter via Docker `--build-arg`; all server secrets (`GEMINI_API_KEY`, `SARVAM_API_KEY`, `PAN_ENCRYPTION_KEY`, `SESSION_COOKIE_SECRET`, `ORS_API_KEY`, `FIREBASE_ADMIN_*`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`) mount at runtime from **GCP Secret Manager**.
4. **Deployment Gate:** Automated builds target Artifact Registry (`asia-southeast1-docker.pkg.dev/inlaid-micron-471322-u5/romi-docker/romi-web`); production Cloud Run rollouts require human `approval: confirm` per `harness/tools/registry.yaml`.

## Consequences
- Zero baked secrets in container layers (`CVE.md` §12 compliant).
- Consistent Server Actions encryption and `/api/health` readiness across autoscaling Cloud Run instances.
