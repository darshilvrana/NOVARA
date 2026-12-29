import { NextResponse } from "next/server";
import { and, eq, gte } from "drizzle-orm";
import { libraryEntries, readingGoals, readingSessions } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

function countUniqueSince(
  events: { userId: string; novelSlug: string; chapterNumber: number; completedChapter: boolean; timestamp: string }[],
  userId: string,
  sinceMs: number
): number {
  const keys = new Set<string>();
  for (const e of events) {
    if (e.userId === userId && e.completedChapter && new Date(e.timestamp).getTime() >= sinceMs) {
      keys.add(`${e.novelSlug}:${e.chapterNumber}`);
    }
  }
  return keys.size;
}

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const now = new Date();
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startOfWeek = startOfDay - 6 * 86400000;
  const startOfMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 1);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [g] = await db.select().from(readingGoals).where(eq(readingGoals.userId, ctx.user.id)).limit(1);
    const goal = {
      userId: ctx.user.id,
      dailyChapters: g?.dailyChapters ?? 2,
      weeklyChapters: g?.weeklyChapters ?? 14,
      monthlyChapters: g?.monthlyChapters ?? 50,
      annualNovels: g?.yearlyNovels ?? 12,
      updatedAt: (g?.updatedAt ?? now).toISOString(),
    };

    const sessions = await db
      .select()
      .from(readingSessions)
      .where(and(eq(readingSessions.userId, ctx.user.id), eq(readingSessions.completed, true), gte(readingSessions.recordedAt, new Date(startOfMonth))));

    const countSince = (ms: number) => {
      const s = new Set<string>();
      for (const row of sessions) {
        if (row.recordedAt.getTime() >= ms) s.add(`${row.novelId}:${row.chapterNumber}`);
      }
      return s.size;
    };

    const libs = await db
      .select({ updatedAt: libraryEntries.updatedAt })
      .from(libraryEntries)
      .where(and(eq(libraryEntries.userId, ctx.user.id), eq(libraryEntries.status, "completed"), gte(libraryEntries.updatedAt, new Date(startOfYear))));

    return NextResponse.json({
      goal,
      progress: {
        daily: countSince(startOfDay),
        weekly: countSince(startOfWeek),
        monthly: countSince(startOfMonth),
        annualNovels: libs.length,
      },
    });
  }

  const db = readAccountDB();
  const goal = db.goals.find((g) => g.userId === ctx.user.id) ?? {
    userId: ctx.user.id,
    dailyChapters: 2,
    weeklyChapters: 14,
    monthlyChapters: 50,
    annualNovels: 12,
    updatedAt: now.toISOString(),
  };

  const completedNovelsThisYear = db.library.filter(
    (l) =>
      l.userId === ctx.user.id &&
      l.category === "completed" &&
      new Date(l.updatedAt).getTime() >= startOfYear
  ).length;

  return NextResponse.json({
    goal,
    progress: {
      daily: countUniqueSince(db.events, ctx.user.id, startOfDay),
      weekly: countUniqueSince(db.events, ctx.user.id, startOfWeek),
      monthly: countUniqueSince(db.events, ctx.user.id, startOfMonth),
      annualNovels: completedNovelsThisYear,
    },
  });
}

export async function PATCH(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: Partial<{
    dailyChapters: number;
    weeklyChapters: number;
    monthlyChapters: number;
    annualNovels: number;
  }>;
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const clamp = (n: unknown, fallback: number, max: number) =>
    typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(1, Math.floor(n))) : fallback;

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [cur] = await db.select().from(readingGoals).where(eq(readingGoals.userId, ctx.user.id)).limit(1);
    const next = {
      dailyChapters: clamp(body.dailyChapters, cur?.dailyChapters ?? 2, 100),
      weeklyChapters: clamp(body.weeklyChapters, cur?.weeklyChapters ?? 14, 500),
      monthlyChapters: clamp(body.monthlyChapters, cur?.monthlyChapters ?? 50, 2000),
      yearlyNovels: clamp(body.annualNovels, cur?.yearlyNovels ?? 12, 500),
      updatedAt: new Date(),
    };
    const [saved] = await db
      .insert(readingGoals)
      .values({ userId: ctx.user.id, ...next })
      .onConflictDoUpdate({ target: readingGoals.userId, set: next })
      .returning();

    return NextResponse.json({
      goal: {
        userId: saved.userId,
        dailyChapters: saved.dailyChapters,
        weeklyChapters: saved.weeklyChapters,
        monthlyChapters: saved.monthlyChapters,
        annualNovels: saved.yearlyNovels,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  }

  const db = readAccountDB();
  let goal = db.goals.find((g) => g.userId === ctx.user.id);
  const now = new Date().toISOString();
  if (!goal) {
    goal = {
      userId: ctx.user.id,
      dailyChapters: 2,
      weeklyChapters: 14,
      monthlyChapters: 50,
      annualNovels: 12,
      updatedAt: now,
    };
    db.goals.push(goal);
  }

  goal.dailyChapters = clamp(body.dailyChapters, goal.dailyChapters, 100);
  goal.weeklyChapters = clamp(body.weeklyChapters, goal.weeklyChapters, 500);
  goal.monthlyChapters = clamp(body.monthlyChapters, goal.monthlyChapters, 2000);
  goal.annualNovels = clamp(body.annualNovels, goal.annualNovels, 500);
  goal.updatedAt = now;
  writeAccountDB(db);

  return NextResponse.json({ goal });
}
