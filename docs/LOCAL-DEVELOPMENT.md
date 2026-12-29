# NOVARA — Local Development Guide

## Prerequisites
- **Node.js**: `v22+` or `v24+` (tested on `v24.22.0`)
- **npm**: `10+` or `11+` (tested on `11.19.1`)
- **No cloud credentials are required** for ordinary local UI development — without `DATABASE_URL`, the Next.js app reads/writes `.novara-data/*.json` cleanly and keeps offline archives in IndexedDB.

---

## Install & Run Locally (Three-Terminal Setup)

| Terminal | Command | Port | Purpose |
|---|---|---|---|
| **1 — Web (Next.js)** | `npm run dev` | `3000` | Frontend UI, Reader, Archiver UI, Same-origin BFF (`/api/*`) |
| **2 — API Server** | `npm run dev:server` | `4000` | Dedicated Express 5 API (`apps/server`) |
| **3 — Archive Worker** | `npm run dev:worker` | `4100` | Durable PostgreSQL queue worker (`apps/worker`) |

All three services bind separate ports (`3000`, `4000`, `4100`) and can run simultaneously without port conflicts.

---

## Database & Migrations (Optional for Local UI, Required for Neon Staging Testing)
1. Copy the environment templates (never commit `.env` or `.env.local`):
   - Root web app: `.env.example` -> `.env.local`
   - Express API: `apps/server/.env.example` -> `apps/server/.env`
   - Worker: `apps/worker/.env.example` -> `apps/worker/.env`
   - Database CLI: `packages/database/.env.example` -> `packages/database/.env`
2. Set `DATABASE_URL` (pooled Neon URL) and `DATABASE_URL_UNPOOLED` (direct Neon URL) pointing ONLY to the **`NOVARA-DEV` `staging` branch (`br-hidden-paper-bse67fnm`)** — never `production`.
3. Apply Drizzle migrations (`0000`–`0002`) and inspect `.novara-data` dry-run safely:
   ```powershell
   npm run db:migrate
   npm run db:import-local -- --dry-run --legacy-owner=spectar
   ```
   *(Do not run `npm run db:import-local` without `--dry-run` unless explicitly approved.)*

---

## Object Storage Status (Deferred in Free-First Staging)
- `STORAGE_PROVIDER=disabled` keeps cloud storage turned off cleanly without requiring Cloudflare R2 or billing credentials.
- When storage is disabled/unconfigured, presign endpoints return `HTTP 503` without fabricating uploads, while local/offline personal archives in IndexedDB and in-browser EPUB generation continue working normally.
- Optional future S3-compatible configuration works when `STORAGE_PROVIDER` (`s3`/`b2`/`r2`), `STORAGE_BUCKET`, `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY_ID`, and `STORAGE_SECRET_ACCESS_KEY` are supplied.

---

## Verification & Quality Commands
```powershell
npm run typecheck:all   # Typecheck all workspace packages + Next.js app
npm run lint            # ESLint across codebase
npm run test:phase2     # Embedded PostgreSQL + worker + SigV4 storage integration tests
npm run test:phase3     # Embedded PostgreSQL full feature parity integration tests
npm run build           # Next.js production build
```

---

## Health-Check URLs
- Next.js Web UI & BFF health: `http://localhost:3000` and `http://localhost:3000/api/health`
- Express API Liveness: `http://localhost:4000/health`
- Express API Readiness (Neon DB + storage state): `http://localhost:4000/ready`
- Local Worker Health: `http://localhost:4100/health`

---

## Common Startup Issues
1. **Windows symlink `EPERM` during `npm install`**: On Windows without Developer Mode enabled, npm may warn/fail symlinking workspace bins inside `node_modules/@novara/*`. All TypeScript compilation and `tsx` runners resolve `@novara/*` via `tsconfig.base.json` `paths` cleanly regardless, and Linux CI/Docker handles symlinks natively.
2. **Stale `.next` after `npm run build`**: Stop `npm run dev` before running `npm run build`, then restart `npm run dev` so chunk hashes stay synchronized.
3. **`503` on `http://localhost:4000/ready`**: Expected until `DATABASE_URL` points to a reachable Neon PostgreSQL instance (`storage.configured: false` alone does NOT fail `/ready`).
