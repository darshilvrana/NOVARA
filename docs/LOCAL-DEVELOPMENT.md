# NOVARA — Local Development Guide

## Prerequisites
- **Node.js**: `v22+` or `v24+` (tested on `v24.22.0`)
- **npm**: `10+` or `11+` (tested on `11.19.1`)
- **No cloud credentials are required** for ordinary local UI development — without `DATABASE_URL`, the Next.js app reads/writes `.novara-data/*.json` cleanly.

---

## Install & Run Locally (Three-Terminal Setup)

| Terminal | Command | Port | Purpose |
|---|---|---|---|
| **1 — Web (Next.js)** | `npm run dev` | `3000` | Frontend UI, Reader, Archiver UI, Same-origin BFF (`/api/*`) |
| **2 — API Server** | `npm run dev:server` | `4000` | Dedicated Express 5 API (`apps/server`) |
| **3 — Archive Worker** | `npm run dev:worker` | `4100` | Durable PostgreSQL queue worker (`apps/worker`) |

All three services bind separate ports (`3000`, `4000`, `4100`) and can run simultaneously without port conflicts.

---

## Database & Migrations (Optional for Local UI, Required for Neon/Postgres Testing)
1. Copy the environment templates:
   - Root web app: `.env.example` -> `.env.local`
   - Express API: `apps/server/.env.example` -> `apps/server/.env`
   - Worker: `apps/worker/.env.example` -> `apps/worker/.env`
   - Database CLI: `packages/database/.env.example` -> `packages/database/.env`
2. Set `DATABASE_URL` (pooled Neon URL) and `DATABASE_URL_UNPOOLED` (direct Neon URL) when connecting to a **development** Neon branch or local Postgres instance.
3. Run migrations and verify existing `.novara-data` import safely:
   ```powershell
   npm run db:migrate
   npm run db:import-local -- --dry-run --legacy-owner=spectar
   ```

---

## Object Storage (Cloudflare R2 / S3)
- When `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY_ID`, and `STORAGE_SECRET_ACCESS_KEY` are unset, storage presign endpoints honestly return `HTTP 503` without creating fake uploads.
- Set `STORAGE_ENDPOINT` (custom R2 endpoint or local S3-compatible test endpoint), `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY_ID`, and `STORAGE_SECRET_ACCESS_KEY` to activate SigV4 presigned PUT/GET URLs.

---

## Verification & Quality Commands
```powershell
npm run typecheck:all   # Typecheck all workspace packages + Next.js app
npm run lint            # ESLint across codebase
npm run build           # Next.js production build
```

---

## Health-Check URLs
- Next.js Web UI: `http://localhost:3000`
- Express API Liveness: `http://localhost:4000/health`
- Express API Readiness (Neon DB + R2 check): `http://localhost:4000/ready`
- Worker Health: `http://localhost:4100/health`

---

## Common Startup Issues
1. **Windows symlink `EPERM` during `npm install`**: On Windows without Developer Mode enabled, npm may warn/fail symlinking workspace bins inside `node_modules/@novara/*`. All TypeScript compilation and `tsx` runners resolve `@novara/*` via `tsconfig.base.json` `paths` cleanly regardless, and Linux CI/Docker handles symlinks natively.
2. **Stale `.next` after `npm run build`**: Stop `npm run dev` before running `npm run build`, then restart `npm run dev` so Webpack/Turbopack chunk hashes stay synchronized.
3. **`503` on `http://localhost:4000/ready`**: Expected until `DATABASE_URL` points to a reachable Neon PostgreSQL instance.
