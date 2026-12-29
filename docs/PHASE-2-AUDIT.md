# NOVARA — Phase 2 Architecture & Repository Audit

## 1. Current Repository State
- **Git status**: Not initialized as a Git repository yet (`.git` absent); `.gitignore` ignores `.novara-data/`, `.next/`, and `.env*` (preserving `.env.example` templates).
- **Local database/container tools**: No local PostgreSQL (`psql`), `docker`, or cloud credentials (`DATABASE_URL`, Neon, Render, Vercel, R2) are present in the environment. Disposable real-PostgreSQL verification is provided locally via `@electric-sql/pglite` (embedded PostgreSQL engine).
- **Workspace manager**: `npm` (`11.19.1`) workspaces configured cleanly via root `package.json` and `tsconfig.base.json` (`paths` mapping `@novara/*` across `apps/*` and `packages/*` without requiring Windows OS symlinks).

## 2. Existing Data Sources & Inventory
| Store | Location | Current Real Contents | Ownership & Privacy |
|---|---|---|---|
| Local Accounts & User Data | `.novara-data/account-store.json` | 1 user (`spectar`), 1 active session, 1 notification, 1 reading goals record, 0 library/history/collections/reviews | Private PII & hashed `scrypt` credentials; SHA-256 session hashes |
| Local Durable Queue | `.novara-data/archive-jobs.json` | 1 completed WuxiaBox job (`913b26bc-7b06-41ff-baa7-25e355dd9627`), 100 chapters with sanitized HTML (`ownerUserId: undefined` legacy pre-auth record) | Strictly private (chapter HTML must never leave owner scope) |
| Shared Public Catalog | `.novara-data/shared-catalog.json` | 1 `external_discovery` novel (`I broke the dimensional barrier in Lord of Mysteries`), 100 fingerprint-only `chapterIndex` entries, 1 user follow (`spectar`) | Metadata + links + SHA-256 hashes only; 0 raw text |
| Source Adapter Health | `.novara-data/source-health.json` | `wuxiabox` (`healthy`, 102 attempts / 0 failures), `wtrlab` (`blocked`, 2 attempts / 2 failures) | Operational diagnostics only |
| Community Publishing | `.novara-data/publishing-store.json` | 0 works, 0 chapters, 0 reports | Author-owned + rights-declared |
| Static Editorial Catalog | `src/lib/data/novels.ts` + `chapter-content.ts` | 12 built-in NOVARA catalog novels + sample chapters | In-memory TypeScript constants (not yet seeded in Postgres) |
| Client Browser Offline Archive | IndexedDB (`NovaraArchiveDB` via Dexie) | User's browser-local archived novels/chapters/EPUB exports/history | Strictly browser-local per user; never auto-uploaded |

## 3. Critical Integration Gaps Identified in Audit

### A. Dual Persistence / Split-Brain Authentication
- **Issue**: Next.js API routes (`src/app/api/account/*`, `catalog/*`, `publish/*`, `archive/*`) read/write `.novara-data/*.json`, whereas `apps/server` and `apps/worker` read/write PostgreSQL (`packages/database`). Users registered locally in `.novara-data/account-store.json` do not exist in Neon/PostgreSQL, and `apps/server` lacked login/register/logout/library/notifications/preferences/progress/reviews/collections endpoints.
- **Resolution**:
  - Establish one PostgreSQL relational source of truth when `DATABASE_URL` is configured (with safe local JSON fallback when `DATABASE_URL` is absent for credential-free UI work).
  - Unify `scrypt` password hashing, SHA-256 `HttpOnly` `novara_session` cookies, CORS/Origin CSRF guards, and authorization across Next.js same-origin `/api/*` and `apps/server` `/api/v1/*`.
  - Keep browser requests **same-origin** via Next.js (`vercel.app` and `onrender.com` cannot share `SameSite=Lax` cookies cross-site). When `NEXT_PUBLIC_API_BASE_URL` / `NOVARA_API_INTERNAL_URL` points to Render, Next.js acts as the authenticated BFF/DB peer sharing Neon `users` and `user_sessions`.

### B. Schema Alignment Gaps in `0000_zippy_chat.sql`
Inspecting actual data revealed four schema additions needed before migrating `.novara-data`:
1. **`source_health` table**: Missing in `0000_zippy_chat.sql` — required so both API and Render worker share live adapter health metrics.
2. **`users` visual metadata**: Missing `avatar_color` (`text`) and `banner_gradient` (`jsonb`) from `account-store.json`.
3. **`notification_category` enum compatibility**: Local JSON uses `"announcement"` while Postgres enum defines `"platform"` — cleanly mapped in repository + migration scripts.
4. **Legacy null `ownerUserId` on `archive-jobs.json`**: Postgres requires `owner_user_id NOT NULL` on `archive_jobs`. The migrator must require explicit `--legacy-owner <username>` resolution (never guessing silently if >1 user exists).
5. **Static catalog seeding**: The 12 static NOVARA novels (`src/lib/data/novels.ts`) must be seeded idempotently into Postgres `novels` + `published_chapters` so foreign keys from `library_entries`, `reading_progress`, `reviews`, and `collections` always resolve cleanly.

### C. Incomplete Object Storage (R2 / S3)
- `apps/server` previously returned `501 PRESIGN_SIGNER_REQUIRED` on `/api/v1/storage/presign` and had no presigned download, completion verification, deletion, or ownership isolation.
- **Resolution**: Add a dedicated object storage module (`packages/storage` / `apps/server` integration using `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`) implementing S3/R2 SigV4 presigned PUT upload URLs, short-lived presigned GET download URLs, strict MIME/byte/filename validation, Neon `stored_objects` persistence, safe soft-delete/cleanup, and honest `503` when R2 credentials are unset.

### D. Worker Logic Duplication & Simplified Extraction
- `apps/worker/src/index.ts` used a stripped-down regex fetcher instead of sharing NOVARA's full DNS-resolving SSRF guard, redirect hop validation, Cheerio site adapters (`wuxiabox`, `fanmtl`, `wtrlab`, `generic`), Cheerio allowlist cleaner (`cleanChapterHtml`), exponential backoff + jitter, permanent vs transient error classification, `source_health` updates, and dead-letter handling.
- **Resolution**: Consolidate adapter + cleaner + SSRF engine cleanly so `apps/worker` and the Next.js fallback share identical security and extraction rules.

### E. Missing Root Dev Scripts
- Root `package.json` used `api:dev` / `worker:dev` instead of `npm run dev:server` and `npm run dev:worker`. Add both scripts for clean multi-terminal local execution (`3000`, `4000`, `4100`).

## 4. Implementation Order
1. **Phase B**: Upgrade Drizzle schema (`0001` migration) + validate all tables, indexes, constraints, and transactional flows on embedded PostgreSQL.
2. **Phase C**: Implement dry-run + idempotent `.novara-data` & static-catalog migrator (`packages/database/src/migrate-local.ts`) + `docs/PHASE-2-DATA-MIGRATION.md`.
3. **Phase D + F + G**: Unify auth/sessions/CSRF, finish Cloudflare R2 / S3 presigned storage boundary, and upgrade `apps/worker` to production scraping + retries + health tracking.
4. **Phase E + H + I + J**: Connect Next.js runtime/API layer seamlessly when `DATABASE_URL` is configured, add `dev:server`/`dev:worker` scripts and `docs/LOCAL-DEVELOPMENT.md`, and run full verification (`Phase K`) across real PostgreSQL concurrency, migrations, auth, storage, rights gates, TypeScript, ESLint, and Next.js build.
