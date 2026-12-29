import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { libraryEntries, novels, readingGoals, readingSessions } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB } from "@/lib/account/store";
import { computeReadingStreak } from "@/lib/account/achievements";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { computeStreakFromDates } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const range = searchParams.get("range") || "30d";
  const daysMap: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 };
  const cutoffMs = daysMap[range] ? Date.now() - daysMap[range] * 86400000 : 0;

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [sessions, libs, [g], allNovels] = await Promise.all([
      db.select().from(readingSessions).where(eq(readingSessions.userId, ctx.user.id)),
      db.select().from(libraryEntries).where(eq(libraryEntries.userId, ctx.user.id)),
      db.select().from(readingGoals).where(eq(readingGoals.userId, ctx.user.id)).limit(1),
      db.select({ id: novels.id, genres: novels.genres }).from(novels),
    ]);

    const genresByNovelId = new Map(allNovels.map((n) => [n.id, n.genres ?? []]));
    const filtered = cutoffMs ? sessions.filter((s) => s.recordedAt.getTime() >= cutoffMs) : sessions;

    const completedKeys = new Set(
      filtered.filter((s) => s.completed).map((s) => `${s.novelId}:${s.chapterNumber}`)
    );
    const distinctNovels = new Set(filtered.map((s) => s.novelId));
    const totalDurationSec = filtered.reduce((sum, s) => sum + s.durationSeconds, 0);

    const genreCounts: Record<string, number> = {};
    for (const s of filtered) {
      for (const genre of genresByNovelId.get(s.novelId) ?? []) {
        genreCounts[genre] = (genreCounts[genre] || 0) + 1;
      }
    }
    const genreDistribution = Object.entries(genreCounts)
      .map(([genre, count]) => ({ genre, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const dailyMap = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), 0);
    }
    for (const s of sessions) {
      const day = s.recordedAt.toISOString().slice(0, 10);
      if (dailyMap.has(day) && s.completed) {
        dailyMap.set(day, (dailyMap.get(day) || 0) + 1);
      }
    }
    const dailyActivity = Array.from(dailyMap.entries()).map(([date, chapters]) => ({
      date,
      chapters,
    }));

    return NextResponse.json({
      range,
      totals: {
        novelsRead: distinctNovels.size,
        completedNovels: libs.filter((l) => l.status === "completed").length,
        libraryCount: libs.length,
        chaptersCompleted: completedKeys.size,
        readingMinutes: Math.round(totalDurationSec / 60),
        readingStreak: computeStreakFromDates(sessions.map((s) => s.recordedAt)),
      },
      genreDistribution,
      dailyActivity,
      goal: {
        userId: ctx.user.id,
        dailyChapters: g?.dailyChapters ?? 2,
        weeklyChapters: g?.weeklyChapters ?? 14,
        monthlyChapters: g?.monthlyChapters ?? 50,
        annualNovels: g?.yearlyNovels ?? 12,
        updatedAt: (g?.updatedAt ?? new Date()).toISOString(),
      },
    });
  }

  const db = readAccountDB();
  const allUserEvents = db.events.filter((e) => e.userId === ctx.user.id);
  const events = cutoffMs
    ? allUserEvents.filter((e) => new Date(e.timestamp).getTime() >= cutoffMs)
    : allUserEvents;

  const completedChapterKeys = new Set(
    events.filter((e) => e.completedChapter).map((e) => `${e.novelSlug}:${e.chapterNumber}`)
  );
  const distinctNovels = new Set(events.map((e) => e.novelSlug));
  const totalDurationSec = events.reduce((sum, e) => sum + (e.durationSec || 0), 0);

  const genreCounts: Record<string, number> = {};
  for (const e of events) {
    for (const g of e.genres) {
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    }
  }
  const genreDistribution = Object.entries(genreCounts)
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const dailyMap = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }
  for (const e of allUserEvents) {
    const day = e.timestamp.slice(0, 10);
    if (dailyMap.has(day) && e.completedChapter) {
      dailyMap.set(day, (dailyMap.get(day) || 0) + 1);
    }
  }
  const dailyActivity = Array.from(dailyMap.entries()).map(([date, chapters]) => ({
    date,
    chapters,
  }));

  const library = db.library.filter((l) => l.userId === ctx.user.id);
  const completedNovels = library.filter((l) => l.category === "completed").length;
  const readingStreak = computeReadingStreak(allUserEvents.map((e) => e.timestamp));

  const goal = db.goals.find((g) => g.userId === ctx.user.id) ?? {
    userId: ctx.user.id,
    dailyChapters: 2,
    weeklyChapters: 14,
    monthlyChapters: 50,
    annualNovels: 12,
    updatedAt: new Date().toISOString(),
  };

  return NextResponse.json({
    range,
    totals: {
      novelsRead: distinctNovels.size,
      completedNovels,
      libraryCount: library.length,
      chaptersCompleted: completedChapterKeys.size,
      readingMinutes: Math.round(totalDurationSec / 60),
      readingStreak,
    },
    genreDistribution,
    dailyActivity,
    goal,
  });
}
