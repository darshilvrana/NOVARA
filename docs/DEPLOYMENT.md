# NOVARA Cloud Deployment Runbook

> **Honest Status**: This repository now contains complete production configurations, database schema, versioned SQL migration, Render API server, durable Render worker, CI workflow, and `.env.example` templates. **No cloud services have been deployed yet** because GitHub, Neon, Vercel, Render, and object-storage credentials are not connected in this environment.

---

## 1. GitHub (Source Control & CI)
1. Initialize git locally (if not already initialized):
   ```powershell
   git init -b main
   git add .
   git commit -m "chore: establish NOVARA monorepo, Neon schema, Render API/worker, and deploy configs"
   ```
2. Create a private GitHub repository and push:
   ```powershell
   git remote add origin https://github.com/<your-org>/novara.git
   git push -u origin main
   ```
3. Enable branch protection on `main` requiring the **CI / verify** workflow (`.github/workflows/ci.yml`) to pass.

---

## 2. Neon PostgreSQL (Primary Production Database)
1. Create a Neon project (Postgres 16+) with **two branches**: `production` and `development` (and optional preview branches for PRs).
2. From the Neon Console copy:
   - **Pooled connection string** (`-pooler.` host) → set as `DATABASE_URL` in Vercel, `novara-api`, and `novara-worker`.
   - **Direct (unpooled) connection string** → set as `DATABASE_URL_UNPOOLED` for running migrations only.
3. Run the versioned Drizzle migration from your machine (or CI release job):
   ```powershell
   $env:DATABASE_URL_UNPOOLED = "postgresql://..."
   npm run db:migrate
   ```
4. **Backup & Recovery**: Enable Neon Point-in-Time Restore (PITR) history window matching your RPO, plus scheduled logical exports (`pg_dump`) to a private encrypted bucket. Before destructive schema changes, create a Neon branch to test migrations safely.

---

## 3. Object Storage (Cloudflare R2 / AWS S3 / Backblaze B2)
1. Create **two buckets** (e.g., `novara-media-dev`, `novara-media-prod`) with **private default ACL** — never expose `/epub/` or `/manuscript/` publicly.
2. Create an API key scoped only to that bucket and configure:
   - `STORAGE_PROVIDER` (`r2` | `s3` | `b2`)
   - `STORAGE_BUCKET`, `STORAGE_ENDPOINT`, `STORAGE_REGION`
   - `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`
3. `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` are already installed for `apps/server` and `apps/worker` (with `@novara/storage/light` handling Next.js BFF SigV4 presigns). Populate the `STORAGE_*` variables in Render & Vercel to activate live presigned PUT/GET URLs.

---

## 4. Render (`novara-api` & `novara-worker`)
1. In Render Dashboard → **New → Blueprint**, connect your GitHub repository. Render reads `render.yaml`.
2. Do **NOT** provision Render's expiring free PostgreSQL database.
3. Populate every `sync: false` variable separately for Staging and Production:
   - `DATABASE_URL` (Neon pooled URL)
   - `DATABASE_URL_UNPOOLED` (Neon direct URL — `novara-api` only if running migrations there)
   - `ALLOWED_ORIGINS` (exact Vercel production + preview domains, comma-separated)
   - `STORAGE_*` credentials
4. Verify after deploy:
   - `GET https://<novara-api>.onrender.com/health` → `200 { ok: true }`
   - `GET https://<novara-api>.onrender.com/ready` → `200 { ok: true, database: { connected: true } }`
   - Check `novara-worker` logs for `worker_loop_started`.
5. Set `WORKER_ENABLE_PLAYWRIGHT=true` **only** after upgrading the worker Dockerfile to a Playwright image on a Standard+ instance with sufficient RAM.

---

## 5. Vercel (Next.js Frontend)
1. Import the GitHub repository in Vercel.
2. **Root Directory**: `.` (uses `vercel.json`: `npm ci` + `npm run build`).
3. Configure environment variables separately for **Preview** and **Production**:
   - `DATABASE_URL` (Neon pooled URL)
   - `NEXT_PUBLIC_API_BASE_URL` (`https://<novara-api>.onrender.com`)
   - `NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL` (optional public cover CDN)
4. Verify custom domains and add them to Render's `ALLOWED_ORIGINS`.

---

## 6. Post-Deploy Smoke Checks
- Confirm `GET /api/v1/catalog` and `GET /api/v1/catalog/:slug` return metadata only for `external_discovery` entries.
- Confirm submitting an archive job returns `202 Accepted` immediately while `novara-worker` claims and processes the row asynchronously.
- Confirm restarting `novara-worker` mid-job recovers stale locks automatically via `heartbeat_at`.
- Confirm cross-user access to another user's archive job returns `404`.
