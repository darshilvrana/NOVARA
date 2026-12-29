import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { novels, publishedChapters, rightsDeclarations } from "@novara/database/serverless";
import { normalizeTitle } from "@novara/shared";
import { getAuthContext } from "@/lib/account/auth";
import { readPublishingDB, syncWorkToPublicCatalog, writePublishingDB } from "@/lib/publishing/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.id, id)).limit(1);
    if (!novel) return NextResponse.json({ error: "Work not found" }, { status: 404 });

    const isOwner = ctx?.user.id === novel.ownerUserId;
    if (novel.workflowStatus !== "published" && !isOwner) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chRows = await db
      .select()
      .from(publishedChapters)
      .where(
        isOwner
          ? eq(publishedChapters.novelId, novel.id)
          : and(eq(publishedChapters.novelId, novel.id), eq(publishedChapters.status, "published"))
      )
      .orderBy(asc(publishedChapters.number));

    const [rights] = await db.select().from(rightsDeclarations).where(eq(rightsDeclarations.novelId, novel.id)).limit(1);

    return NextResponse.json({
      work: {
        id: novel.id,
        slug: novel.slug,
        ownerUserId: novel.ownerUserId,
        ownerDisplayName: novel.author,
        kind: novel.kind,
        title: novel.title,
        synopsis: novel.description,
        coverUrl: novel.coverUrl,
        genres: novel.genres,
        tags: novel.tags,
        language: novel.language,
        contentWarnings: novel.contentWarnings,
        publicationStatus: novel.publicationStatus,
        workflowStatus: novel.workflowStatus,
        rightsConfirmed: true,
        rightsStatement: rights?.declarationText ?? "",
        sourceAttribution: rights?.sourceAttribution ?? "",
        createdAt: novel.createdAt.toISOString(),
        updatedAt: novel.updatedAt.toISOString(),
      },
      chapters: chRows.map((c) => ({
        id: c.id,
        workId: c.novelId,
        number: c.number,
        title: c.title,
        contentHtml: c.contentHtml,
        wordCount: c.wordCount,
        status: c.status,
        scheduledFor: c.scheduledFor?.toISOString() ?? null,
        revisionCount: c.revisionCount,
        publishedAt: c.publishedAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
      isOwner,
    });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });

  const isOwner = ctx?.user.id === work.ownerUserId;
  if (work.workflowStatus !== "published" && !isOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const chapters = db.chapters
    .filter((c) => c.workId === work.id && (isOwner || c.status === "published"))
    .sort((a, b) => a.number - b.number);

  return NextResponse.json({ work, chapters, isOwner });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: Partial<{
    title: string;
    synopsis: string;
    coverUrl: string;
    genres: string[];
    tags: string[];
    language: string;
    contentWarnings: string[];
    publicationStatus: "Ongoing" | "Completed" | "Hiatus";
    workflowStatus: "draft" | "published" | "archived";
    rightsStatement: string;
    sourceAttribution: string;
  }>;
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

    const patch: Partial<typeof novels.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.title === "string" && body.title.trim().length >= 2) {
      patch.title = body.title.trim().slice(0, 120);
      patch.normalizedTitle = normalizeTitle(patch.title);
    }
    if (typeof body.synopsis === "string") patch.description = body.synopsis.trim().slice(0, 3000);
    if (typeof body.coverUrl === "string" && (!body.coverUrl.trim() || /^https?:\/\//i.test(body.coverUrl.trim()))) {
      patch.coverUrl = body.coverUrl.trim();
    }
    if (Array.isArray(body.genres)) patch.genres = body.genres.slice(0, 6);
    if (Array.isArray(body.tags)) patch.tags = body.tags.slice(0, 12);
    if (typeof body.language === "string" && body.language.trim()) patch.language = body.language.trim();
    if (Array.isArray(body.contentWarnings)) patch.contentWarnings = body.contentWarnings.slice(0, 8);
    if (body.publicationStatus) patch.publicationStatus = body.publicationStatus;
    if (body.workflowStatus) patch.workflowStatus = body.workflowStatus;

    const [updated] = await db.update(novels).set(patch).where(eq(novels.id, novel.id)).returning();
    return NextResponse.json({ work: updated });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });
  if (work.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (typeof body.title === "string" && body.title.trim().length >= 2) work.title = body.title.trim().slice(0, 120);
  if (typeof body.synopsis === "string") work.synopsis = body.synopsis.trim().slice(0, 3000);
  if (typeof body.coverUrl === "string" && (!body.coverUrl.trim() || /^https?:\/\//i.test(body.coverUrl.trim()))) {
    work.coverUrl = body.coverUrl.trim();
  }
  if (Array.isArray(body.genres)) work.genres = body.genres.slice(0, 6);
  if (Array.isArray(body.tags)) work.tags = body.tags.slice(0, 12);
  if (typeof body.language === "string" && body.language.trim()) work.language = body.language.trim();
  if (Array.isArray(body.contentWarnings)) work.contentWarnings = body.contentWarnings.slice(0, 8);
  if (body.publicationStatus) work.publicationStatus = body.publicationStatus;
  if (body.workflowStatus) work.workflowStatus = body.workflowStatus;
  if (typeof body.rightsStatement === "string") work.rightsStatement = body.rightsStatement.trim().slice(0, 500);
  if (typeof body.sourceAttribution === "string") work.sourceAttribution = body.sourceAttribution.trim().slice(0, 300);

  work.updatedAt = new Date().toISOString();
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);
  return NextResponse.json({ work });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.id, id)).limit(1);
    if (!novel) return NextResponse.json({ error: "Work not found" }, { status: 404 });
    if (novel.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await db.delete(novels).where(and(eq(novels.id, novel.id), eq(novels.ownerUserId, ctx.user.id)));
    return NextResponse.json({ success: true });
  }

  const db = readPublishingDB();
  const work = db.works.find((w) => w.id === id);
  if (!work) return NextResponse.json({ error: "Work not found" }, { status: 404 });
  if (work.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  db.works = db.works.filter((w) => w.id !== work.id);
  db.chapters = db.chapters.filter((c) => c.workId !== work.id);
  work.workflowStatus = "archived";
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);
  return NextResponse.json({ success: true });
}
