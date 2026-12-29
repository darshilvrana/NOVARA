import { readAccountDB, writeAccountDB } from "./store";
import { emitNotification } from "./notifications";
import type { AchievementDef, AccountDatabase } from "./types";

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: "first-chapter",
    title: "First Page Turned",
    description: "Read your first chapter on Novara.",
    category: "reading",
    target: 1,
    icon: "book",
  },
  {
    id: "ten-chapters",
    title: "Late-Night Reader",
    description: "Read 10 chapters across the archive.",
    category: "reading",
    target: 10,
    icon: "book",
  },
  {
    id: "hundred-chapters",
    title: "Century of Chapters",
    description: "Complete 100 chapters.",
    category: "reading",
    target: 100,
    icon: "trophy",
  },
  {
    id: "first-completed",
    title: "Series Finisher",
    description: "Mark your first novel as Completed in your library.",
    category: "completion",
    target: 1,
    icon: "star",
  },
  {
    id: "streak-7",
    title: "Seven-Day Streak",
    description: "Read on 7 consecutive calendar days.",
    category: "streak",
    target: 7,
    icon: "flame",
  },
  {
    id: "genre-explorer",
    title: "Genre Explorer",
    description: "Read chapters spanning 5 distinct genres.",
    category: "exploration",
    target: 5,
    icon: "compass",
  },
  {
    id: "curator",
    title: "Archive Curator",
    description: "Create 2 custom collections in your account.",
    category: "community",
    target: 2,
    icon: "layers",
  },
  {
    id: "first-review",
    title: "First Critique",
    description: "Publish a review for a novel.",
    category: "community",
    target: 1,
    icon: "message",
  },
];

export function computeReadingStreak(timestamps: string[]): number {
  if (timestamps.length === 0) return 0;
  const days = new Set(timestamps.map((iso) => iso.slice(0, 10)));
  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if user read yesterday but not yet today
  const todayKey = cursor.toISOString().slice(0, 10);
  if (!days.has(todayKey)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function getAchievementProgressMap(db: AccountDatabase, userId: string): Record<string, number> {
  const userEvents = db.events.filter((e) => e.userId === userId);
  const completedChapterKeys = new Set(
    userEvents.filter((e) => e.completedChapter).map((e) => `${e.novelSlug}:${e.chapterNumber}`)
  );
  const distinctGenres = new Set(userEvents.flatMap((e) => e.genres));
  const completedNovels = db.library.filter((l) => l.userId === userId && l.category === "completed").length;
  const collections = db.collections.filter((c) => c.userId === userId).length;
  const reviews = db.reviews.filter((r) => r.userId === userId).length;
  const streak = computeReadingStreak(userEvents.map((e) => e.timestamp));

  return {
    "first-chapter": completedChapterKeys.size,
    "ten-chapters": completedChapterKeys.size,
    "hundred-chapters": completedChapterKeys.size,
    "first-completed": completedNovels,
    "streak-7": streak,
    "genre-explorer": distinctGenres.size,
    curator: collections,
    "first-review": reviews,
  };
}

export function evaluateAchievementsForUser(userId: string): string[] {
  const db = readAccountDB();
  const progress = getAchievementProgressMap(db, userId);
  const existing = new Set(
    db.achievements.filter((a) => a.userId === userId).map((a) => a.achievementId)
  );
  const newlyUnlocked: AchievementDef[] = [];

  for (const def of ACHIEVEMENTS) {
    if (existing.has(def.id)) continue;
    if ((progress[def.id] ?? 0) >= def.target) {
      db.achievements.push({
        userId,
        achievementId: def.id,
        unlockedAt: new Date().toISOString(),
      });
      newlyUnlocked.push(def);
    }
  }

  if (newlyUnlocked.length > 0) {
    writeAccountDB(db);
    for (const def of newlyUnlocked) {
      emitNotification({
        userId,
        category: "reading",
        title: `Achievement unlocked: ${def.title}`,
        description: def.description,
        href: "/achievements",
        dedupeKey: `ach:${def.id}`,
      });
    }
  }

  return newlyUnlocked.map((a) => a.id);
}
