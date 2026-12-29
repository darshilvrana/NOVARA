import crypto from "node:crypto";
import type { Express } from "express";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  collections,
  createServerlessDb,
  libraryEntries,
  notifications,
  novels,
  novelFollows,
  publishedChapters,
  readingProgress,
  reviews,
  sourceHealth,
} from "@novara/database";
import { slugifyText } from "@novara/shared";
import { collectionSchema, createPublishedChapterSchema, reviewSchema } from "@novara/validation";
import { requireAuth, type AuthedRequest } from "./middleware";

export function registerUserAndCommunityRoutes(app: Express) {
  app.get("/api/v1/library", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      const rows = await db
        .select()
        .from(libraryEntries)
        .where(eq(libraryEntries.userId, req.user!.id))
        .orderBy(desc(libraryEntries.updatedAt));
      res.json({ entries: rows });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/notifications", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      const list = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.user!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(100);
      const unreadCount = list.filter((n) => !n.readAt).length;
      res.json({ notifications: list, unreadCount });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/api/v1/notifications", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      const { id, markAllRead } = (req.body || {}) as { id?: string; markAllRead?: boolean };
      if (markAllRead) {
        await db
          .update(notifications)
          .set({ readAt: new Date() })
          .where(and(eq(notifications.userId, req.user!.id), isNull(notifications.readAt)));
      } else if (id) {
        await db
          .update(notifications)
          .set({ readAt: new Date() })
          .where(and(eq(notifications.id, id), eq(notifications.userId, req.user!.id)));
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/reviews", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = reviewSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      const db = createServerlessDb();
      const [row] = await db
        .insert(reviews)
        .values({
          userId: req.user!.id,
          ...parsed.data,
        })
        .onConflictDoUpdate({
          target: [reviews.userId, reviews.novelId],
          set: {
            rating: parsed.data.rating,
            title: parsed.data.title,
            body: parsed.data.body,
            hasSpoilers: parsed.data.hasSpoilers,
            updatedAt: new Date(),
          },
        })
        .returning();
      res.status(201).json({ review: row });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/collections", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = collectionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      const db = createServerlessDb();
      const slug = `${slugifyText(parsed.data.name)}-${crypto.randomBytes(2).toString("hex")}`;
      const [row] = await db
        .insert(collections)
        .values({
          ownerUserId: req.user!.id,
          slug,
          ...parsed.data,
        })
        .returning();
      res.status(201).json({ collection: row });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/progress", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const { novelId, lastChapterNumber, scrollPercent = 0, durationSeconds = 0 } = (req.body || {}) as {
        novelId?: string;
        lastChapterNumber?: number;
        scrollPercent?: number;
        durationSeconds?: number;
      };
      if (!novelId || typeof lastChapterNumber !== "number" || lastChapterNumber < 1) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "novelId and valid lastChapterNumber are required." } });
      }
      const db = createServerlessDb();
      const [row] = await db
        .insert(readingProgress)
        .values({
          userId: req.user!.id,
          novelId,
          lastChapterNumber,
          scrollPercent: Math.max(0, Math.min(100, scrollPercent)),
          totalDurationSeconds: Math.max(0, durationSeconds),
        })
        .onConflictDoUpdate({
          target: [readingProgress.userId, readingProgress.novelId],
          set: {
            lastChapterNumber,
            scrollPercent: Math.max(0, Math.min(100, scrollPercent)),
            updatedAt: new Date(),
          },
        })
        .returning();
      res.json({ progress: row });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/publish/works/:id/chapters", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = createPublishedChapterSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      const db = createServerlessDb();
      const [novel] = await db.select().from(novels).where(eq(novels.id, String(req.params.id))).limit(1);
      if (!novel) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Work not found." } });
      if (novel.ownerUserId !== req.user!.id) return res.status(403).json({ error: { code: "FORBIDDEN", message: "Not owner." } });
      if (novel.kind === "external_discovery") {
        return res.status(403).json({
          error: { code: "RIGHTS_VIOLATION", message: "External discovery listings cannot host public chapters on NOVARA." },
        });
      }

      const existing = await db.select({ number: publishedChapters.number }).from(publishedChapters).where(eq(publishedChapters.novelId, novel.id));
      const nextNum = parsed.data.number ?? (existing.length ? Math.max(...existing.map((c) => c.number)) + 1 : 1);
      const escaped = parsed.data.rawContent.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const contentHtml = escaped.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p}</p>`).join("\n") || "<p></p>";
      const wordCount = parsed.data.rawContent.trim().split(/\s+/).filter(Boolean).length;
      const contentHash = crypto.createHash("sha256").update(contentHtml).digest("hex");

      const [chapter] = await db
        .insert(publishedChapters)
        .values({
          novelId: novel.id,
          number: nextNum,
          title: parsed.data.title,
          contentHtml,
          contentHash,
          wordCount,
          status: parsed.data.status,
          publishedAt: parsed.data.status === "published" ? new Date() : null,
        })
        .returning();

      if (parsed.data.status === "published" && novel.workflowStatus === "published") {
        const followers = await db.select().from(novelFollows).where(eq(novelFollows.novelId, novel.id));
        for (const f of followers) {
          if (f.userId === req.user!.id) continue;
          await db
            .insert(notifications)
            .values({
              userId: f.userId,
              category: "novel_update",
              title: `New chapter: ${novel.title}`,
              description: `Chapter ${chapter.number} — ${chapter.title} is now available on NOVARA.`,
              href: `/catalog/${novel.slug}/chapter/${chapter.number}`,
              dedupeKey: `new-ch:${novel.id}:${chapter.number}`,
            })
            .onConflictDoNothing();
        }
      }

      res.status(201).json({ chapter });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/adapters/health", async (_req, res, next) => {
    try {
      const db = createServerlessDb();
      const rows = await db.select().from(sourceHealth);
      res.json({ health: rows });
    } catch (err) {
      next(err);
    }
  });
}
