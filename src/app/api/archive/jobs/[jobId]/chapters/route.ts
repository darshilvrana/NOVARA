import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { archiveJobs, privateArchiveChapters } from "@novara/database/serverless";
import { jobQueue } from "@/lib/scraper/job-queue";
import { getAuthContext } from "@/lib/account/auth";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    if (!ctx) {
      return NextResponse.json({ error: "Job not found or access denied" }, { status: 404 });
    }
    const db = getNeonDb();
    const [job] = await db
      .select()
      .from(archiveJobs)
      .where(and(eq(archiveJobs.id, jobId), eq(archiveJobs.ownerUserId, ctx.user.id)))
      .limit(1);

    if (!job || !job.privateArchiveId) {
      return NextResponse.json({ error: "Job not found or access denied" }, { status: 404 });
    }

    const chapters = await db
      .select()
      .from(privateArchiveChapters)
      .where(
        and(
          eq(privateArchiveChapters.archiveId, job.privateArchiveId),
          eq(privateArchiveChapters.ownerUserId, ctx.user.id)
        )
      )
      .orderBy(asc(privateArchiveChapters.chapterNumber));

    return NextResponse.json({
      chapters: chapters.map((c, idx) => ({
        index: idx + 1,
        number: c.chapterNumber,
        title: c.title,
        url: c.sourceUrl,
        content: c.contentHtml,
        wordCount: c.wordCount,
        hash: c.contentHash,
        images: [],
        scrapedAt: c.fetchedAt.toISOString(),
      })),
      total: chapters.length,
    });
  }

  const chapters = jobQueue.getJobChapters(jobId, ctx?.user.id);
  if (!chapters) {
    return NextResponse.json({ error: "Job not found or access denied" }, { status: 404 });
  }
  return NextResponse.json({ chapters, total: chapters.length });
}
