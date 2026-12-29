# NOVARA — Phase 2 Data Migration Guide

> **Safety Rule**: Never run `--apply` against Production until `--dry-run`, backup creation, development Neon verification, record reconciliation, and explicit user cutover approval are completed. Do **not** delete `.novara-data/`.

## 1. Local Data Stores Covered
1. `.novara-data/account-store.json` → `users`, `user_preferences`, `notification_preferences`, `reading_goals`, `notifications`, `library_entries`, `collections`, `collection_novels`, `reviews`, `user_achievements`, `reading_history`
2. `.novara-data/shared-catalog.json` → `novels`, `novel_sources`, `rights_declarations`, `shared_chapter_index` *(metadata & SHA-256 hashes only)*, `archive_contributions`, `source_scan_history`, `novel_follows`
3. `.novara-data/archive-jobs.json` → `private_archives`, `private_archive_chapters` *(private HTML kept owner-only)*, `archive_jobs` *(active dedupe safe)*
4. `.novara-data/publishing-store.json` → `novels`, `published_chapters`, `rights_declarations`, `moderation_reports`
5. `.novara-data/source-health.json` → `source_health`

## 2. Commands

```powershell
# 1. Inspect inventory & validate foreign keys WITHOUT writing to PostgreSQL (default safe mode)
npm run db:import-local -- --dry-run --legacy-owner spectar

# 2. Apply idempotently against a DEVELOPMENT Neon branch (creates .novara-data/backups/<ts>/ automatically)
$env:DATABASE_URL_UNPOOLED = "postgresql://...development-branch..."
npm run db:migrate
npm run db:import-local -- --apply --backup --legacy-owner spectar

# 3. Re-run to verify 0 duplicates and matching counts (idempotency check)
npm run db:import-local -- --apply --legacy-owner spectar
```

## 3. Reconciliation Procedure
The importer prints a **Before / After Inventory Table** inside a single PostgreSQL transaction:
- Source JSON counts vs Postgres target counts before and after commit.
- Confirms `private_archive_chapters` matches private job chapter counts (`100` for the WuxiaBox novel) while `shared_chapter_index` stores **only** chapter numbers, titles, URLs, word counts, and SHA-256 hashes (zero HTML bodies).
- Confirms `users` preserves `spectar`'s `scrypt` `password_hash` and `password_salt` without printing any credential material.
- Legacy jobs with `ownerUserId = null` require `--legacy-owner <username>` unless the account store has exactly one user and `--allow-single-owner` / explicit confirmation is given.

## 4. Rollback & Recovery
1. **Transaction Rollback**: Any constraint or validation failure during `--apply` aborts the entire PostgreSQL transaction automatically (`ROLLBACK`), leaving zero partial rows.
2. **Pre-Cutover Branching (Neon)**: Create a Neon development/staging copy branch before running `--apply`. If reconciliation fails, discard or reset that branch while production Neon and `.novara-data/` remain untouched.
3. **File Backups**: `--backup` saves verbatim snapshots under `.novara-data/backups/<timestamp>/` before writing. Originals in `.novara-data/` are never deleted or renamed.

## 5. Production Cutover Gates (All Must Pass First)
1. Drizzle migrations (`0000`, `0001`) applied cleanly to Staging/Development Neon branch.
2. `--dry-run` reports zero validation errors.
3. `--apply` succeeds twice consecutively (second run inserts `0` duplicate rows).
4. Reconciliation confirms `100` private chapters + `1` discovery listing (`external_discovery`) + `spectar` login verified.
5. Explicit user approval recorded before pointing `DATABASE_URL` in production to Neon.
