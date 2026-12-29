import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { novels, novelSources, sourceScanHistory } from "@novara/database/serverless";
import { getAvailabilityForKind } from "@novara/shared";
import { readCatalogDB, toPublicSharedNovelView } from "@/lib/catalog/store";
import type { CatalogKind } from "@/lib/catalog/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind") as CatalogKind | "all" | null;
  const source = (searchParams.get("source") || "").toLowerCase();
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const sort = searchParams.get("sort") || "recent";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(novels)
      .where(eq(novels.workflowStatus, "published"))
      .orderBy(desc(novels.updatedAt));

    const allSources = await db.select().from(novelSources);
    const scans = await db
      .select()
      .from(sourceScanHistory)
      .orderBy(desc(sourceScanHistory.scannedAt))
      .limit(20);

    let views = rows.map((r) => {
      const avail = getAvailabilityForKind(r.kind);
      const rSources = allSources.filter((s) => s.novelId === r.id);
      const primary = rSources[0] ?? null;
      return {
        id: r.id,
        slug: r.slug,
        kind: r.kind,
        badge: avail.badge,
        actionLabel: avail.actionLabel,
        readableOnNovara: avail.readableOnNovara,
        title: r.title,
        author: r.author,
        description: r.description,
        coverUrl: r.coverUrl,
        genres: r.genres ?? [],
        tags: r.tags ?? [],
        language: r.language,
        status: r.publicationStatus,
        incompleteMetadata: r.incompleteMetadata,
        primarySourceName: primary?.adapterName ?? (r.kind === "original" ? "NOVARA Original" : null),
        primarySourceUrl: primary?.sourceUrl ?? null,
        sources: rSources.map((s) => ({
          adapterId: s.adapterId,
          adapterName: s.adapterName,
          sourceUrl: s.sourceUrl,
          available: s.available,
          lastVerifiedAt: s.lastVerifiedAt?.toISOString() ?? r.createdAt.toISOString(),
        })),
        totalIndexedChapters: r.totalIndexedChapters,
        latestChapterNumber: r.latestChapterNumber,
        latestChapterTitle: r.latestChapterTitle,
        discoveryCount: r.discoveryCount,
        followCount: r.followCount,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        lastVerifiedAt: (r.lastVerifiedAt ?? r.updatedAt).toISOString(),
      };
    });

    if (kind && kind !== "all") views = views.filter((v) => v.kind === kind);
    if (source && source !== "all") {
      views = views.filter((v) => v.sources.some((s) => s.adapterId.toLowerCase() === source));
    }
    if (q) {
      views = views.filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.author.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          v.genres.some((g) => g.toLowerCase().includes(q))
      );
    }
    if (sort === "popular") {
      views.sort((a, b) => b.discoveryCount + b.followCount - (a.discoveryCount + a.followCount));
    } else if (sort === "chapters") {
      views.sort((a, b) => b.totalIndexedChapters - a.totalIndexedChapters);
    }

    return NextResponse.json({ novels: views, total: views.length, scans });
  }

  const db = readCatalogDB();
  let list = db.novels;

  if (kind && kind !== "all") {
    list = list.filter((n) => n.kind === kind);
  }
  if (source && source !== "all") {
    list = list.filter((n) => n.sources.some((s) => s.adapterId.toLowerCase() === source));
  }
  if (q) {
    list = list.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q) ||
        n.description.toLowerCase().includes(q) ||
        n.genres.some((g) => g.toLowerCase().includes(q))
    );
  }

  const views = list.map(toPublicSharedNovelView);
  if (sort === "popular") {
    views.sort((a, b) => b.discoveryCount + b.followCount - (a.discoveryCount + a.followCount));
  } else if (sort === "chapters") {
    views.sort((a, b) => b.totalIndexedChapters - a.totalIndexedChapters);
  } else {
    views.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  return NextResponse.json({
    novels: views,
    total: views.length,
    scans: db.scans.slice(0, 20),
  });
}
