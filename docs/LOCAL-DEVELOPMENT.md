# NOVARA — Local Development Guide

## Prerequisites
- **Node.js**: `v22+` or `v24+` (tested on `v24.22.0`)
- **npm**: `10+` or `11+` (tested on `11.19.1`)
- **No cloud credentials are required** for local UI development — when `DATABASE_URL` is blank, the Next.js app falls back to `.novara-data/*.json` locally and keeps offline archives in IndexedDB.

---

## Install & Run Locally (Three-Terminal Setup)

| Terminal | Command | Port | Purpose |
|---|---|---|---|
| **1 — Web (Next.js)** | `npm run dev` | `3000` | Frontend UI, Reader, Archiver UI, Same-origin BFF (`/api/*`) |
| **2 — API Server** | `npm run dev:server` | `4000` | Dedicated Express 5 API (`apps/server`) |
| **3 — Archive Worker** | `npm run dev:worker` | `4100` | Durable PostgreSQL queue worker (`apps/worker`) |

All three services bind separate ports (`3000`, `4000`, `4100`) and run simultaneously without port conflicts.

---

## Environment Files & Neon Branch Isolation
- **`.env.example`** (tracked, credential-free): template for the official Neon `production` branch.
- **`.env.local`** (Git-ignored): local development & official Neon `production` branch testing (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct).
- **`.env.backup`** (Git-ignored, optional): reserved solely for the untouched migrated Neon backup/recovery branch — never overwrite or mix with `.env.local`.

### Deterministic Database Commands
These scripts explicitly load their target env file before importing database modules and reset ambient `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `DIRECT_URL` shell variables:

```powershell
# Official Neon production branch (reads ONLY .env.local)
npm run db:verify          # Read-only preflight inspection
npm run db:migrate         # Forward-only Drizzle migrations (requires direct DATABASE_URL_UNPOOLED)

# Untouched migrated backup/recovery branch (reads ONLY .env.backup)
npm run db:verify:backup   # Read-only preflight inspection
npm run db:migrate:backup  # Explicit migration target for backup branch only
```

*(Never run `npm run db:import-local` without explicit approval; `.novara-data/` must remain preserved.)*

---

## Object Storage Status (Disabled)
- `STORAGE_PROVIDER=disabled` keeps cloud storage turned off cleanly (Cloudflare R2 is not used).
- Storage presign endpoints return `HTTP 503` honestly without fabricating uploads, while local/offline personal archives in IndexedDB and in-browser EPUB generation continue working normally.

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
- Express API Readiness: `http://localhost:4000/ready`
- Local Worker Health: `http://localhost:4100/health`
