import crypto from "node:crypto";
import { and, count, eq, or, sql } from "drizzle-orm";
import {
  achievements,
  archiveContributions,
  collections,
  libraryEntries,
  notificationPreferences,
  notifications,
  novels,
  novelSources,
  readingSessions,
  reviews,
  rightsDeclarations,
  sourceHealth,
  sourceScanHistory,
  userAchievements,
} from "@novara/database/serverless";
import {
  extractSourceNovelId,
  normalizeNovelUrlForIdentity,
  normalizeTitle,
  slugifyText,
} from "@novara/shared";
import { NOVELS } from "@/lib/data/novels";
import type { ExtractedMetadata, SourceHealth } from "@/lib/scraper/types";
import type { NovaraDatabase } from "./neon";

/**
 * Resolves a novel row in PostgreSQL by slug. If it matches a curated NOVARA
 * editorial novel not yet seeded into this database, upserts its metadata row cleanly.
 */
export async function resolveNovelBySlugInDb(db: NovaraDatabase, slug: string) {
  const [found] = await db.select().from(novels).where(eq(novels.slug, slug)).limit(1);
  if (found) return found;

  const editorial = NOVELS.find((n) => n.slug === slug);
  if (!editorial) return null;

  await db
    .insert(novels)
    .values({
      slug: editorial.slug,
      kind: "original",
      workflowStatus: "published",
      title: editorial.title,
      normalizedTitle: normalizeTitle(editorial.title),
      author: editorial.author,
      description: editorial.synopsis,
      genres: editorial.genres,
      tags: editorial.tags,
      language: editorial.language,
      publicationStatus:
        editorial.status.charAt(0).toUpperCase() + editorial.status.slice(1),
      incompleteMetadata: false,
      isEditorial: true,
      popularityRank: editorial.popularityRank,
      editorialMeta: {
        originalTitle: editorial.originalTitle ?? null,
        translator: editorial.translator ?? null,
        coverGradient: editorial.coverGradient,
        originLanguage: editorial.originLanguage,
        rating: editorial.rating,
        ratingCount: editorial.ratingCount,
        views: editorial.views,
        bookmarks: editorial.bookmarks,
        year: editorial.year,
      },
      totalIndexedChapters: editorial.chapterCount,
      latestChapterNumber: editorial.chapterCount,
    })
    .onConflictDoNothing();

  const [created] = await db.select().from(novels).where(eq(novels.slug, slug)).limit(1);
  return created ?? null;
}

export async function emitNotificationInDb(
  db: NovaraDatabase,
  params: {
    userId: string;
    category: "novel_update" | "reading" | "community" | "account" | "platform";
    title: string;
    description: string;
    href?: string;
    dedupeKey?: string;
  }
) {
  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, params.userId))
    .limit(1);

  if (prefs) {
    if (!prefs.masterEnabled) return;
    if (params.category === "novel_update" && !prefs.novelUpdates) return;
    if (params.category === "reading" && !prefs.readingReminders) return;
    if (params.category === "community" && !prefs.community) return;
    if (params.category === "account" && !prefs.accountSecurity) return;
    if (params.category === "platform" && !prefs.platformAnnouncements) return;
  }

  await db
    .insert(notifications)
    .values({
      userId: params.userId,
      category: params.category,
      title: params.title,
      description: params.description,
      href: params.href ?? "/",
      dedupeKey: params.dedupeKey ?? null,
    })
    .onConflictDoNothing();
}

export function computeStreakFromDates(dates: Date[]): number {
  if (dates.length === 0) return 0;
  const days = new Set(dates.map((d) => d.toISOString().slice(0, 10)));
  let streak = 0;
  const cursor = new Date();
  const todayKey = cursor.toISOString().slice(0, 10);
  if (!days.has(todayKey)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export async function getAchievementProgressMapInDb(db: NovaraDatabase, userId: string) {
  const [sessions, [{ completedCount }], [{ colCount }], [{ revCount }]] = await Promise.all([
    db
      .select({
        novelId: readingSessions.novelId,
        completed: readingSessions.completed,
        recordedAt: readingSessions.recordedAt,
      })
      .from(readingSessions)
      .where(eq(readingSessions.userId, userId)),
    db
      .select({ completedCount: count() })
      .from(libraryEntries)
      .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.status, "completed"))),
    db.select({ colCount: count() }).from(collections).where(eq(collections.ownerUserId, userId)),
    db.select({ revCount: count() }).from(reviews).where(eq(reviews.userId, userId)),
  ]);

  const chaptersRead = sessions.filter((s) => s.completed).length;
  const streak = computeStreakFromDates(sessions.map((s) => s.recordedAt));

  // Derive distinct genres from user's read novels
  const readNovelIds = Array.from(new Set(sessions.map((s) => s.novelId)));
  const genreSet = new Set<string>();
  if (readNovelIds.length > 0) {
    const allNovels = await db.select({ id: novels.id, genres: novels.genres }).from(novels);
    const idSet = new Set(readNovelIds);
    for (const n of allNovels) {
      if (idSet.has(n.id)) {
        for (const g of n.genres ?? []) genreSet.add(g);
      }
    }
  }

  return {
    "first-chapter": chaptersRead,
    "ten-chapters": chaptersRead,
    "hundred-chapters": chaptersRead,
    "first-completed": Number(completedCount),
    "streak-7": streak,
    "genre-explorer": genreSet.size,
    curator: Number(colCount),
    "first-review": Number(revCount),
  } as Record<string, number>;
}

export async function evaluateAchievementsInDb(db: NovaraDatabase, userId: string) {
  const defs = await db.select().from(achievements);
  if (defs.length === 0) return [];
  const progress = await getAchievementProgressMapInDb(db, userId);
  const existing = await db
    .select({ key: userAchievements.achievementKey })
    .from(userAchievements)
    .where(eq(userAchievements.userId, userId));
  const unlockedSet = new Set(existing.map((e) => e.key));
  const newlyUnlocked: string[] = [];

  for (const def of defs) {
    const val = progress[def.key] ?? 0;
    if (val >= def.threshold && !unlockedSet.has(def.key)) {
      const inserted = await db
        .insert(userAchievements)
        .values({ userId, achievementKey: def.key })
        .onConflictDoNothing()
        .returning({ key: userAchievements.achievementKey });
      if (inserted.length > 0) {
        newlyUnlocked.push(def.key);
        await emitNotificationInDb(db, {
          userId,
          category: "reading",
          title: `Achievement unlocked: ${def.title}`,
          description: def.description,
          href: "/achievements",
          dedupeKey: `ach:${def.key}:${userId}`,
        });
      }
    }
  }

  return newlyUnlocked;
}

export async function recordAdapterOutcomeInDb(
  db: NovaraDatabase,
  adapterId: string,
  kind: "metadata" | "chapters" | "content",
  ok: boolean,
  error?: string,
  blocked = false
): Promise<void> {
  const now = new Date();
  await db
    .insert(sourceHealth)
    .values({
      adapterId,
      status: ok ? "healthy" : blocked ? "blocked" : "degraded",
      lastMetadataOkAt: ok && kind === "metadata" ? now : null,
      lastChapterOkAt: ok && kind === "chapters" ? now : null,
      lastContentOkAt: ok && kind === "content" ? now : null,
      lastError: ok ? null : error ?? "Unknown error",
      lastErrorAt: ok ? null : now,
      totalAttempts: 1,
      totalFailures: ok ? 0 : 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: sourceHealth.adapterId,
      set: {
        status: ok ? "healthy" : blocked ? "blocked" : "degraded",
        lastMetadataOkAt: ok && kind === "metadata" ? now : undefined,
        lastChapterOkAt: ok && kind === "chapters" ? now : undefined,
        lastContentOkAt: ok && kind === "content" ? now : undefined,
        lastError: ok ? undefined : error ?? "Unknown error",
        lastErrorAt: ok ? undefined : now,
        totalAttempts: sql`${sourceHealth.totalAttempts} + 1`,
        totalFailures: ok ? sourceHealth.totalFailures : sql`${sourceHealth.totalFailures} + 1`,
        updatedAt: now,
      },
    });
}

export async function getHealthMapInDb(db: NovaraDatabase): Promise<Record<string, SourceHealth>> {
  const rows = await db.select().from(sourceHealth);
  const map: Record<string, SourceHealth> = {};
  for (const r of rows) {
    map[r.adapterId] = {
      adapterId: r.adapterId,
      status: (r.status as SourceHealth["status"]) || "untested",
      lastMetadataOkAt: r.lastMetadataOkAt?.toISOString() ?? null,
      lastChapterOkAt: r.lastChapterOkAt?.toISOString() ?? null,
      lastContentOkAt: r.lastContentOkAt?.toISOString() ?? null,
      lastError: r.lastError ?? null,
      lastErrorAt: r.lastErrorAt?.toISOString() ?? null,
      totalAttempts: r.totalAttempts,
      totalFailures: r.totalFailures,
    };
  }
  return map;
}

export async function registerExternalDiscoveryInDb(
  db: NovaraDatabase,
  params: {
    sourceUrl: string;
    metadata: ExtractedMetadata;
    contributorUserId?: string;
    chaptersFound?: number;
  }
) {
  const isAuthPage = /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(params.sourceUrl);
  const cleanTitle = params.metadata.title?.trim() || "";
  const isEmptyUntitled =
    (!cleanTitle || cleanTitle === "Untitled Novel") && !params.metadata.description?.trim();
  if (isAuthPage || isEmptyUntitled) return null;

  const normUrl = normalizeNovelUrlForIdentity(params.sourceUrl);
  const srcId = extractSourceNovelId(params.sourceUrl, params.metadata.adapterId);
  const normTitle = normalizeTitle(cleanTitle);

  const srcConds = [eq(novelSources.canonicalUrl, normUrl)];
  if (srcId) srcConds.push(eq(novelSources.sourceNovelId, srcId));
  const [matchedSrc] = await db
    .select({ novelId: novelSources.novelId })
    .from(novelSources)
    .where(or(...srcConds))
    .limit(1);

  let novel = matchedSrc
    ? (await db.select().from(novels).where(eq(novels.id, matchedSrc.novelId)).limit(1))[0]
    : undefined;
  let isNew = false;

  if (!novel && normTitle.length >= 4) {
    novel = (await db.select().from(novels).where(eq(novels.normalizedTitle, normTitle)).limit(1))[0];
  }

  const now = new Date();
  if (novel) {
    await db
      .update(novels)
      .set({
        discoveryCount: sql`${novels.discoveryCount} + 1`,
        lastVerifiedAt: now,
        updatedAt: now,
      })
      .where(eq(novels.id, novel.id));
  } else {
    isNew = true;
    const baseSlug = slugifyText(cleanTitle);
    const existingSlug = await db.select({ id: novels.id }).from(novels).where(eq(novels.slug, baseSlug)).limit(1);
    const slug = existingSlug[0] ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}` : baseSlug;

    const [created] = await db
      .insert(novels)
      .values({
        slug,
        kind: "external_discovery",
        workflowStatus: "published",
        title: cleanTitle,
        normalizedTitle: normTitle,
        author: params.metadata.author?.trim() || "Unknown Author",
        description: params.metadata.description?.trim() || "",
        coverUrl: params.metadata.coverUrl?.trim() || "",
        genres: params.metadata.genres ?? [],
        publicationStatus: params.metadata.status || "Unknown",
        incompleteMetadata: !params.metadata.description?.trim(),
        lastVerifiedAt: now,
      })
      .returning();
    novel = created;

    await db.insert(rightsDeclarations).values({
      novelId: novel.id,
      status: "metadata_only",
      declarationText:
        "External source discovery listing — metadata and source attribution only. Chapter text is not redistributed.",
      declaredByUserId: params.contributorUserId ?? null,
    });
  }

  await db
    .insert(novelSources)
    .values({
      novelId: novel.id,
      adapterId: params.metadata.adapterId,
      adapterName: params.metadata.adapterName,
      sourceUrl: params.sourceUrl,
      canonicalUrl: normUrl,
      sourceNovelId: srcId,
      lastVerifiedAt: now,
    })
    .onConflictDoNothing();

  if (params.contributorUserId) {
    await db.insert(archiveContributions).values({
      novelId: novel.id,
      contributorUserId: params.contributorUserId,
      adapterId: params.metadata.adapterId,
      sourceUrl: params.sourceUrl,
      chaptersIndexed: params.chaptersFound ?? 0,
    });
  }

  await db.insert(sourceScanHistory).values({
    novelId: novel.id,
    adapterId: params.metadata.adapterId,
    sourceUrl: params.sourceUrl,
    chaptersFound: params.chaptersFound ?? 0,
    status: "ok",
  });

  return { record: novel, isNew };
}
