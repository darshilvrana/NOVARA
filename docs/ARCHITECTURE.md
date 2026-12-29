# NOVARA Production Architecture

NOVARA uses a single npm-workspaces monorepo targeting **Vercel (Web)**, **Render (API + Background Worker)**, **Neon PostgreSQL (Primary Database)**, and **S3/R2 Object Storage (Binary Files)**.

## Repository Layout

```text
/                       → Web application (Next.js 16 App Router, React 19, Vercel root = ".")
├── apps/
│   ├── server/         → Express 5 + TypeScript backend API (Render Web Service)
│   └── worker/         → Durable PostgreSQL queue worker (Render Background Worker)
├── packages/
│   ├── config/         → Typed env loaders, Neon URL helpers, secret redaction
│   ├── shared/         → Shared domain types, canonical identity helpers, JSON logger
│   ├── validation/     → Shared Zod v4 request/data schemas
│   └── database/       → Drizzle ORM schema, Neon pooled/direct clients, SQL migrations
├── .github/workflows/  → GitHub Actions CI (typecheck all workspaces, lint, web build)
├── render.yaml         → Render Blueprint for novara-api + novara-worker
├── vercel.json         → Vercel Next.js build & security headers
└── docs/               → Architecture & Cloud Deployment runbooks
```

> **Note on `apps/web`**: The existing Next.js 16 application remains at the repository root (`.`) rather than being forcibly moved into `apps/web`, preserving all working routes, imports, `.novara-data/` local state, and Vercel compatibility without risky refactoring.

## Service Responsibilities

| Layer | Responsibility | Does NOT Do |
|---|---|---|
| **Web (Next.js on Vercel)** | SSR/ISR UI, Reader, Archiver UI, Creator Studio, lightweight BFF routes | Long-running scraping, persistent browser sessions, holding DB credentials in client bundles |
| **API (`apps/server` on Render)** | Validated REST API (`/api/v1/*`), CORS/CSRF enforcement, job submission (`202 Accepted`), rights checks, storage presign validation | Running scraping loops inline inside HTTP handlers |
| **Worker (`apps/worker` on Render)** | Atomic `FOR UPDATE SKIP LOCKED` job claims, stale lock recovery, incremental chapter archiving, fingerprint-only shared index sync, graceful `SIGTERM` shutdown | Serving public frontend pages |
| **Database (Neon PostgreSQL)** | Single relational source of truth (pooled runtime URL + direct migration URL) | Storing raw EPUB, cover, or manuscript binary blobs |
| **Object Storage (R2 / S3 / B2)** | Private EPUBs, covers, banners, manuscripts, backups via presigned URLs | Exposing private user archives publicly |

## Local vs Cloud Persistence Status

- **Local Development (current host)**: The root Next.js app continues operating smoothly with `.novara-data/*.json` + Dexie IndexedDB so no local features break without cloud credentials.
- **Cloud Production (ready to connect)**: `packages/database`, `apps/server`, and `apps/worker` target Neon PostgreSQL directly using Drizzle ORM and `FOR UPDATE SKIP LOCKED` durable queues.
