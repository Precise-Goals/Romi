# Google Cloud Run Deployment Architecture (`inlaid-micron-471322-u5`)

> Governs Sprint 1 (`Dockerfile`, `/api/health`) and Sprint 6 Cloud Run production rollout per [ADR-0005](../adr/ADR-0005-google-cloud-run-deployment.md) & `node_modules/next/dist/docs/01-app/01-getting-started/17-deploying.md`.

---

## 1. GCP Target Specification

| Setting | Value |
|---|---|
| **GCP Project ID** | `inlaid-micron-471322-u5` |
| **GCP Project Number** | `944613412108` |
| **Region** | `asia-southeast1` (co-located with Firebase Firestore `asia-southeast1`) |
| **Service Name** | `romi-web` |
| **Artifact Registry** | `asia-southeast1-docker.pkg.dev/inlaid-micron-471322-u5/romi-docker/romi-web` |
| **Container Port / Bind** | `PORT=8080`, `HOSTNAME=0.0.0.0` |
| **Health Endpoint** | `GET /api/health` (verifies app liveness + env readiness; zero secrets leaked) |

---

## 2. Next.js `16.4.6` Container Configuration

1. **`next.config.mjs`:**
   - Enable `output: "standalone"` (produces minimal `.next/standalone/server.js` + `.next/static` + `public/`).
   - Preserve `cacheComponents: true`, `partialPrefetching: true`, `turbopack`, and PWA/CSP security headers.
2. **Multi-Stage Non-Root `Dockerfile` ([CVE.md](../CVE.md) §12 compliant):**
   - Stage 1 (`deps` on `oven/bun:1.4.4-alpine`): `bun install --frozen-lockfile`.
   - Stage 2 (`builder` on `oven/bun:1.4.4-alpine`): receives **only** public build args (`NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_MAP_STYLE_URL`, `NEXT_PUBLIC_APP_URL`) and runs `bun run build`. Never passes server secrets as `ARG` or `ENV`!
   - Stage 3 (`runner` on `node:22-alpine`): creates `addgroup -g 1001 nodejs` & `adduser -u 1001 nextjs`, copies `.next/standalone`, `.next/static`, and `public/`, sets `USER nextjs`, exposes `8080`, and launches `node server.js`.
3. **`.dockerignore`:** Excludes `.git`, `.env*`, `node_modules`, `.next`, `docs`, `harness`, `tests`, `scripts/check_harness.py`, `*.log`.

---

## 3. Secrets & Multi-Instance Cloud Run Runtime

- **GCP Secret Manager Bindings (`--set-secrets`):**
  - `GEMINI_API_KEY`
  - `SARVAM_API_KEY`
  - `ORS_API_KEY`
  - `PAN_ENCRYPTION_KEY`
  - `SESSION_COOKIE_SECRET`
  - `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (required across multi-instance Cloud Run containers per Next.js 16 Self-Hosting docs!)
  - `FIREBASE_ADMIN_CLIENT_EMAIL` + `FIREBASE_ADMIN_PRIVATE_KEY` (or cross-project IAM permissions granted to the Cloud Run runtime service account for `romi-e2521` Firebase Admin access).
- **Plain Runtime Env (`--set-env-vars`):**
  - `GCP_PROJECT_ID=inlaid-micron-471322-u5`, `GCP_PROJECT_NUMBER=944613412108`, `GCP_REGION=asia-southeast1`, `FIREBASE_DATABASE_REGION=asia-southeast1`, `FIREBASE_ADMIN_PROJECT_ID=romi-e2521`, `GEMINI_MODEL=gemini-2.5-flash`, `SARVAM_BASE_URL=https://api.sarvam.ai`.
- **CI/CD & Approval Gate:**
  - `.github/workflows/deploy-cloud-run.yml` authenticates via Workload Identity Federation (zero static JSON keys in GitHub Secrets), builds & pushes to Artifact Registry, and deploys to Cloud Run **only on manual `workflow_dispatch` / tag approval (`approval: confirm`)**.
