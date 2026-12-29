import { NextResponse } from "next/server";
import { asc, eq, or } from "drizzle-orm";
import { novels, novelSources, sharedChapterIndex } from "@novara/database/serverless";
import {
  extractSourceNovelId,
  getAvailabilityForKind,
  normalizeNovelUrlForIdentity,
  normalizeTitle,
} from "@novara/shared";
import { detectAdapter } from "@/lib/scraper/registry";
import { findCanonicalMatch, readCatalogDB, toPublicSharedNovelView } from "@/lib/catalog/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { getHealthMapInDb } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { url?: string; title?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.url) return NextResponse.json({ error: "URL is required" }, { status: 400 });
  const { info } = detectAdapter(body.url);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const healthMap = await getHealthMapInDb(db);
    const enrichedInfo = { ...info, health: healthMap[info.id] ?? info.health };
    const normUrl = normalizeNovelUrlForIdentity(body.url);
    const srcId = extractSourceNovelId(body.url, info.id);

    const conds = [eq(novelSources.canonicalUrl, normUrl), eq(novelSources.sourceUrl, body.url)];
    if (srcId) conds.push(eq(novelSources.sourceNovelId, srcId));

    const [srcHit] = await db
      .select({ novelId: novelSources.novelId })
      .from(novelSources)
      .where(or(...conds))
      .limit(1);

    let novel = srcHit
      ? (await db.select().from(novels).where(eq(novels.id, srcHit.novelId)).limit(1))[0]
      : undefined;
    let matchedBy: "url" | "source_id" | "title" = srcHit ? "url" : "title";

    if (!novel && body.title) {
      const normTitle = normalizeTitle(body.title);
      if (normTitle.length >= 4) {
        novel = (await db.select().from(novels).where(eq(novels.normalizedTitle, normTitle)).limit(1))[0];
        matchedBy = "title";
      }
    }

    if (!novel) {
      return NextResponse.json({ matched: false, adapter: enrichedInfo });
    }

    const [sources, idx] = await Promise.all([
      db.select().from(novelSources).where(eq(novelSources.novelId, novel.id)),
      db
        .select({
          sourceUrl: sharedChapterIndex.sourceUrl,
          chapterNumber: sharedChapterIndex.chapterNumber,
        })
        .from(sharedChapterIndex)
        .where(eq(sharedChapterIndex.novelId, novel.id))
        .orderBy(asc(sharedChapterIndex.chapterNumber)),
    ]);

    const avail = getAvailabilityForKind(novel.kind);
    const primary = sources[0] ?? null;

    return NextResponse.json({
      matched: true,
      matchedBy,
      adapter: enrichedInfo,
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
        primarySourceName: primary?.adapterName ?? null,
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
      indexedChapterUrls: idx.map((c) => c.sourceUrl),
      indexedChapterNumbers: idx.map((c) => c.chapterNumber),
    });
  }

  const db = readCatalogDB();
  const match = findCanonicalMatch(db, body.url, info.id, body.title);

  if (!match) {
    return NextResponse.json({ matched: false, adapter: info });
  }

  return NextResponse.json({
    matched: true,
    matchedBy: match.matchedBy,
    adapter: info,
    novel: toPublicSharedNovelView(match.record),
    indexedChapterUrls: match.record.chapterIndex.map((c) => c.sourceUrl),
    indexedChapterNumbers: match.record.chapterIndex.map((c) => c.number),
  });
}
