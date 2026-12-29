import { NextResponse } from "next/server";
import { count, eq } from "drizzle-orm";
import {
  collections,
  libraryEntries,
  novels,
  readingGoals,
  readingHistory,
  readingSessions,
  reviews,
  userAchievements,
} from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "json";
  const uid = ctx.user.id;

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [libRows, histRows, colRows, revRows, [goalRow], achRows, [{ evCount }]] = await Promise.all([
      db
        .select({
          novelSlug: novels.slug,
          category: libraryEntries.status,
          favorite: libraryEntries.isFavorite,
          priority: libraryEntries.priority,
          notes: libraryEntries.personalNotes,
          updatedAt: libraryEntries.updatedAt,
        })
        .from(libraryEntries)
        .innerJoin(novels, eq(novels.id, libraryEntries.novelId))
        .where(eq(libraryEntries.userId, uid)),
      db
        .select({
          novelSlug: novels.slug,
          novelTitle: novels.title,
          chapterNumber: readingHistory.chapterNumber,
          chapterTitle: readingHistory.chapterTitle,
          progressPct: readingHistory.progressPct,
          durationSec: readingHistory.durationSeconds,
          readAt: readingHistory.readAt,
        })
        .from(readingHistory)
        .innerJoin(novels, eq(novels.id, readingHistory.novelId))
        .where(eq(readingHistory.userId, uid)),
      db.select().from(collections).where(eq(collections.ownerUserId, uid)),
      db.select().from(reviews).where(eq(reviews.userId, uid)),
      db.select().from(readingGoals).where(eq(readingGoals.userId, uid)).limit(1),
      db.select().from(userAchievements).where(eq(userAchievements.userId, uid)),
      db.select({ evCount: count() }).from(readingSessions).where(eq(readingSessions.userId, uid)),
    ]);

    const payload = {
      format: "novara-user-export",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: ctx.safeUser,
      library: libRows.map((l) => ({
        ...l,
        priority: l.priority >= 2 ? "high" : l.priority <= 0 ? "low" : "normal",
        progressChapter: 0,
        updatedAt: l.updatedAt.toISOString(),
      })),
      history: histRows.map((h) => ({ ...h, readAt: h.readAt.toISOString() })),
      collections: colRows,
      reviews: revRows,
      goals: goalRow ?? null,
      achievements: achRows,
      readingEventsCount: Number(evCount),
    };

    if (format === "csv") {
      const header = "novelSlug,category,favorite,priority,progressChapter,updatedAt\n";
      const rows = payload.library
        .map((l) => `${l.novelSlug},${l.category},${l.favorite},${l.priority},0,${l.updatedAt}`)
        .join("\n");
      return new NextResponse(header + rows, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="novara-library-${ctx.user.username}.csv"`,
        },
      });
    }

    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="novara-account-export-${ctx.user.username}.json"`,
      },
    });
  }

  const db = readAccountDB();
  const payload = {
    format: "novara-user-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: ctx.safeUser,
    library: db.library.filter((l) => l.userId === uid),
    history: db.history.filter((h) => h.userId === uid),
    collections: db.collections.filter((c) => c.userId === uid),
    reviews: db.reviews.filter((r) => r.userId === uid),
    goals: db.goals.find((g) => g.userId === uid) ?? null,
    achievements: db.achievements.filter((a) => a.userId === uid),
    readingEventsCount: db.events.filter((e) => e.userId === uid).length,
  };

  if (format === "csv") {
    const header = "novelSlug,category,favorite,priority,progressChapter,updatedAt\n";
    const rows = payload.library
      .map(
        (l) =>
          `${l.novelSlug},${l.category},${l.favorite},${l.priority},${l.progressChapter},${l.updatedAt}`
      )
      .join("\n");
    return new NextResponse(header + rows, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="novara-library-${ctx.user.username}.csv"`,
      },
    });
  }

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="novara-account-export-${ctx.user.username}.json"`,
    },
  });
}
