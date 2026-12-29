import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import {
  chapterRevisions,
  novelFollows,
  novels,
  publishedChapters,
  sharedChapterIndex,
} from "@novara/database/serverless";
import { normalizeTitle } from "@novara/shared";
import { getAuthContext } from "@/lib/account/auth";
import {
  notifyFollowersOfNewChapter,
  readPublishingDB,
  sanitizeAuthorChapterHtml,
  syncWorkToPublicCatalog,
  writePublishingDB,
} from "@/lib/publishing/store";
import type { PublishedChapter } from "@/lib/publishing/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { emitNotificationInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    number?: number;
    title?: string;
    rawContent?: string;
    status?: "draft" | "scheduled" | "published";
    scheduledFor?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const title = (body.title || "").trim();
  const rawContent = body.rawContent || "";
  if (!title || rawContent.trim().length < 10) {
    return NextResponse.json(
      { error: "Chapter title and at least 10 characters of content are required." },
      { status: 400 }
    );
  }

  const { html, wordCount } = sanitizeAuthorChapterHtml(rawContent);
  const status = body.status === "published" ? "published" : body.status === "scheduled" ? "scheduled" : "draft";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.id, id)).limit(1);
    if (!novel) return NextResponse.json({ error: "Work not found" }, { status: 404 });
    if (novel.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (novel.kind === "external_discovery") {
      return NextResponse.json(
        { error: "External discovery listings cannot host public chapters." },
        { status: 403 }
      );
    }

    const existing = await db.select({ number: publishedChapters.number }).from(publishedChapters).where(eq(publishedChapters.novelId, novel.id));
    const nextNum =
      typeof body.number === "number" && body.number >= 1
        ? Math.floor(body.number)
        : (existing.length ? Math.max(...existing.map((c) => c.number)) : 0) + 1;

    const hash = crypto.createHash("sha256").update(html).digest("hex");
    const now = new Date();
    const [chapter] = await db
      .insert(publishedChapters)
      .values({
        novelId: novel.id,
        number: nextNum,
        title: title.slice(0, 160),
        contentHtml: html,
        contentHash: hash,
        wordCount,
        status,
        scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
        publishedAt: status === "published" ? now : null,
      })
      .returning();

    await db.insert(chapterRevisions).values({
      chapterId: chapter.id,
      revisionNumber: 1,
      title: chapter.title,
      contentHtml: html,
      contentHash: hash,
      editedByUserId: ctx.user.id,
    });

    if (status === "published") {
      await db
        .insert(sharedChapterIndex)
        .values({
          novelId: novel.id,
          adapterId: "novara",
          chapterNumber: chapter.number,
          chapterIndex: chapter.number,
          title: chapter.title,
          sourceUrl: `/catalog/${novel.slug}/chapter/${chapter.number}`,
          canonicalKey: `${chapter.number}:${normalizeTitle(chapter.title).slice(0, 48)}`,
          wordCount: chapter.wordCount,
          hasAuthorizedContent: true,
        })
        .onConflictDoNothing();

      const pubCountRows = await db
        .select({ number: publishedChapters.number, title: publishedChapters.title })
        .from(publishedChapters)
        .where(and(eq(publishedChapters.novelId, novel.id), eq(publishedChapters.status, "published")));

      await db
        .update(novels)
        .set({
          totalIndexedChapters: pubCountRows.length,
          latestChapterNumber: chapter.number,
          latestChapterTitle: chapter.title,
          updatedAt: now,
        })
        .where(eq(novels.id, novel.id));

      if (novel.workflowStatus === "published") {
        const followers = await db.select().from(novelFollows).where(eq(novelFollows.novelId, novel.id));
        for (const f of followers) {
          if (f.userId === ctx.user.id) continue;
          await emitNotificationInDb(db, {
            userId: f.userId,
            category: "novel_update",
            title: `New chapter: ${novel.title}`,
            description: `Chapter ${chapter.number} — ${chapter.title} is now available to read on NOVARA.`,
            href: `/catalog/${novel.slug}/chapter/${chapter.number}`,
            dedupeKey: `new-ch:${novel.id}:${chapter.number}`,
          });
        }
      }
    }

    return NextResponse.json({ chapter }, { status: 201 });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });
  if (work.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const existingNums = db.chapters.filter((c) => c.workId === work.id).map((c) => c.number);
  const nextNum =
    typeof body.number === "number" && body.number >= 1
      ? Math.floor(body.number)
      : (existingNums.length ? Math.max(...existingNums) : 0) + 1;

  const now = new Date().toISOString();
  const chapter: PublishedChapter = {
    id: crypto.randomUUID(),
    workId: work.id,
    number: nextNum,
    title: title.slice(0, 160),
    contentHtml: html,
    wordCount,
    status,
    scheduledFor: body.scheduledFor ?? null,
    revisionCount: 1,
    publishedAt: status === "published" ? now : null,
    createdAt: now,
    updatedAt: now,
  };

  db.chapters.push(chapter);
  work.updatedAt = now;
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);

  if (status === "published" && work.workflowStatus === "published") {
    notifyFollowersOfNewChapter(work, chapter);
  }

  return NextResponse.json({ chapter }, { status: 201 });
}
