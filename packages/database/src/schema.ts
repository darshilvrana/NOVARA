import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  bigint,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* ── Enums ─────────────────────────────────────────────────────────────── */

export const userRoleEnum = pgEnum("user_role", ["reader", "author", "moderator", "admin"]);
export const catalogKindEnum = pgEnum("catalog_kind", [
  "original",
  "authorized_import",
  "external_discovery",
]);
export const rightsStatusEnum = pgEnum("rights_status", [
  "original_owner",
  "authorized_license",
  "metadata_only",
]);
export const workflowStatusEnum = pgEnum("workflow_status", ["draft", "published", "archived"]);
export const chapterStatusEnum = pgEnum("chapter_status", ["draft", "scheduled", "published"]);
export const archiveModeEnum = pgEnum("archive_mode", [
  "full",
  "range",
  "latest",
  "missing",
  "update",
  "metadata_only",
]);
export const archiveDestinationEnum = pgEnum("archive_destination", [
  "library",
  "private_archive",
  "local",
  "epub",
]);
export const archiveJobStatusEnum = pgEnum("archive_job_status", [
  "pending",
  "running",
  "paused",
  "completed",
  "completed_with_errors",
  "cancelled",
  "failed",
]);
export const storageObjectKindEnum = pgEnum("storage_object_kind", [
  "epub",
  "cover",
  "manuscript",
  "avatar",
  "banner",
  "backup",
]);
export const libraryStatusEnum = pgEnum("library_status", [
  "reading",
  "plan_to_read",
  "completed",
  "on_hold",
  "dropped",
  "archived",
]);
export const notificationCategoryEnum = pgEnum("notification_category", [
  "novel_update",
  "reading",
  "community",
  "account",
  "platform",
]);
export const reportStatusEnum = pgEnum("report_status", [
  "open",
  "under_review",
  "resolved",
  "dismissed",
]);

/* ── Users, Profiles & Sessions ────────────────────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    passwordSalt: text("password_salt").notNull(),
    role: userRoleEnum("role").notNull().default("reader"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    bio: text("bio").notNull().default(""),
    avatarColor: text("avatar_color").notNull().default("#8b5cf6"),
    avatarObjectId: uuid("avatar_object_id"),
    bannerObjectId: uuid("banner_object_id"),
    avatarUrl: text("avatar_url"),
    bannerUrl: text("banner_url"),
    bannerGradient: jsonb("banner_gradient").$type<[string, string]>().notNull().default(["#312e81", "#0e7490"]),
    favoriteGenres: jsonb("favorite_genres").$type<string[]>().notNull().default([]),
    isPublicProfile: boolean("is_public_profile").notNull().default(true),
    isPublicActivity: boolean("is_public_activity").notNull().default(true),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email),
    uniqueIndex("users_username_uq").on(t.username),
  ]
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    userAgent: text("user_agent").notNull().default(""),
    deviceLabel: text("device_label").notNull().default("Unknown Device"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("user_sessions_token_hash_uq").on(t.tokenHash),
    index("user_sessions_user_idx").on(t.userId),
    index("user_sessions_expires_idx").on(t.expiresAt),
  ]
);

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("dark"),
  accentColor: text("accent_color").notNull().default("cyan"),
  density: text("density").notNull().default("comfortable"),
  language: text("language").notNull().default("en"),
  reducedMotion: boolean("reduced_motion").notNull().default(false),
  highContrast: boolean("high_contrast").notNull().default(false),
  fontScale: integer("font_scale").notNull().default(100), // percentage (100 = 1.0x)
  readerSettings: jsonb("reader_settings").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  masterEnabled: boolean("master_enabled").notNull().default(true),
  novelUpdates: boolean("novel_updates").notNull().default(true),
  readingReminders: boolean("reading_reminders").notNull().default(true),
  community: boolean("community").notNull().default(true),
  accountSecurity: boolean("account_security").notNull().default(true),
  platformAnnouncements: boolean("platform_announcements").notNull().default(true),
  emailEnabled: boolean("email_enabled").notNull().default(false),
  pushEnabled: boolean("push_enabled").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ── Object Storage Metadata (NO binary blobs in Postgres) ─────────────── */

export const storedObjects = pgTable(
  "stored_objects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // r2 | s3 | b2
    bucket: text("bucket").notNull(),
    objectKey: text("object_key").notNull(),
    kind: storageObjectKindEnum("kind").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    checksumSha256: text("checksum_sha256"),
    isPrivate: boolean("is_private").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("stored_objects_bucket_key_uq").on(t.bucket, t.objectKey),
    index("stored_objects_owner_idx").on(t.ownerUserId, t.kind),
  ]
);

/* ── Hybrid Public Novel Catalog & Shared Archive Intelligence ─────────── */

export const novels = pgTable(
  "novels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    kind: catalogKindEnum("kind").notNull().default("external_discovery"),
    workflowStatus: workflowStatusEnum("workflow_status").notNull().default("published"),
    title: text("title").notNull(),
    normalizedTitle: text("normalized_title").notNull(),
    author: text("author").notNull().default("Unknown Author"),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    description: text("description").notNull().default(""),
    coverObjectId: uuid("cover_object_id").references(() => storedObjects.id, {
      onDelete: "set null",
    }),
    coverUrl: text("cover_url").notNull().default(""),
    genres: jsonb("genres").$type<string[]>().notNull().default([]),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    contentWarnings: jsonb("content_warnings").$type<string[]>().notNull().default([]),
    language: text("language").notNull().default("Unknown"),
    publicationStatus: text("publication_status").notNull().default("Unknown"),
    incompleteMetadata: boolean("incomplete_metadata").notNull().default(false),
    isEditorial: boolean("is_editorial").notNull().default(false),
    popularityRank: integer("popularity_rank"),
    editorialMeta: jsonb("editorial_meta").$type<Record<string, unknown>>(),
    totalIndexedChapters: integer("total_indexed_chapters").notNull().default(0),
    latestChapterNumber: integer("latest_chapter_number").notNull().default(0),
    latestChapterTitle: text("latest_chapter_title"),
    discoveryCount: integer("discovery_count").notNull().default(1),
    followCount: integer("follow_count").notNull().default(0),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("novels_slug_uq").on(t.slug),
    index("novels_kind_status_idx").on(t.kind, t.workflowStatus),
    index("novels_normalized_title_idx").on(t.normalizedTitle),
    index("novels_owner_idx").on(t.ownerUserId),
  ]
);

export const novelSources = pgTable(
  "novel_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    adapterId: text("adapter_id").notNull(),
    adapterName: text("adapter_name").notNull(),
    sourceUrl: text("source_url").notNull(),
    canonicalUrl: text("canonical_url").notNull(),
    aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
    sourceNovelId: text("source_novel_id"),
    available: boolean("available").notNull().default(true),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("novel_sources_canonical_uq").on(t.adapterId, t.canonicalUrl),
    index("novel_sources_novel_idx").on(t.novelId),
    index("novel_sources_external_id_idx").on(t.sourceNovelId),
  ]
);

export const rightsDeclarations = pgTable(
  "rights_declarations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    status: rightsStatusEnum("status").notNull().default("metadata_only"),
    declarationText: text("declaration_text").notNull(),
    sourceAttribution: text("source_attribution").notNull().default(""),
    declaredByUserId: uuid("declared_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    verifiedByAdmin: boolean("verified_by_admin").notNull().default(false),
    verifiedByUserId: uuid("verified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("rights_declarations_novel_idx").on(t.novelId)]
);

/* ── Community Published Chapters (ONLY original / authorized_import) ───── */

export const publishedChapters = pgTable(
  "published_chapters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    contentHash: text("content_hash").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    status: chapterStatusEnum("status").notNull().default("draft"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    revisionCount: integer("revision_count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("published_chapters_novel_number_uq").on(t.novelId, t.number),
    index("published_chapters_status_idx").on(t.novelId, t.status),
  ]
);

export const chapterRevisions = pgTable(
  "chapter_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => publishedChapters.id, { onDelete: "cascade" }),
    revisionNumber: integer("revision_number").notNull(),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    contentHash: text("content_hash").notNull(),
    editedByUserId: uuid("edited_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("chapter_revisions_ch_rev_uq").on(t.chapterId, t.revisionNumber)]
);

/* ── Shared Chapter Index (Metadata & Fingerprints ONLY — zero raw text) ── */

export const sharedChapterIndex = pgTable(
  "shared_chapter_index",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    adapterId: text("adapter_id").notNull(),
    chapterNumber: integer("chapter_number").notNull(),
    chapterIndex: integer("chapter_index").notNull(),
    title: text("title").notNull(),
    sourceUrl: text("source_url").notNull(),
    canonicalKey: text("canonical_key").notNull(),
    fingerprintSha256: text("fingerprint_sha256"),
    wordCount: integer("word_count"),
    available: boolean("available").notNull().default(true),
    hasAuthorizedContent: boolean("has_authorized_content").notNull().default(false),
    discoveredAt: timestamp("discovered_at", { withTimezone: true }).defaultNow().notNull(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("shared_ch_idx_novel_url_uq").on(t.novelId, t.sourceUrl),
    index("shared_ch_idx_novel_num_idx").on(t.novelId, t.chapterNumber),
  ]
);

export const archiveContributions = pgTable(
  "archive_contributions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    contributorUserId: uuid("contributor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    adapterId: text("adapter_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    chaptersIndexed: integer("chapters_indexed").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("archive_contributions_novel_idx").on(t.novelId)]
);

export const sourceScanHistory = pgTable(
  "source_scan_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    novelId: uuid("novel_id").references(() => novels.id, { onDelete: "set null" }),
    adapterId: text("adapter_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    chaptersFound: integer("chapters_found").notNull().default(0),
    newChapters: integer("new_chapters").notNull().default(0),
    missingDetected: integer("missing_detected").notNull().default(0),
    status: text("status").notNull().default("ok"), // ok | blocked | error
    error: text("error"),
    scannedAt: timestamp("scanned_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("source_scan_history_novel_idx").on(t.novelId, t.scannedAt)]
);

/* ── Private Personal Archives (Strictly owner-isolated) ────────────────── */

export const privateArchives = pgTable(
  "private_archives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id").references(() => novels.id, { onDelete: "set null" }),
    sourceUrl: text("source_url").notNull(),
    adapterId: text("adapter_id").notNull(),
    title: text("title").notNull(),
    author: text("author").notNull().default("Unknown Author"),
    coverUrl: text("cover_url").notNull().default(""),
    latestEpubObjectId: uuid("latest_epub_object_id").references(() => storedObjects.id, {
      onDelete: "set null",
    }),
    chapterCount: integer("chapter_count").notNull().default(0),
    totalWordCount: integer("total_word_count").notNull().default(0),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("private_archives_owner_source_uq").on(t.ownerUserId, t.sourceUrl),
    index("private_archives_owner_idx").on(t.ownerUserId),
  ]
);

export const privateArchiveChapters = pgTable(
  "private_archive_chapters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    archiveId: uuid("archive_id")
      .notNull()
      .references(() => privateArchives.id, { onDelete: "cascade" }),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    title: text("title").notNull(),
    sourceUrl: text("source_url").notNull(),
    contentHtml: text("content_html").notNull(),
    contentHash: text("content_hash").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("private_archive_ch_archive_num_uq").on(t.archiveId, t.chapterNumber),
    index("private_archive_ch_owner_idx").on(t.ownerUserId),
  ]
);

/* ── Durable PostgreSQL Job Queue (Consumed by apps/worker) ────────────── */

export const archiveJobs = pgTable(
  "archive_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    privateArchiveId: uuid("private_archive_id").references(() => privateArchives.id, {
      onDelete: "set null",
    }),
    sharedNovelId: uuid("shared_novel_id").references(() => novels.id, { onDelete: "set null" }),
    sourceUrl: text("source_url").notNull(),
    adapterId: text("adapter_id").notNull(),
    archiveMode: archiveModeEnum("archive_mode").notNull().default("range"),
    destination: archiveDestinationEnum("destination").notNull().default("private_archive"),
    status: archiveJobStatusEnum("status").notNull().default("pending"),
    novelInfo: jsonb("novel_info").$type<Record<string, unknown>>().notNull(),
    chaptersPlan: jsonb("chapters_plan")
      .$type<{ index: number; number: number; title: string; url: string }[]>()
      .notNull()
      .default([]),
    options: jsonb("options")
      .$type<{ concurrency: number; delayMinMs: number; delayMaxMs: number; maxRetries: number }>()
      .notNull(),
    totalChapters: integer("total_chapters").notNull().default(0),
    completedChapters: integer("completed_chapters").notNull().default(0),
    skippedChapters: integer("skipped_chapters").notNull().default(0),
    failedChapters: integer("failed_chapters").notNull().default(0),
    cancelRequested: boolean("cancel_requested").notNull().default(false),
    attemptCount: integer("attempt_count").notNull().default(0),
    lockedBy: text("locked_by"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).defaultNow().notNull(),
    lastError: text("last_error"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("archive_jobs_claim_idx").on(t.status, t.nextRunAt, t.createdAt),
    index("archive_jobs_owner_idx").on(t.ownerUserId, t.createdAt),
    // Prevent duplicate concurrent active jobs for the same user + novel URL
    uniqueIndex("archive_jobs_active_dedupe_uq")
      .on(t.ownerUserId, t.sourceUrl)
      .where(sql`${t.status} IN ('pending', 'running', 'paused')`),
  ]
);

export const archiveJobAttempts = pgTable(
  "archive_job_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => archiveJobs.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    chapterUrl: text("chapter_url").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    status: text("status").notNull(), // ok | skipped | failed | blocked
    httpStatus: integer("http_status"),
    wordCount: integer("word_count"),
    contentHash: text("content_hash"),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("archive_job_attempts_job_idx").on(t.jobId, t.chapterNumber)]
);

/* ── User Library, Reader Progress, Collections, Reviews & Social ───────── */

export const libraryEntries = pgTable(
  "library_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    status: libraryStatusEnum("status").notNull().default("plan_to_read"),
    isFavorite: boolean("is_favorite").notNull().default(false),
    priority: integer("priority").notNull().default(0),
    personalNotes: text("personal_notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("library_entries_user_novel_uq").on(t.userId, t.novelId),
    index("library_entries_user_status_idx").on(t.userId, t.status),
  ]
);

export const readingProgress = pgTable(
  "reading_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    lastChapterNumber: integer("last_chapter_number").notNull(),
    scrollPercent: integer("scroll_percent").notNull().default(0),
    totalDurationSeconds: integer("total_duration_seconds").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.novelId] })]
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("bookmarks_user_novel_idx").on(t.userId, t.novelId)]
);

export const readingSessions = pgTable(
  "reading_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("reading_sessions_user_time_idx").on(t.userId, t.recordedAt)]
);

export const collections = pgTable(
  "collections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    isPublic: boolean("is_public").notNull().default(false),
    coverGradient: jsonb("cover_gradient").$type<[string, string]>().notNull().default(["#7c3aed", "#22d3ee"]),
    coverObjectId: uuid("cover_object_id").references(() => storedObjects.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("collections_owner_slug_uq").on(t.ownerUserId, t.slug),
    index("collections_public_idx").on(t.isPublic),
  ]
);

export const collectionNovels = pgTable(
  "collection_novels",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.novelId] })]
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    hasSpoilers: boolean("has_spoilers").notNull().default(false),
    helpfulCount: integer("helpful_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("reviews_user_novel_uq").on(t.userId, t.novelId),
    index("reviews_novel_idx").on(t.novelId),
  ]
);

export const reviewReactions = pgTable(
  "review_reactions",
  {
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull().default("helpful"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })]
);

export const novelFollows = pgTable(
  "novel_follows",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.novelId] }),
    index("novel_follows_novel_idx").on(t.novelId),
  ]
);

/* ── Goals, Achievements, Notifications, Moderation & Audit ─────────────── */

export const readingGoals = pgTable("reading_goals", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  dailyChapters: integer("daily_chapters").notNull().default(3),
  weeklyChapters: integer("weekly_chapters").notNull().default(20),
  monthlyChapters: integer("monthly_chapters").notNull().default(80),
  yearlyNovels: integer("yearly_novels").notNull().default(12),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const achievements = pgTable("achievements", {
  key: text("key").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  threshold: integer("threshold").notNull().default(1),
});

export const userAchievements = pgTable(
  "user_achievements",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementKey: text("achievement_key")
      .notNull()
      .references(() => achievements.key, { onDelete: "cascade" }),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementKey] })]
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: notificationCategoryEnum("category").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    href: text("href"),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notifications_user_dedupe_uq").on(t.userId, t.dedupeKey),
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
  ]
);

export const moderationReports = pgTable(
  "moderation_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterUserId: uuid("reporter_user_id").references(() => users.id, { onDelete: "set null" }),
    targetType: text("target_type").notNull(), // novel | chapter | review | user
    targetId: uuid("target_id").notNull(),
    reason: text("reason").notNull(),
    details: text("details").notNull(),
    status: reportStatusEnum("status").notNull().default("open"),
    resolutionNote: text("resolution_note"),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("moderation_reports_status_idx").on(t.status, t.createdAt)]
);

export const sourceHealth = pgTable("source_health", {
  adapterId: text("adapter_id").primaryKey(),
  status: text("status").notNull().default("untested"), // untested | healthy | degraded | blocked
  lastMetadataOkAt: timestamp("last_metadata_ok_at", { withTimezone: true }),
  lastChapterOkAt: timestamp("last_chapter_ok_at", { withTimezone: true }),
  lastContentOkAt: timestamp("last_content_ok_at", { withTimezone: true }),
  lastError: text("last_error"),
  lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
  totalAttempts: integer("total_attempts").notNull().default(0),
  totalFailures: integer("total_failures").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const readingHistory = pgTable(
  "reading_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    novelId: uuid("novel_id")
      .notNull()
      .references(() => novels.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    chapterTitle: text("chapter_title").notNull(),
    progressPct: integer("progress_pct").notNull().default(100),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    readAt: timestamp("read_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("reading_history_user_read_at_idx").on(t.userId, t.readAt)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
    index("audit_logs_actor_idx").on(t.actorUserId, t.createdAt),
  ]
);
