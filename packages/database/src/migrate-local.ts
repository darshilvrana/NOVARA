import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { count, eq } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { normalizeNovelUrlForIdentity, normalizeTitle } from "@novara/shared";
import { createPooledDb } from "./client";
import * as schema from "./schema";

export interface LocalDataInventory {
  dataDir: string;
  filesFound: string[];
  accounts: {
    users: number;
    usernames: string[];
    sessions: number;
    notifications: number;
    library: number;
    history: number;
    collections: number;
    reviews: number;
    goals: number;
    achievements: number;
  };
  sharedCatalog: {
    novels: number;
    chapterIndexEntries: number;
    follows: number;
    scans: number;
  };
  archiveJobs: {
    jobs: number;
    legacyUnownedJobs: number;
    totalChapters: number;
    completedChaptersWithContent: number;
  };
  publishing: {
    works: number;
    chapters: number;
    reports: number;
  };
  sourceHealth: {
    adapters: number;
  };
}

export interface MigrationReport {
  mode: "dry-run" | "apply";
  inventory: LocalDataInventory;
  backupDir: string | null;
  legacyOwnerUsername: string | null;
  warnings: string[];
  errors: string[];
  beforeCounts: Record<string, number> | null;
  afterCounts: Record<string, number> | null;
  applied: {
    usersInserted: number;
    novelsInserted: number;
    sharedChaptersInserted: number;
    privateArchivesInserted: number;
    privateChaptersInserted: number;
    jobsInserted: number;
    sourceHealthUpserted: number;
    followsInserted: number;
    notificationsInserted: number;
  };
}

interface RawAccountDB {
  users?: {
    id: string;
    email: string;
    emailVerified?: boolean;
    username: string;
    displayName: string;
    bio?: string;
    avatarColor?: string;
    avatarUrl?: string;
    bannerGradient?: [string, string];
    favoriteGenres?: string[];
    profileVisibility?: "public" | "private";
    activityPublic?: boolean;
    passwordHash: string;
    passwordSalt: string;
    preferences?: {
      notifications?: {
        enabled?: boolean;
        novelUpdates?: boolean;
        readingReminders?: boolean;
        community?: boolean;
        account?: boolean;
        announcements?: boolean;
        emailEnabled?: boolean;
      };
      reading?: Record<string, unknown>;
      appearance?: {
        theme?: string;
        density?: string;
        reducedMotion?: boolean;
        highContrast?: boolean;
        fontScale?: number;
        language?: string;
      };
    };
    createdAt?: string;
    updatedAt?: string;
  }[];
  sessions?: { id: string; userId: string; tokenHash: string; userAgent?: string; deviceLabel?: string; createdAt?: string; lastActiveAt?: string; expiresAt: string }[];
  notifications?: { id: string; userId: string; category: string; title: string; description: string; href?: string; read?: boolean; dedupeKey?: string; createdAt?: string }[];
  library?: { userId: string; novelSlug: string; category: string; favorite?: boolean; priority?: string; notes?: string; createdAt?: string; updatedAt?: string }[];
  history?: { userId: string; novelSlug: string; chapterNumber: number; chapterTitle: string; progressPct?: number; durationSec?: number; readAt?: string }[];
  collections?: { id: string; userId: string; slug: string; name: string; description?: string; visibility?: string; novelSlugs?: string[]; createdAt?: string; updatedAt?: string }[];
  reviews?: { id: string; userId: string; novelSlug: string; rating: number; title: string; body: string; hasSpoilers?: boolean; createdAt?: string; updatedAt?: string }[];
  goals?: { userId: string; dailyChapters?: number; weeklyChapters?: number; monthlyChapters?: number; annualNovels?: number; updatedAt?: string }[];
  achievements?: { userId: string; achievementId: string; unlockedAt?: string }[];
}

interface RawCatalogDB {
  novels?: {
    id: string;
    slug: string;
    kind: "original" | "authorized_import" | "external_discovery";
    title: string;
    normalizedTitle?: string;
    author?: string;
    description?: string;
    coverUrl?: string;
    genres?: string[];
    tags?: string[];
    language?: string;
    status?: string;
    incompleteMetadata?: boolean;
    rights?: { status?: string; declarationText?: string; verifiedByAdmin?: boolean; declaredByUserId?: string | null; declaredAt?: string };
    sources?: { adapterId: string; adapterName: string; sourceUrl: string; canonicalUrl?: string; aliases?: string[]; sourceNovelId?: string | null; available?: boolean; lastVerifiedAt?: string; lastError?: string | null }[];
    chapterIndex?: { number: number; index: number; title: string; sourceUrl: string; adapterId: string; canonicalKey?: string; fingerprint?: string | null; wordCount?: number | null; available?: boolean; hasAuthorizedContent?: boolean; discoveredAt?: string; lastVerifiedAt?: string }[];
    contributions?: { contributorUserId?: string; sourceUrl: string; adapterId: string; chaptersIndexed: number; timestamp?: string }[];
    latestChapterNumber?: number;
    latestChapterTitle?: string | null;
    totalIndexedChapters?: number;
    discoveryCount?: number;
    followCount?: number;
    ownerUserId?: string | null;
    createdAt?: string;
    updatedAt?: string;
    lastVerifiedAt?: string;
  }[];
  scans?: { novelId?: string; adapterId: string; sourceUrl: string; chaptersFound?: number; newChapters?: number; missingDetected?: number; status?: string; error?: string | null; scannedAt?: string }[];
  follows?: { userId: string; novelId: string; novelSlug?: string; createdAt?: string }[];
}

interface RawArchiveJob {
  id: string;
  ownerUserId?: string | null;
  sharedNovelId?: string | null;
  archiveMode?: "full" | "range" | "latest" | "missing" | "update" | "metadata_only";
  destination?: "library" | "private_archive" | "local" | "epub";
  sourceUrl: string;
  adapterId: string;
  adapterName?: string;
  novelInfo: { title: string; author?: string; coverUrl?: string; description?: string; genres?: string[]; status?: string };
  status: string;
  chapters: { index: number; number: number; title: string; url: string; status: string; content?: string | null; wordCount?: number; hash?: string; scrapedAt?: string | null; error?: string | null; retries?: number }[];
  options?: { concurrency?: number; delayMinMs?: number; delayMaxMs?: number; maxRetries?: number };
  progress?: { total?: number; completed?: number; skipped?: number; failed?: number };
  createdAt?: string;
  completedAt?: string | null;
  updatedAt?: string;
  error?: string | null;
}

interface RawPublishingDB {
  works?: {
    id: string;
    slug: string;
    ownerUserId: string;
    ownerDisplayName: string;
    kind: "original" | "authorized_import";
    title: string;
    synopsis?: string;
    coverUrl?: string;
    genres?: string[];
    tags?: string[];
    language?: string;
    contentWarnings?: string[];
    publicationStatus?: string;
    workflowStatus?: "draft" | "published" | "archived";
    rightsStatement?: string;
    sourceAttribution?: string;
    createdAt?: string;
    updatedAt?: string;
  }[];
  chapters?: { id: string; workId: string; number: number; title: string; contentHtml: string; wordCount?: number; status?: "draft" | "scheduled" | "published"; scheduledFor?: string | null; revisionCount?: number; publishedAt?: string | null; createdAt?: string; updatedAt?: string }[];
  reports?: { id: string; reporterUserId?: string | null; targetType: string; targetId: string; reason: string; details: string; status?: string; createdAt?: string }[];
}

function readJsonSafe<T>(filePath: string, fallback: T): { exists: boolean; data: T } {
  if (!fs.existsSync(filePath)) return { exists: false, data: fallback };
  const text = fs.readFileSync(filePath, "utf8");
  return { exists: true, data: JSON.parse(text) as T };
}

function validUuidOrDeterministic(raw: string | undefined | null, seed: string): string {
  if (raw && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
    return raw;
  }
  const h = crypto.createHash("sha256").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function mapNotificationCategory(raw: string): "novel_update" | "reading" | "community" | "account" | "platform" {
  if (raw === "announcement" || raw === "platform") return "platform";
  if (raw === "novel_update" || raw === "reading" || raw === "community" || raw === "account") return raw;
  return "platform";
}

function mapJobStatus(raw: string): "pending" | "running" | "paused" | "completed" | "completed_with_errors" | "cancelled" | "failed" {
  if (raw === "completed" || raw === "completed_with_errors" || raw === "cancelled" || raw === "failed" || raw === "paused" || raw === "pending") {
    return raw;
  }
  // Never import an in-flight stale "running" status into Postgres as running
  return "paused";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function snapshotTableCounts(db: PgDatabase<any, typeof schema>): Promise<Record<string, number>> {
  const [
    [u],
    [s],
    [n],
    [sh],
    [pa],
    [pc],
    [aj],
    [nf],
    [nt],
  ] = await Promise.all([
    db.select({ c: count() }).from(schema.users),
    db.select({ c: count() }).from(schema.userSessions),
    db.select({ c: count() }).from(schema.novels),
    db.select({ c: count() }).from(schema.sharedChapterIndex),
    db.select({ c: count() }).from(schema.privateArchives),
    db.select({ c: count() }).from(schema.privateArchiveChapters),
    db.select({ c: count() }).from(schema.archiveJobs),
    db.select({ c: count() }).from(schema.novelFollows),
    db.select({ c: count() }).from(schema.notifications),
  ]);
  return {
    users: Number(u.c),
    sessions: Number(s.c),
    novels: Number(n.c),
    sharedChapterIndex: Number(sh.c),
    privateArchives: Number(pa.c),
    privateArchiveChapters: Number(pc.c),
    archiveJobs: Number(aj.c),
    novelFollows: Number(nf.c),
    notifications: Number(nt.c),
  };
}

export async function runLocalDataMigration(
  options: {
    dataDir: string;
    mode: "dry-run" | "apply";
    backup?: boolean;
    legacyOwnerUsername?: string | null;
    simulateFailureAfterUsers?: boolean;
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbOverride?: PgDatabase<any, typeof schema>
): Promise<MigrationReport> {
  const dataDir = path.resolve(options.dataDir);
  const accFile = readJsonSafe<RawAccountDB>(path.join(dataDir, "account-store.json"), {});
  const catFile = readJsonSafe<RawCatalogDB>(path.join(dataDir, "shared-catalog.json"), {});
  const jobsFile = readJsonSafe<RawArchiveJob[]>(path.join(dataDir, "archive-jobs.json"), []);
  const pubFile = readJsonSafe<RawPublishingDB>(path.join(dataDir, "publishing-store.json"), {});
  const healthFile = readJsonSafe<Record<string, { adapterId: string; status: string; lastMetadataOkAt?: string | null; lastChapterOkAt?: string | null; lastContentOkAt?: string | null; lastError?: string | null; lastErrorAt?: string | null; totalAttempts?: number; totalFailures?: number }>>(
    path.join(dataDir, "source-health.json"),
    {}
  );

  const filesFound = [
    accFile.exists ? "account-store.json" : null,
    catFile.exists ? "shared-catalog.json" : null,
    jobsFile.exists ? "archive-jobs.json" : null,
    pubFile.exists ? "publishing-store.json" : null,
    healthFile.exists ? "source-health.json" : null,
  ].filter(Boolean) as string[];

  const users = accFile.data.users ?? [];
  const jobs = Array.isArray(jobsFile.data) ? jobsFile.data : [];
  const legacyUnowned = jobs.filter((j) => !j.ownerUserId);

  const inventory: LocalDataInventory = {
    dataDir,
    filesFound,
    accounts: {
      users: users.length,
      usernames: users.map((u) => u.username),
      sessions: (accFile.data.sessions ?? []).length,
      notifications: (accFile.data.notifications ?? []).length,
      library: (accFile.data.library ?? []).length,
      history: (accFile.data.history ?? []).length,
      collections: (accFile.data.collections ?? []).length,
      reviews: (accFile.data.reviews ?? []).length,
      goals: (accFile.data.goals ?? []).length,
      achievements: (accFile.data.achievements ?? []).length,
    },
    sharedCatalog: {
      novels: (catFile.data.novels ?? []).length,
      chapterIndexEntries: (catFile.data.novels ?? []).reduce((s, n) => s + (n.chapterIndex?.length ?? 0), 0),
      follows: (catFile.data.follows ?? []).length,
      scans: (catFile.data.scans ?? []).length,
    },
    archiveJobs: {
      jobs: jobs.length,
      legacyUnownedJobs: legacyUnowned.length,
      totalChapters: jobs.reduce((s, j) => s + (j.chapters?.length ?? 0), 0),
      completedChaptersWithContent: jobs.reduce(
        (s, j) => s + (j.chapters ?? []).filter((c) => c.status === "completed" && Boolean(c.content)).length,
        0
      ),
    },
    publishing: {
      works: (pubFile.data.works ?? []).length,
      chapters: (pubFile.data.chapters ?? []).length,
      reports: (pubFile.data.reports ?? []).length,
    },
    sourceHealth: {
      adapters: Object.keys(healthFile.data).length,
    },
  };

  const warnings: string[] = [];
  const errors: string[] = [];

  // Resolve legacy null ownerUserId explicitly — NEVER silently guess when ambiguous
  let legacyOwnerId: string | null = null;
  let resolvedOwnerName: string | null = options.legacyOwnerUsername ?? null;
  if (legacyUnowned.length > 0) {
    if (options.legacyOwnerUsername) {
      const found = users.find((u) => u.username.toLowerCase() === options.legacyOwnerUsername!.toLowerCase());
      if (!found) {
        errors.push(`--legacy-owner "${options.legacyOwnerUsername}" was not found in account-store.json.`);
      } else {
        legacyOwnerId = found.id;
        resolvedOwnerName = found.username;
      }
    } else if (users.length === 1) {
      legacyOwnerId = users[0].id;
      resolvedOwnerName = users[0].username;
      warnings.push(
        `Attributed ${legacyUnowned.length} legacy job(s) with null ownerUserId to the sole local user "${users[0].username}". Pass --legacy-owner ${users[0].username} to make this explicit.`
      );
    } else {
      errors.push(
        `${legacyUnowned.length} legacy archive job(s) have no ownerUserId and ${users.length} users exist. Pass --legacy-owner <username> before applying.`
      );
    }
  }

  for (const u of users) {
    if (!u.passwordHash || !u.passwordSalt) {
      errors.push(`User "${u.username}" is missing scrypt passwordHash/salt.`);
    }
  }

  const report: MigrationReport = {
    mode: options.mode,
    inventory,
    backupDir: null,
    legacyOwnerUsername: resolvedOwnerName,
    warnings,
    errors,
    beforeCounts: null,
    afterCounts: null,
    applied: {
      usersInserted: 0,
      novelsInserted: 0,
      sharedChaptersInserted: 0,
      privateArchivesInserted: 0,
      privateChaptersInserted: 0,
      jobsInserted: 0,
      sourceHealthUpserted: 0,
      followsInserted: 0,
      notificationsInserted: 0,
    },
  };

  if (options.mode === "dry-run" || errors.length > 0) {
    return report;
  }

  if (options.backup !== false) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupDir = path.join(dataDir, "backups", stamp);
    fs.mkdirSync(backupDir, { recursive: true });
    for (const file of filesFound) {
      fs.copyFileSync(path.join(dataDir, file), path.join(backupDir, file));
    }
    report.backupDir = backupDir;
  }

  const ownedDbConnection = dbOverride ? null : createPooledDb();
  const db = dbOverride ?? ownedDbConnection!.db;

  try {
    report.beforeCounts = await snapshotTableCounts(db);

    await db.transaction(async (tx) => {
      // 1. Users, Preferences, Notification Preferences, Goals
      for (const u of users) {
        const userId = validUuidOrDeterministic(u.id, `user:${u.username}`);
        const res = await tx
          .insert(schema.users)
          .values({
            id: userId,
            email: u.email,
            username: u.username,
            displayName: u.displayName,
            passwordHash: u.passwordHash,
            passwordSalt: u.passwordSalt,
            role: "reader",
            emailVerifiedAt: u.emailVerified ? new Date(u.createdAt || Date.now()) : null,
            bio: u.bio || "",
            avatarColor: u.avatarColor || "#8b5cf6",
            avatarUrl: u.avatarUrl || null,
            bannerGradient: u.bannerGradient ?? ["#312e81", "#0e7490"],
            favoriteGenres: u.favoriteGenres ?? [],
            isPublicProfile: u.profileVisibility !== "private",
            isPublicActivity: u.activityPublic !== false,
            createdAt: u.createdAt ? new Date(u.createdAt) : new Date(),
            updatedAt: u.updatedAt ? new Date(u.updatedAt) : new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: schema.users.id });
        if (res.length > 0) report.applied.usersInserted++;

        const prefs = u.preferences;
        await tx
          .insert(schema.userPreferences)
          .values({
            userId,
            theme: prefs?.appearance?.theme || "dark",
            density: prefs?.appearance?.density || "comfortable",
            language: prefs?.appearance?.language || "en",
            reducedMotion: Boolean(prefs?.appearance?.reducedMotion),
            highContrast: Boolean(prefs?.appearance?.highContrast),
            fontScale: Math.round((prefs?.appearance?.fontScale ?? 1) * 100),
            readerSettings: prefs?.reading ?? {},
          })
          .onConflictDoNothing();

        await tx
          .insert(schema.notificationPreferences)
          .values({
            userId,
            masterEnabled: prefs?.notifications?.enabled ?? true,
            novelUpdates: prefs?.notifications?.novelUpdates ?? true,
            readingReminders: prefs?.notifications?.readingReminders ?? true,
            community: prefs?.notifications?.community ?? true,
            accountSecurity: prefs?.notifications?.account ?? true,
            platformAnnouncements: prefs?.notifications?.announcements ?? true,
            emailEnabled: prefs?.notifications?.emailEnabled ?? false,
          })
          .onConflictDoNothing();

        const g = (accFile.data.goals ?? []).find((goal) => goal.userId === u.id);
        if (g) {
          await tx
            .insert(schema.readingGoals)
            .values({
              userId,
              dailyChapters: g.dailyChapters ?? 3,
              weeklyChapters: g.weeklyChapters ?? 20,
              monthlyChapters: g.monthlyChapters ?? 80,
              yearlyNovels: g.annualNovels ?? 12,
            })
            .onConflictDoNothing();
        }
      }

      if (options.simulateFailureAfterUsers) {
        throw new Error("SIMULATED_FAILURE_FOR_ROLLBACK_VERIFICATION");
      }

      // Track valid IDs so orphaned references from deleted accounts/novels are safely skipped & reported
      const validUserIds = new Set(users.map((u) => validUuidOrDeterministic(u.id, `user:${u.username}`)));
      const validNovelIds = new Set<string>();

      // 2. Notifications
      for (const n of accFile.data.notifications ?? []) {
        if (!validUserIds.has(n.userId)) {
          warnings.push(`Skipped orphaned notification "${n.id}" referencing missing user "${n.userId}".`);
          continue;
        }
        const dedupeKey = n.dedupeKey || `legacy-notif:${n.id}`;
        const res = await tx
          .insert(schema.notifications)
          .values({
            id: validUuidOrDeterministic(n.id, `notif:${n.id}`),
            userId: n.userId,
            category: mapNotificationCategory(n.category),
            title: n.title,
            description: n.description,
            href: n.href || null,
            dedupeKey,
            readAt: n.read ? new Date() : null,
            createdAt: n.createdAt ? new Date(n.createdAt) : new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: schema.notifications.id });
        if (res.length > 0) report.applied.notificationsInserted++;
      }

      // 3. Shared Catalog Novels (Metadata + Fingerprint Index ONLY — NEVER raw chapter HTML!)
      for (const n of catFile.data.novels ?? []) {
        const novelId = validUuidOrDeterministic(n.id, `novel:${n.slug}`);
        validNovelIds.add(novelId);
        const res = await tx
          .insert(schema.novels)
          .values({
            id: novelId,
            slug: n.slug,
            kind: n.kind,
            workflowStatus: "published",
            title: n.title,
            normalizedTitle: n.normalizedTitle || normalizeTitle(n.title),
            author: n.author || "Unknown Author",
            ownerUserId: n.ownerUserId ?? null,
            description: n.description || "",
            coverUrl: n.coverUrl || "",
            genres: n.genres ?? [],
            tags: n.tags ?? [],
            language: n.language || "Unknown",
            publicationStatus: n.status || "Unknown",
            incompleteMetadata: Boolean(n.incompleteMetadata),
            totalIndexedChapters: n.totalIndexedChapters ?? (n.chapterIndex?.length ?? 0),
            latestChapterNumber: n.latestChapterNumber ?? 0,
            latestChapterTitle: n.latestChapterTitle ?? null,
            discoveryCount: n.discoveryCount ?? 1,
            followCount: n.followCount ?? 0,
            lastVerifiedAt: n.lastVerifiedAt ? new Date(n.lastVerifiedAt) : null,
            createdAt: n.createdAt ? new Date(n.createdAt) : new Date(),
            updatedAt: n.updatedAt ? new Date(n.updatedAt) : new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: schema.novels.id });
        if (res.length > 0) report.applied.novelsInserted++;

        for (const s of n.sources ?? []) {
          await tx
            .insert(schema.novelSources)
            .values({
              novelId,
              adapterId: s.adapterId,
              adapterName: s.adapterName,
              sourceUrl: s.sourceUrl,
              canonicalUrl: s.canonicalUrl || normalizeNovelUrlForIdentity(s.sourceUrl),
              aliases: s.aliases ?? [],
              sourceNovelId: s.sourceNovelId ?? null,
              available: s.available ?? true,
              lastVerifiedAt: s.lastVerifiedAt ? new Date(s.lastVerifiedAt) : null,
              lastError: s.lastError ?? null,
            })
            .onConflictDoNothing();
        }

        if (n.rights?.declarationText) {
          const rStatus =
            n.kind === "original"
              ? "original_owner"
              : n.kind === "authorized_import"
              ? "authorized_license"
              : "metadata_only";
          await tx.insert(schema.rightsDeclarations).values({
            novelId,
            status: rStatus,
            declarationText: n.rights.declarationText,
            declaredByUserId:
              n.rights.declaredByUserId && users.some((u) => u.id === n.rights!.declaredByUserId)
                ? n.rights.declaredByUserId
                : null,
            verifiedByAdmin: Boolean(n.rights.verifiedByAdmin),
          });
        }

        for (const ch of n.chapterIndex ?? []) {
          const inserted = await tx
            .insert(schema.sharedChapterIndex)
            .values({
              novelId,
              adapterId: ch.adapterId,
              chapterNumber: ch.number,
              chapterIndex: ch.index,
              title: ch.title,
              sourceUrl: ch.sourceUrl,
              canonicalKey: ch.canonicalKey || `${ch.number}:${normalizeTitle(ch.title).slice(0, 48)}`,
              fingerprintSha256: ch.fingerprint ?? null,
              wordCount: ch.wordCount ?? null,
              available: ch.available ?? true,
              hasAuthorizedContent: n.kind !== "external_discovery" && Boolean(ch.hasAuthorizedContent),
              discoveredAt: ch.discoveredAt ? new Date(ch.discoveredAt) : new Date(),
              lastVerifiedAt: ch.lastVerifiedAt ? new Date(ch.lastVerifiedAt) : new Date(),
            })
            .onConflictDoNothing()
            .returning({ id: schema.sharedChapterIndex.id });
          if (inserted.length > 0) report.applied.sharedChaptersInserted++;
        }
      }

      // 4. Novel Follows
      for (const f of catFile.data.follows ?? []) {
        if (!validUserIds.has(f.userId) || !validNovelIds.has(f.novelId)) {
          warnings.push(`Skipped orphaned follow referencing deleted user (${f.userId}) or novel (${f.novelId}).`);
          continue;
        }
        const res = await tx
          .insert(schema.novelFollows)
          .values({
            userId: f.userId,
            novelId: f.novelId,
            createdAt: f.createdAt ? new Date(f.createdAt) : new Date(),
          })
          .onConflictDoNothing()
          .returning({ userId: schema.novelFollows.userId });
        if (res.length > 0) report.applied.followsInserted++;
      }

      // 5. Private Archive Jobs & Strictly Owner-Isolated Chapter Content
      for (const job of jobs) {
        const ownerId = job.ownerUserId || legacyOwnerId;
        if (!ownerId) continue;
        const jobId = validUuidOrDeterministic(job.id, `job:${job.id}`);

        const completedChs = (job.chapters ?? []).filter((c) => c.status === "completed");
        const totalWords = completedChs.reduce((s, c) => s + (c.wordCount || 0), 0);

        const validSharedId = job.sharedNovelId && validNovelIds.has(job.sharedNovelId) ? job.sharedNovelId : null;

        let archiveId: string | null = null;
        const [existingArchive] = await tx
          .select({ id: schema.privateArchives.id })
          .from(schema.privateArchives)
          .where(eq(schema.privateArchives.sourceUrl, job.sourceUrl))
          .limit(1);

        if (existingArchive) {
          archiveId = existingArchive.id;
        } else {
          const [createdArchive] = await tx
            .insert(schema.privateArchives)
            .values({
              ownerUserId: ownerId,
              novelId: validSharedId,
              sourceUrl: job.sourceUrl,
              adapterId: job.adapterId,
              title: job.novelInfo?.title || "Untitled Novel",
              author: job.novelInfo?.author || "Unknown Author",
              coverUrl: job.novelInfo?.coverUrl || "",
              chapterCount: completedChs.length,
              totalWordCount: totalWords,
              lastSyncedAt: job.completedAt ? new Date(job.completedAt) : new Date(),
            })
            .onConflictDoNothing()
            .returning({ id: schema.privateArchives.id });
          if (createdArchive) {
            archiveId = createdArchive.id;
            report.applied.privateArchivesInserted++;
          }
        }

        if (archiveId) {
          for (const ch of completedChs) {
            if (!ch.content) continue;
            const res = await tx
              .insert(schema.privateArchiveChapters)
              .values({
                archiveId,
                ownerUserId: ownerId,
                chapterNumber: ch.number,
                title: ch.title,
                sourceUrl: ch.url,
                contentHtml: ch.content,
                contentHash: ch.hash || sha256(ch.content),
                wordCount: ch.wordCount ?? 0,
                fetchedAt: ch.scrapedAt ? new Date(ch.scrapedAt) : new Date(),
              })
              .onConflictDoNothing()
              .returning({ id: schema.privateArchiveChapters.id });
            if (res.length > 0) report.applied.privateChaptersInserted++;
          }
        }

        const insertedJob = await tx
          .insert(schema.archiveJobs)
          .values({
            id: jobId,
            ownerUserId: ownerId,
            privateArchiveId: archiveId,
            sharedNovelId: validSharedId,
            sourceUrl: job.sourceUrl,
            adapterId: job.adapterId,
            archiveMode: job.archiveMode ?? "range",
            destination: job.destination ?? "private_archive",
            status: mapJobStatus(job.status),
            novelInfo: job.novelInfo,
            chaptersPlan: (job.chapters ?? []).map((c) => ({
              index: c.index,
              number: c.number,
              title: c.title,
              url: c.url,
            })),
            options: {
              concurrency: job.options?.concurrency ?? 1,
              delayMinMs: job.options?.delayMinMs ?? 700,
              delayMaxMs: job.options?.delayMaxMs ?? 1400,
              maxRetries: job.options?.maxRetries ?? 2,
            },
            totalChapters: job.chapters?.length ?? 0,
            completedChapters: job.progress?.completed ?? completedChs.length,
            skippedChapters: job.progress?.skipped ?? 0,
            failedChapters: job.progress?.failed ?? 0,
            lastError: job.error ?? null,
            completedAt: job.completedAt ? new Date(job.completedAt) : null,
            createdAt: job.createdAt ? new Date(job.createdAt) : new Date(),
            updatedAt: job.updatedAt ? new Date(job.updatedAt) : new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: schema.archiveJobs.id });
        if (insertedJob.length > 0) report.applied.jobsInserted++;
      }

      // 6. Community Published Works & Chapters (ONLY explicitly published original/authorized works)
      for (const work of pubFile.data.works ?? []) {
        const workId = validUuidOrDeterministic(work.id, `work:${work.slug}`);
        await tx
          .insert(schema.novels)
          .values({
            id: workId,
            slug: work.slug,
            kind: work.kind,
            workflowStatus: work.workflowStatus ?? "draft",
            title: work.title,
            normalizedTitle: normalizeTitle(work.title),
            author: work.ownerDisplayName,
            ownerUserId: work.ownerUserId,
            description: work.synopsis || "",
            coverUrl: work.coverUrl || "",
            genres: work.genres ?? [],
            tags: work.tags ?? [],
            contentWarnings: work.contentWarnings ?? [],
            language: work.language || "en",
            publicationStatus: work.publicationStatus || "Ongoing",
          })
          .onConflictDoNothing();

        for (const ch of (pubFile.data.chapters ?? []).filter((c) => c.workId === work.id)) {
          await tx
            .insert(schema.publishedChapters)
            .values({
              id: validUuidOrDeterministic(ch.id, `pubch:${work.id}:${ch.number}`),
              novelId: workId,
              number: ch.number,
              title: ch.title,
              contentHtml: ch.contentHtml,
              contentHash: sha256(ch.contentHtml),
              wordCount: ch.wordCount ?? 0,
              status: ch.status ?? "draft",
              scheduledFor: ch.scheduledFor ? new Date(ch.scheduledFor) : null,
              publishedAt: ch.publishedAt ? new Date(ch.publishedAt) : null,
              revisionCount: ch.revisionCount ?? 1,
            })
            .onConflictDoNothing();
        }
      }

      // 7. Source Adapter Health
      for (const [adapterId, h] of Object.entries(healthFile.data)) {
        await tx
          .insert(schema.sourceHealth)
          .values({
            adapterId,
            status: h.status || "untested",
            lastMetadataOkAt: h.lastMetadataOkAt ? new Date(h.lastMetadataOkAt) : null,
            lastChapterOkAt: h.lastChapterOkAt ? new Date(h.lastChapterOkAt) : null,
            lastContentOkAt: h.lastContentOkAt ? new Date(h.lastContentOkAt) : null,
            lastError: h.lastError ?? null,
            lastErrorAt: h.lastErrorAt ? new Date(h.lastErrorAt) : null,
            totalAttempts: h.totalAttempts ?? 0,
            totalFailures: h.totalFailures ?? 0,
          })
          .onConflictDoUpdate({
            target: schema.sourceHealth.adapterId,
            set: {
              status: h.status || "untested",
              totalAttempts: h.totalAttempts ?? 0,
              totalFailures: h.totalFailures ?? 0,
              lastError: h.lastError ?? null,
              updatedAt: new Date(),
            },
          });
        report.applied.sourceHealthUpserted++;
      }
    });

    report.afterCounts = await snapshotTableCounts(db);
    return report;
  } finally {
    if (ownedDbConnection) await ownedDbConnection.pool.end();
  }
}

function isCliEntry(): boolean {
  const entry = process.argv[1] || "";
  return entry.endsWith("migrate-local.ts") || entry.endsWith("migrate-local.js");
}

if (isCliEntry()) {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const noBackup = args.includes("--no-backup");
  const ownerArg = args.find((a) => a.startsWith("--legacy-owner="))?.split("=")[1] ?? null;
  const dirArg =
    args.find((a) => a.startsWith("--data-dir="))?.split("=")[1] ??
    path.resolve(process.env.INIT_CWD || process.cwd(), ".novara-data");

  runLocalDataMigration({
    dataDir: dirArg,
    mode: apply ? "apply" : "dry-run",
    backup: !noBackup,
    legacyOwnerUsername: ownerArg,
  })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (res.errors.length > 0) process.exit(1);
    })
    .catch((err) => {
      console.error("Local data migration failed:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
