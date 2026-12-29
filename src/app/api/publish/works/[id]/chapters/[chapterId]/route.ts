import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import {
  chapterRevisions,
  novelFollows,
  novels,
  publishedChapters,
} from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import {
  readPublishingDB,
  sanitizeAuthorChapterHtml,
  syncWorkToPublicCatalog,
  writePublishingDB,
  notifyFollowersOfNewChapter,
} from "@/lib/publishing/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { emitNotificationInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; chapterId: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id, chapterId } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { title?: string; rawContent?: string; status?: "draft" | "scheduled" | "published" };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.id, id)).limit(1);
    if (!novel) return NextResponse.json({ error: "Work not found" }, { status: 404 });
    if (novel.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const [ch] = await db
      .select()
      .from(publishedChapters)
      .where(and(eq(publishedChapters.id, chapterId), eq(publishedChapters.novelId, novel.id)))
      .limit(1);
    if (!ch) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });

    const wasPublished = ch.status === "published";
    const patch: Partial<typeof publishedChapters.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 160);
    if (typeof body.rawContent === "string" && body.rawContent.trim().length > 0) {
      const cleaned = sanitizeAuthorChapterHtml(body.rawContent);
      patch.contentHtml = cleaned.html;
      patch.wordCount = cleaned.wordCount;
      patch.contentHash = crypto.createHash("sha256").update(cleaned.html).digest("hex");
      patch.revisionCount = ch.revisionCount + 1;

      await db.insert(chapterRevisions).values({
        chapterId: ch.id,
        revisionNumber: patch.revisionCount,
        title: patch.title || ch.title,
        contentHtml: cleaned.html,
        contentHash: patch.contentHash,
        editedByUserId: ctx.user.id,
      });
    }
    if (body.status) {
      patch.status = body.status;
      if (body.status === "published" && !ch.publishedAt) patch.publishedAt = new Date();
    }

    const [updated] = await db.update(publishedChapters).set(patch).where(eq(publishedChapters.id, ch.id)).returning();

    if (!wasPublished && updated.status === "published" && novel.workflowStatus === "published") {
      const followers = await db.select().from(novelFollows).where(eq(novelFollows.novelId, novel.id));
      for (const f of followers) {
        if (f.userId === ctx.user.id) continue;
        await emitNotificationInDb(db, {
          userId: f.userId,
          category: "novel_update",
          title: `New chapter: ${novel.title}`,
          description: `Chapter ${updated.number} — ${updated.title} is now available on NOVARA.`,
          href: `/catalog/${novel.slug}/chapter/${updated.number}`,
          dedupeKey: `new-ch:${novel.id}:${updated.number}`,
        });
      }
    }
    return NextResponse.json({ chapter: updated });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });
  if (work.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const ch = db.chapters.find((c) => c.id === chapterId && c.workId === work.id);
  if (!ch) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });

  const wasPublished = ch.status === "published";
  if (typeof body.title === "string" && body.title.trim()) ch.title = body.title.trim().slice(0, 160);
  if (typeof body.rawContent === "string" && body.rawContent.trim().length > 0) {
    const cleaned = sanitizeAuthorChapterHtml(body.rawContent);
    ch.contentHtml = cleaned.html;
    ch.wordCount = cleaned.wordCount;
    ch.revisionCount += 1;
  }
  if (body.status) {
    ch.status = body.status;
    if (body.status === "published" && !ch.publishedAt) ch.publishedAt = new Date().toISOString();
  }
  ch.updatedAt = new Date().toISOString();
  work.updatedAt = ch.updatedAt;
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);

  if (!wasPublished && ch.status === "published" && work.workflowStatus === "published") {
    notifyFollowersOfNewChapter(work, ch);
  }
  return NextResponse.json({ chapter: ch });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; chapterId: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id, chapterId } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.id, id)).limit(1);
    if (!novel) return NextResponse.json({ error: "Work not found" }, { status: 404 });
    if (novel.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await db
      .delete(publishedChapters)
      .where(and(eq(publishedChapters.id, chapterId), eq(publishedChapters.novelId, novel.id)));
    return NextResponse.json({ success: true });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });
  if (work.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  db.chapters = db.chapters.filter((c) => !(c.id === chapterId && c.workId === work.id));
  work.updatedAt = new Date().toISOString();
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);
  return NextResponse.json({ success: true });
}
