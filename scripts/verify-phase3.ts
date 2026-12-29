import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, count, eq } from "drizzle-orm";
import * as schema from "../packages/database/src/schema";
import { runLocalDataMigration } from "../packages/database/src/migrate-local";
import { seedEditorialCatalog } from "../packages/database/src/seed-editorial";
import { evaluateAchievementsInDb, emitNotificationInDb } from "../src/lib/db/helpers";

const results: { name: string; ok: boolean; detail: string }[] = [];

async function test(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || "OK";
    results.push({ name, ok: true, detail });
    console.log(`PASS  ${name} — ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail: msg });
    console.error(`FAIL  ${name} — ${msg}`);
  }
}

async function main() {
  const pglite = new PGlite();
  const db = drizzle(pglite, { schema });

  try {
    await test("Migrations 0000 + 0001 + 0002 apply cleanly forward on PostgreSQL", async () => {
      const migDir = path.resolve(process.cwd(), "packages/database/drizzle");
      const files = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
      assert.ok(files.length >= 3, `Expected >=3 migrations, got ${files.join(",")}`);

      for (const file of files) {
        const sqlText = fs.readFileSync(path.join(migDir, file), "utf8");
        for (const stmt of sqlText.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) {
          await pglite.exec(stmt);
        }
      }
      const cols = await pglite.query<{ c: string }>(
        `SELECT COUNT(*) AS c FROM information_schema.columns WHERE table_name = 'novels' AND column_name IN ('is_editorial','popularity_rank','editorial_meta')`
      );
      assert.equal(Number(cols.rows[0].c), 3);
      return `applied=${files.join(",")}`;
    });

    await test("Editorial catalog + achievement seed is 100% idempotent across repeated runs", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r1 = await seedEditorialCatalog(db as any);
      assert.equal(r1.upsertedNovels, 12);
      assert.equal(r1.upsertedAchievements, 8);
      assert.equal(r1.afterNovels, 12);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r2 = await seedEditorialCatalog(db as any);
      assert.equal(r2.beforeNovels, 12);
      assert.equal(r2.afterNovels, 12);
      return `novels=12 (idempotent), achievements=8`;
    });

    await test("Existing .novara-data (spectar + WuxiaBox) imports cleanly alongside editorial seed", async () => {
      const dataDir = path.resolve(process.cwd(), ".novara-data");
      const rep = await runLocalDataMigration(
        { dataDir, mode: "apply", backup: false, legacyOwnerUsername: "spectar" },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        db as any
      );
      assert.equal(rep.errors.length, 0);
      assert.equal(rep.applied.usersInserted, 1);
      assert.equal(rep.applied.privateChaptersInserted, 100);
      assert.equal(rep.applied.sharedChaptersInserted, 100);
      assert.equal(rep.afterCounts!.novels, 13); // 12 editorial + 1 WuxiaBox discovery

      // Verify external discovery novel has ZERO published_chapters (strict rights check)
      const [wuxia] = await db
        .select()
        .from(schema.novels)
        .where(eq(schema.novels.kind, "external_discovery"))
        .limit(1);
      const [{ pubCh }] = await db
        .select({ pubCh: count() })
        .from(schema.publishedChapters)
        .where(eq(schema.publishedChapters.novelId, wuxia.id));
      assert.equal(Number(pubCh), 0);
      return `totalNovels=13, wuxiaPublishedCh=0, privateCh=100`;
    });

    await test("Full PostgreSQL secondary feature flow: library, history, goals, achievements, collections, reviews, reports", async () => {
      const [spectar] = await db.select().from(schema.users).where(eq(schema.users.username, "spectar"));
      const [editorial] = await db.select().from(schema.novels).where(eq(schema.novels.slug, "nine-suns-over-ashvale"));
      assert.ok(spectar && editorial);

      // Create second user B
      const [userB] = await db
        .insert(schema.users)
        .values({
          email: "readerb@example.com",
          username: "readerb",
          displayName: "Reader B",
          passwordHash: "h",
          passwordSalt: "s",
        })
        .returning();

      // Library + reading session + progress + history
      await db.insert(schema.libraryEntries).values({
        userId: userB.id,
        novelId: editorial.id,
        status: "reading",
        isFavorite: true,
        priority: 2,
      });
      await db.insert(schema.readingProgress).values({
        userId: userB.id,
        novelId: editorial.id,
        lastChapterNumber: 1,
        scrollPercent: 100,
        totalDurationSeconds: 180,
      });
      await db.insert(schema.readingHistory).values({
        userId: userB.id,
        novelId: editorial.id,
        chapterNumber: 1,
        chapterTitle: "Chapter 1",
        progressPct: 100,
        durationSeconds: 180,
      });
      await db.insert(schema.readingSessions).values({
        userId: userB.id,
        novelId: editorial.id,
        chapterNumber: 1,
        durationSeconds: 180,
        completed: true,
      });

      // Evaluate achievement unlock twice (must unlock once, zero duplicates!)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const u1 = await evaluateAchievementsInDb(db as any, userB.id);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const u2 = await evaluateAchievementsInDb(db as any, userB.id);
      assert.ok(u1.includes("first-chapter"), `Expected first-chapter unlock, got ${u1.join(",")}`);
      assert.equal(u2.length, 0, "Repeated achievement evaluation must not duplicate unlocks");

      // Private collection + collection novel FK
      const [privCol] = await db
        .insert(schema.collections)
        .values({
          ownerUserId: userB.id,
          slug: `readerb-private-${crypto.randomBytes(2).toString("hex")}`,
          name: "Private Gems",
          isPublic: false,
        })
        .returning();
      await db.insert(schema.collectionNovels).values({
        collectionId: privCol.id,
        novelId: editorial.id,
        position: 0,
      });

      // Review + reaction + deduped notification
      const [rev] = await db
        .insert(schema.reviews)
        .values({
          userId: userB.id,
          novelId: editorial.id,
          rating: 5,
          title: "Gripping opening",
          body: "Strong pacing and world-building across the opening chapters.",
        })
        .returning();
      await db.insert(schema.reviewReactions).values({ reviewId: rev.id, userId: spectar.id });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await emitNotificationInDb(db as any, {
        userId: userB.id,
        category: "community",
        title: "Helpful reaction",
        description: "spectar liked your review",
        dedupeKey: `react:${rev.id}:${spectar.id}`,
      });

      // Moderation report
      await db.insert(schema.moderationReports).values({
        reporterUserId: spectar.id,
        targetType: "novel",
        targetId: editorial.id,
        reason: "metadata_error",
        details: "Verification check report entry.",
      });

      const [{ achCnt }] = await db
        .select({ achCnt: count() })
        .from(schema.userAchievements)
        .where(eq(schema.userAchievements.userId, userB.id));
      const [{ pubColsVisibleToA }] = await db
        .select({ pubColsVisibleToA: count() })
        .from(schema.collections)
        .where(and(eq(schema.collections.ownerUserId, userB.id), eq(schema.collections.isPublic, true)));

      assert.equal(Number(achCnt), 1);
      assert.equal(Number(pubColsVisibleToA), 0);
      return `unlocked=${u1.join(",")}, repeat=0, privColHidden=true`;
    });
  } finally {
    await pglite.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nPHASE 3 PARITY SUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
