# NOVARA Official Production Deployment Runbook

## 1. Final Production Architecture
```
GitHub (main)
  ├── Vercel (`novara-staging` — Official Next.js Website + Same-Origin BFF `/api/*`)
  │      └── Neon PostgreSQL (`NOVARA-DEV` / `production` branch, pooled `DATABASE_URL`)
  └── Render (`novara-api` — Optional Standalone Express 5 API `/api/v1/*`, Free tier)
         └── Neon PostgreSQL (`NOVARA-DEV` / `production` branch, pooled `DATABASE_URL`)
```

- **Important Architecture Note**: The Next.js frontend calls only its own same-origin Next.js API routes (`/api/*`), so **it does not require `NEXT_PUBLIC_API_BASE_URL`**. Same-origin BFF cookies (`HttpOnly`, `SameSite=Lax`, `Secure` in HTTPS production) work seamlessly on Vercel without cross-origin cookie issues against `onrender.com`.
- **Cloud Object Storage**: **Disabled** (`STORAGE_PROVIDER=disabled`). Cloudflare R2 is excluded. Personal offline archives remain in browser IndexedDB (plus client-side EPUB 3 export).
- **Background Worker (`novara-worker`)**: **Deferred** (Render background workers require a paid Starter plan). `apps/worker` remains intact for local use via `npm run dev:worker`. Cloud server-side archive scraping jobs will stay `pending` in PostgreSQL until a persistent worker runs.
- **Migrated Backup / Recovery Branch**: Untouched recovery point; never overwrite or point production runtime at it.

---

## 2. Live Neon Production Database (`NOVARA-DEV` / `production`)
- **Database**: `novara` (`PostgreSQL 18.7`, AWS Singapore `ap-southeast-1`)
- **Schema Status**: Already migrated (`34` tables, `12` enums, `3` Drizzle migrations, `53` foreign keys, `79` indexes including unique indexes, `0` rows).
- **Safety Rules**: Do not re-run migrations unnecessarily, do not run `db:import-local` (`.novara-data/` preserved untouched), and do not run `db:seed-editorial` without explicit approval.

### Deterministic Database CLI Scripts
Loaded via [env-loader.ts](../packages/database/src/env-loader.ts) before importing database modules; clears ambient `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `DIRECT_URL` so shell variables cannot override the chosen branch.

| Script | Target | Env File | Purpose |
| :--- | :--- | :--- | :--- |
| `npm run db:verify` | `production` | `.env.local` | Read-only preflight (sanitized host + counts) |
| `npm run db:migrate` | `production` | `.env.local` | Forward-only Drizzle migrations (requires direct `DATABASE_URL_UNPOOLED`) |
| `npm run db:verify:backup` | `backup` | `.env.backup` | Read-only inspection of untouched backup branch |
| `npm run db:migrate:backup` | `backup` | `.env.backup` | Explicit migration target for backup branch only |

---

## 3. Vercel Production Configuration (`novara-staging` Project)
- **Repository**: `darshilvrana/NOVARA`
- **Production Branch**: `main` (switch from `cloud-staging` if previously changed)
- **Framework / Root**: `Next.js`, Root Directory `.` (`vercel.json`: `npm ci`, `npm run build`)
- **Environment Variables** (set in Vercel Dashboard → Project Settings → Environment Variables):

| Name | Production Value / Source | Required | Sensitive |
| :--- | :--- | :---: | :---: |
| `DATABASE_URL` | Neon `NOVARA-DEV` `production` **pooled** URL (`-pooler.`, `?sslmode=require`) | Yes | Yes |
| `STORAGE_PROVIDER` | `disabled` | Yes | No |
| `SESSION_COOKIE_NAME` | `novara_session` | Yes | No |
| `ALLOWED_ORIGINS` | Exact production Vercel URL (e.g. `https://your-project.vercel.app`) | Yes | No |
| `NEXT_PUBLIC_APP_URL` | Optional canonical URL (not currently required by app code) | No | No |
| `NEXT_PUBLIC_API_BASE_URL` | Leave blank / omit (frontend uses same-origin Next.js `/api/*`) | No | No |

*Do **not** add `DATABASE_URL_UNPOOLED` to Vercel runtime — serverless routes use the pooled connection only.*

---

## 4. Render Production API (`novara-api`, Free Tier)
- **Blueprint**: [render.yaml](../render.yaml) (`branch: main`, `plan: free`, `region: singapore`, `runtime: docker`, `dockerfilePath: ./apps/server/Dockerfile`, `dockerContext: .`)
- **Start Command (Dockerfile)**: `npm run start --workspace=@novara/server` (binds `HOST=0.0.0.0` on Render-injected `PORT`)
- **Health Endpoints**: `GET /health` (liveness, `200`, no secrets) and `GET /ready` (Neon ping + storage status, redacted errors)
- **Environment Variables** (`sync: false` in Render Dashboard):
  - `DATABASE_URL` (Neon `NOVARA-DEV` `production` **pooled** URL — Sensitive: Yes)
  - `ALLOWED_ORIGINS` (exact production Vercel HTTPS origin — Sensitive: No)
- **Free-Tier Limitations**: Spins down after ~15m inactivity; cold start latency (~30–60s) on wake; shared 750 free instance-hours/month; ephemeral filesystem (never store permanent files on disk).

---

## 5. Safe Future Update Workflow
1. Develop and test locally (`npm run typecheck:all`, `npm run lint`, `npm run build`).
2. Commit and push verified changes to `origin/main` (never commit `.env*` other than `.env.example`, or `.novara-data/`).
3. Vercel automatically builds and deploys `main` to production; Render auto-deploys `novara-api` from `main` once connected.
4. For future schema changes: test on a Neon branch first, back up `production`, then run `npm run db:migrate` explicitly with `.env.local` pointing to direct `DATABASE_URL_UNPOOLED`.
