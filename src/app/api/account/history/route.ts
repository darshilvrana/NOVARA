import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import {
  novels,
  readingGoals,
  readingHistory,
  readingProgress,
  readingSessions,
} from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { evaluateAchievementsForUser } from "@/lib/account/achievements";
import { emitNotification } from "@/lib/account/notifications";
import { getNovelBySlug } from "@/lib/data/novels";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import {
  emitNotificationInDb,
  evaluateAchievementsInDb,
  resolveNovelBySlugInDb,
} from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const range = searchParams.get("range") || "all";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const cutoff =
      range === "7d"
        ? new Date(Date.now() - 7 * 86400000)
        : range === "30d"
        ? new Date(Date.now() - 30 * 86400000)
        : null;

    const cond = cutoff
      ? and(eq(readingHistory.userId, ctx.user.id), gte(readingHistory.readAt, cutoff))
      : eq(readingHistory.userId, ctx.user.id);

    const rows = await db
      .select({
        h: readingHistory,
        slug: novels.slug,
        title: novels.title,
      })
      .from(readingHistory)
      .innerJoin(novels, eq(novels.id, readingHistory.novelId))
      .where(cond)
      .orderBy(desc(readingHistory.readAt))
      .limit(100);

    return NextResponse.json({
      entries: rows.map((r) => ({
        id: r.h.id,
        userId: r.h.userId,
        novelSlug: r.slug,
        novelTitle: r.title,
        chapterNumber: r.h.chapterNumber,
        chapterTitle: r.h.chapterTitle,
        progressPct: r.h.progressPct,
        durationSec: r.h.durationSeconds,
        readAt: r.h.readAt.toISOString(),
      })),
    });
  }

  const db = readAccountDB();
  let entries = db.history
    .filter((h) => h.userId === ctx.user.id)
    .sort((a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime());

  if (range === "7d") {
    const cutoff = Date.now() - 7 * 86400000;
    entries = entries.filter((h) => new Date(h.readAt).getTime() >= cutoff);
  } else if (range === "30d") {
    const cutoff = Date.now() - 30 * 86400000;
    entries = entries.filter((h) => new Date(h.readAt).getTime() >= cutoff);
  }

  return NextResponse.json({ entries });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    novelSlug?: string;
    novelTitle?: string;
    chapterNumber?: number;
    chapterTitle?: string;
    progressPct?: number;
    durationSec?: number;
    completedChapter?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const novelSlug = (body.novelSlug || "").trim();
  const chapterNumber = Math.floor(Number(body.chapterNumber || 0));
  if (!novelSlug || chapterNumber < 1) {
    return NextResponse.json({ error: "novelSlug and valid chapterNumber are required" }, { status: 400 });
  }

  const catalogNovel = getNovelBySlug(novelSlug);
  const novelTitle = body.novelTitle?.trim() || catalogNovel?.title || novelSlug;
  const chapterTitle =
    body.chapterTitle?.trim() ||
    catalogNovel?.chapters.find((c) => c.number === chapterNumber)?.title ||
    `Chapter ${chapterNumber}`;
  const progressPct = Math.min(100, Math.max(0, Math.round(Number(body.progressPct ?? 0))));
  const durationSec = Math.min(36000, Math.max(0, Math.round(Number(body.durationSec ?? 0))));
  const completedChapter = Boolean(body.completedChapter || progressPct >= 90);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const novel = await resolveNovelBySlugInDb(db, novelSlug);
    if (!novel) {
      return NextResponse.json({ error: "Novel not found in catalog" }, { status: 404 });
    }

    const nowDate = new Date();
    const [existingHist] = await db
      .select()
      .from(readingHistory)
      .where(and(eq(readingHistory.userId, ctx.user.id), eq(readingHistory.novelId, novel.id)))
      .limit(1);

    if (existingHist) {
      await db
        .update(readingHistory)
        .set({
          chapterNumber,
          chapterTitle,
          progressPct,
          durationSeconds: existingHist.durationSeconds + durationSec,
          readAt: nowDate,
        })
        .where(eq(readingHistory.id, existingHist.id));
    } else {
      await db.insert(readingHistory).values({
        userId: ctx.user.id,
        novelId: novel.id,
        chapterNumber,
        chapterTitle,
        progressPct,
        durationSeconds: durationSec,
        readAt: nowDate,
      });
    }

    await db
      .insert(readingProgress)
      .values({
        userId: ctx.user.id,
        novelId: novel.id,
        lastChapterNumber: chapterNumber,
        scrollPercent: progressPct,
        totalDurationSeconds: durationSec,
        updatedAt: nowDate,
      })
      .onConflictDoUpdate({
        target: [readingProgress.userId, readingProgress.novelId],
        set: {
          lastChapterNumber: chapterNumber,
          scrollPercent: progressPct,
          updatedAt: nowDate,
        },
      });

    await db.insert(readingSessions).values({
      userId: ctx.user.id,
      novelId: novel.id,
      chapterNumber,
      durationSeconds: durationSec,
      completed: completedChapter,
      recordedAt: nowDate,
    });

    if (completedChapter) {
      const [goal] = await db.select().from(readingGoals).where(eq(readingGoals.userId, ctx.user.id)).limit(1);
      if (goal) {
        const startDay = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()));
        const todaySess = await db
          .select({ novelId: readingSessions.novelId, chapterNumber: readingSessions.chapterNumber })
          .from(readingSessions)
          .where(and(eq(readingSessions.userId, ctx.user.id), eq(readingSessions.completed, true), gte(readingSessions.recordedAt, startDay)));
        const uniqToday = new Set(todaySess.map((s) => `${s.novelId}:${s.chapterNumber}`)).size;
        if (uniqToday >= goal.dailyChapters) {
          await emitNotificationInDb(db, {
            userId: ctx.user.id,
            category: "reading",
            title: "Daily reading goal achieved",
            description: `You completed ${uniqToday} chapter(s) today — reaching your daily goal of ${goal.dailyChapters}.`,
            href: "/goals",
            dedupeKey: `goal-daily:${startDay.toISOString().slice(0, 10)}`,
          });
        }
      }
    }

    const unlocked = await evaluateAchievementsInDb(db, ctx.user.id);
    return NextResponse.json({ success: true, unlocked });
  }

  const now = new Date().toISOString();
  const db = readAccountDB();

  const existing = db.history.find((h) => h.userId === ctx.user.id && h.novelSlug === novelSlug);
  if (existing) {
    existing.chapterNumber = chapterNumber;
    existing.chapterTitle = chapterTitle;
    existing.progressPct = progressPct;
    existing.durationSec += durationSec;
    existing.readAt = now;
  } else {
    db.history.unshift({
      id: crypto.randomUUID(),
      userId: ctx.user.id,
      novelSlug,
      novelTitle,
      chapterNumber,
      chapterTitle,
      progressPct,
      durationSec,
      readAt: now,
    });
  }

  db.events.push({
    id: crypto.randomUUID(),
    userId: ctx.user.id,
    novelSlug,
    chapterNumber,
    genres: catalogNovel?.genres ?? [],
    durationSec,
    completedChapter,
    timestamp: now,
  });

  const libEntry = db.library.find((l) => l.userId === ctx.user.id && l.novelSlug === novelSlug);
  if (libEntry && chapterNumber > libEntry.progressChapter) {
    libEntry.progressChapter = chapterNumber;
    libEntry.updatedAt = now;
  }

  writeAccountDB(db);

  const goal = db.goals.find((g) => g.userId === ctx.user.id);
  if (goal && completedChapter) {
    const todayPrefix = now.slice(0, 10);
    const todayCompleted = new Set(
      db.events
        .filter((e) => e.userId === ctx.user.id && e.completedChapter && e.timestamp.startsWith(todayPrefix))
        .map((e) => `${e.novelSlug}:${e.chapterNumber}`)
    ).size;
    if (todayCompleted >= goal.dailyChapters) {
      emitNotification({
        userId: ctx.user.id,
        category: "reading",
        title: "Daily reading goal achieved",
        description: `You completed ${todayCompleted} chapter(s) today — reaching your daily goal of ${goal.dailyChapters}.`,
        href: "/goals",
        dedupeKey: `goal-daily:${todayPrefix}`,
      });
    }
  }

  const unlocked = evaluateAchievementsForUser(ctx.user.id);
  return NextResponse.json({ success: true, unlocked });
}

export async function DELETE(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const clearAll = searchParams.get("all") === "true";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    if (clearAll) {
      await db.delete(readingHistory).where(eq(readingHistory.userId, ctx.user.id));
    } else if (id) {
      await db.delete(readingHistory).where(and(eq(readingHistory.userId, ctx.user.id), eq(readingHistory.id, id)));
    } else {
      return NextResponse.json({ error: "id or all=true is required" }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  }

  const db = readAccountDB();
  if (clearAll) {
    db.history = db.history.filter((h) => h.userId !== ctx.user.id);
  } else if (id) {
    db.history = db.history.filter((h) => !(h.userId === ctx.user.id && h.id === id));
  } else {
    return NextResponse.json({ error: "id or all=true is required" }, { status: 400 });
  }
  writeAccountDB(db);
  return NextResponse.json({ success: true });
}
