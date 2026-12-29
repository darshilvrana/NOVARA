import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { userAchievements } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB } from "@/lib/account/store";
import {
  ACHIEVEMENTS,
  evaluateAchievementsForUser,
  getAchievementProgressMap,
} from "@/lib/account/achievements";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { evaluateAchievementsInDb, getAchievementProgressMapInDb } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    await evaluateAchievementsInDb(db, ctx.user.id);
    const [progressMap, unlockedRows] = await Promise.all([
      getAchievementProgressMapInDb(db, ctx.user.id),
      db.select().from(userAchievements).where(eq(userAchievements.userId, ctx.user.id)),
    ]);
    const unlockedMap = new Map(unlockedRows.map((u) => [u.achievementKey, u.unlockedAt.toISOString()]));

    const items = ACHIEVEMENTS.map((def) => ({
      ...def,
      progress: Math.min(def.target, progressMap[def.id] ?? 0),
      unlockedAt: unlockedMap.get(def.id) ?? null,
      unlocked: unlockedMap.has(def.id),
    }));

    return NextResponse.json({
      achievements: items,
      unlockedCount: items.filter((i) => i.unlocked).length,
      totalCount: items.length,
    });
  }

  evaluateAchievementsForUser(ctx.user.id);
  const db = readAccountDB();
  const progressMap = getAchievementProgressMap(db, ctx.user.id);
  const unlockedMap = new Map(
    db.achievements.filter((a) => a.userId === ctx.user.id).map((a) => [a.achievementId, a.unlockedAt])
  );

  const items = ACHIEVEMENTS.map((def) => ({
    ...def,
    progress: Math.min(def.target, progressMap[def.id] ?? 0),
    unlockedAt: unlockedMap.get(def.id) ?? null,
    unlocked: unlockedMap.has(def.id),
  }));

  return NextResponse.json({
    achievements: items,
    unlockedCount: items.filter((i) => i.unlocked).length,
    totalCount: items.length,
  });
}
