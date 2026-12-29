import { NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
import { novels, sourceScanHistory } from "@novara/database/serverless";
import { readCatalogDB } from "@/lib/catalog/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET() {
  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [scans, [agg]] = await Promise.all([
      db.select().from(sourceScanHistory).orderBy(desc(sourceScanHistory.scannedAt)).limit(50),
      db
        .select({
          totalNovels: sql<number>`COUNT(*)::int`,
          totalIndexedChapters: sql<number>`COALESCE(SUM(${novels.totalIndexedChapters}), 0)::int`,
        })
        .from(novels),
    ]);

    return NextResponse.json({
      scans: scans.map((s) => ({
        id: s.id,
        novelId: s.novelId,
        sourceUrl: s.sourceUrl,
        adapterId: s.adapterId,
        adapterName: s.adapterId,
        chaptersFound: s.chaptersFound,
        newChapters: s.newChapters,
        missingDetected: s.missingDetected,
        status: s.status,
        error: s.error,
        scannedAt: s.scannedAt.toISOString(),
      })),
      totalNovels: agg?.totalNovels ?? 0,
      totalIndexedChapters: agg?.totalIndexedChapters ?? 0,
    });
  }

  const db = readCatalogDB();
  return NextResponse.json({
    scans: db.scans.slice(0, 50),
    totalNovels: db.novels.length,
    totalIndexedChapters: db.novels.reduce((s, n) => s + n.totalIndexedChapters, 0),
  });
}
