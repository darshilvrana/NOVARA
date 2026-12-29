# NOVARA Cloud Staging Deployment Runbook (Free-First Architecture)

> **Current Status**: Staging configuration is aligned for free-first cloud infrastructure targeting branch `cloud-staging` on `https://github.com/darshilvrana/NOVARA.git`. Production (`main` branch, Neon `production` branch, and any production Vercel project) must remain untouched.

---

## 1. GitHub (`darshilvrana/NOVARA`)
- **Staging branch**: `cloud-staging`
- **Production branch**: `main` (untouched during staging work)
- `.github/workflows/ci.yml` validates TypeScript across all workspaces, ESLint, embedded PostgreSQL Phase 2/3 integration suites, Next.js `build`, and confirms no `.env` secrets or `.novara-data/` files are committed.

---

## 2. Neon PostgreSQL (`NOVARA-DEV` — Staging Branch Only)
- **Project**: `NOVARA-DEV` (Region: AWS Asia Pacific 1 / Singapore `ap-southeast-1`, PostgreSQL `18`, Database: `novara`)
- **Target Staging Branch**: `staging` (Branch ID: `br-hidden-paper-bse67fnm`)
- **Default Production Branch**: `production` — **NEVER run staging migrations against `production`!**

1. From Neon Console → `NOVARA-DEV` → Branch **`staging`** (`br-hidden-paper-bse67fnm`), obtain:
   - **Pooled connection string** (`-pooler.` host, `?sslmode=require`) → `DATABASE_URL` (Vercel staging & Render `novara-api`).
   - **Direct / unpooled connection string** → `DATABASE_URL_UNPOOLED` (for local Drizzle migration CLI execution only).
2. Apply migrations `0000`–`0002` exclusively against `staging` from your local shell (never commit connection strings):
   ```powershell
   $env:DATABASE_URL_UNPOOLED = "<NOVARA-DEV staging direct URL>"
   $env:DATABASE_URL = "<NOVARA-DEV staging pooled URL>"
   npm run db:migrate
   npm run db:seed-editorial
   ```
3. **Legacy Data Protection**: Do **NOT** run `npm run db:import-local` automatically. Inspect `.novara-data/` inventory via `npm run db:import-local -- --dry-run --legacy-owner=spectar` first and wait for explicit approval after staging schema verification.

---

## 3. Object Storage Status (Cloud Storage Deferred / Optional)
- **Cloudflare R2 is intentionally skipped** in Phase 4 staging to avoid billing/payment authorization.
- `STORAGE_PROVIDER=disabled` is configured across `render.yaml` and `.env.example` templates.
- `/api/storage/presign`, `/api/storage/complete`, and `/api/v1/storage/*` fail closed with HTTP `503` while leaving `/api/health` and `/ready` operational (`database.connected = true`, `storage.configured = false`).
- **Personal offline archives** continue working in browser IndexedDB (plus local EPUB generation/export in-browser). Never store permanent user files on Render's ephemeral container filesystem.
- **Future Option — Vercel Blob**: Vercel Hobby supports Blob stores (including authenticated Private Stores via `@vercel/blob >= 2.3.0`) without credit card billing and enforces hard usage limits instead of overage charges, though Hobby is restricted to personal non-commercial projects and requires migrating away from S3 presigned URLs. Not integrated for this phase.

---

## 4. Render (`novara-api` Free Tier Active; `novara-worker` Deferred)
1. In Render Dashboard → **New → Blueprint**, connect `darshilvrana/NOVARA` on branch `cloud-staging` using `render.yaml`.
2. Only **`novara-api`** (`plan: free`, `$0/mo`, region `singapore`) is active in `render.yaml`.
3. Set `sync: false` variables on `novara-api` (no R2 keys required):
   - `DATABASE_URL`: Neon `NOVARA-DEV` `staging` pooled URL
   - `ALLOWED_ORIGINS`: exact `https://novara-staging.vercel.app` URL (once assigned)
4. **Render Free Limitations**:
   - Sleeps after ~15 minutes of inactivity; first request after idle experiences cold-start latency (~30–60s).
   - Shared 750 free instance-hours/month.
   - Ephemeral container filesystem.
5. **Deferred Background Worker (`novara-worker`)**:
   - `apps/worker` and `apps/worker/Dockerfile` remain intact and verified locally, and the commented spec stays in `render.yaml`.
   - Render has no free tier for background workers (minimum `starter` `$7/mo`), so cloud provisioning is deferred until explicitly approved.
   - **Impact without cloud worker**: Express/Next.js job creation & database queueing work, and existing library/reader/catalog/community routes work, but queued server-side scraping jobs will remain `pending` in PostgreSQL until processed by a running worker (`npm run dev:worker` locally or future Render worker).
6. Verify after deploy:
   - `GET https://<novara-api>.onrender.com/health` → `200 { ok: true }`
   - `GET https://<novara-api>.onrender.com/ready` → `200 { ok: true, database: { connected: true }, storage: { provider: "unconfigured", configured: false } }`

---

## 5. Vercel Staging (`novara-staging`)
1. Create a **brand-new, separate** Vercel project named **`novara-staging`** from `darshilvrana/NOVARA` (never overwrite or reuse any existing production project).
2. In Vercel Project Settings → **Git** → **Production Branch**, set the project branch to **`cloud-staging`** (Root Directory `.`; uses `vercel.json`: `npm ci` + `npm run build`).
3. Configure staging environment variables on `novara-staging` (no R2 vars, no `NEXT_PUBLIC_` secrets):
   - `DATABASE_URL`: Neon `NOVARA-DEV` `staging` pooled URL
   - `STORAGE_PROVIDER`: `disabled`
   - `SESSION_COOKIE_NAME`: `novara_session`
   - `NEXT_PUBLIC_API_BASE_URL`: `https://<novara-api>.onrender.com` (set only once Render API URL is confirmed)
   - `ALLOWED_ORIGINS`: exact assigned `https://<novara-staging-domain>` URL
4. Verify custom/assigned staging domain matches `ALLOWED_ORIGINS` on both Vercel and Render `novara-api`.
