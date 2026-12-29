import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import {
  novelFollows,
  novels,
  novelSources,
  publishedChapters,
  rightsDeclarations,
  sharedChapterIndex,
} from "@novara/database/serverless";
import { getAvailabilityForKind } from "@novara/shared";
import { getAuthContext } from "@/lib/account/auth";
import { readCatalogDB, toPublicSharedNovelView } from "@/lib/catalog/store";
import { readPublishingDB } from "@/lib/publishing/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db
      .select()
      .from(novels)
      .where(and(eq(novels.slug, slug), eq(novels.workflowStatus, "published")))
      .limit(1);

    if (!novel) {
      return NextResponse.json({ error: "Catalog listing not found" }, { status: 404 });
    }

    const sources = await db.select().from(novelSources).where(eq(novelSources.novelId, novel.id));
    const [rights] = await db
      .select()
      .from(rightsDeclarations)
      .where(eq(rightsDeclarations.novelId, novel.id))
      .limit(1);

    const followRow = ctx
      ? (
          await db
            .select()
            .from(novelFollows)
            .where(and(eq(novelFollows.novelId, novel.id), eq(novelFollows.userId, ctx.user.id)))
            .limit(1)
        )[0]
      : null;

    // Metadata + fingerprint index ONLY — NEVER raw private chapter text
    const chIdx = await db
      .select()
      .from(sharedChapterIndex)
      .where(eq(sharedChapterIndex.novelId, novel.id))
      .orderBy(asc(sharedChapterIndex.chapterNumber), asc(sharedChapterIndex.chapterIndex));

    const readable = novel.kind === "original" || novel.kind === "authorized_import";
    let readableChapters: { number: number; title: string; wordCount: number; publishedAt: string | null }[] = [];
    if (readable) {
      const pubRows = await db
        .select({
          number: publishedChapters.number,
          title: publishedChapters.title,
          wordCount: publishedChapters.wordCount,
          publishedAt: publishedChapters.publishedAt,
        })
        .from(publishedChapters)
        .where(and(eq(publishedChapters.novelId, novel.id), eq(publishedChapters.status, "published")))
        .orderBy(asc(publishedChapters.number));

      readableChapters = pubRows.map((c) => ({
        number: c.number,
        title: c.title,
        wordCount: c.wordCount,
        publishedAt: c.publishedAt?.toISOString() ?? null,
      }));
    }

    const avail = getAvailabilityForKind(novel.kind);
    const primary = sources[0] ?? null;

    return NextResponse.json({
      novel: {
        id: novel.id,
        slug: novel.slug,
        kind: novel.kind,
        badge: avail.badge,
        actionLabel: avail.actionLabel,
        readableOnNovara: avail.readableOnNovara,
        title: novel.title,
        author: novel.author,
        description: novel.description,
        coverUrl: novel.coverUrl,
        genres: novel.genres ?? [],
        tags: novel.tags ?? [],
        language: novel.language,
        status: novel.publicationStatus,
        incompleteMetadata: novel.incompleteMetadata,
        primarySourceName: primary?.adapterName ?? (novel.kind === "original" ? "NOVARA Original" : null),
        primarySourceUrl: primary?.sourceUrl ?? null,
        sources: sources.map((s) => ({
          adapterId: s.adapterId,
          adapterName: s.adapterName,
          sourceUrl: s.sourceUrl,
          available: s.available,
          lastVerifiedAt: (s.lastVerifiedAt ?? novel.createdAt).toISOString(),
        })),
        totalIndexedChapters: novel.totalIndexedChapters,
        latestChapterNumber: novel.latestChapterNumber,
        latestChapterTitle: novel.latestChapterTitle,
        discoveryCount: novel.discoveryCount,
        followCount: novel.followCount,
        createdAt: novel.createdAt.toISOString(),
        updatedAt: novel.updatedAt.toISOString(),
        lastVerifiedAt: (novel.lastVerifiedAt ?? novel.updatedAt).toISOString(),
      },
      rightsStatus: rights?.status ?? "metadata_only",
      rightsStatement:
        rights?.declarationText ??
        "External source discovery listing — metadata and source attribution only.",
      following: Boolean(followRow),
      chapterIndex: chIdx.map((c) => ({
        number: c.chapterNumber,
        index: c.chapterIndex,
        title: c.title,
        sourceUrl: c.sourceUrl,
        wordCount: c.wordCount,
        available: c.available,
        hasAuthorizedContent: c.hasAuthorizedContent,
        lastVerifiedAt: c.lastVerifiedAt.toISOString(),
      })),
      readableChapters,
    });
  }

  const db = readCatalogDB();
  const novel = db.novels.find((n) => n.slug === slug);
  if (!novel) {
    return NextResponse.json({ error: "Catalog listing not found" }, { status: 404 });
  }

  const view = toPublicSharedNovelView(novel);
  const following = ctx
    ? db.follows.some((f) => f.userId === ctx.user.id && (f.novelId === novel.id || f.novelSlug === novel.slug))
    : false;

  const readable = novel.kind === "original" || novel.kind === "authorized_import";
  let publishedChaptersList: { number: number; title: string; wordCount: number; publishedAt: string | null }[] = [];
  if (readable) {
    const pubDB = readPublishingDB();
    publishedChaptersList = pubDB.chapters
      .filter((c) => c.workId === novel.id && c.status === "published")
      .sort((a, b) => a.number - b.number)
      .map((c) => ({
        number: c.number,
        title: c.title,
        wordCount: c.wordCount,
        publishedAt: c.publishedAt,
      }));
  }

  return NextResponse.json({
    novel: view,
    rightsStatus: novel.rights.status,
    rightsStatement: novel.rights.declarationText,
    following,
    chapterIndex: novel.chapterIndex.map((c) => ({
      number: c.number,
      index: c.index,
      title: c.title,
      sourceUrl: c.sourceUrl,
      wordCount: c.wordCount,
      available: c.available,
      hasAuthorizedContent: c.hasAuthorizedContent,
      lastVerifiedAt: c.lastVerifiedAt,
    })),
    readableChapters: publishedChaptersList,
  });
}
