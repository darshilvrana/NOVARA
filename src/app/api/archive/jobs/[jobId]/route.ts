import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { archiveJobs } from "@novara/database/serverless";
import { jobQueue } from "@/lib/scraper/job-queue";
import { getAuthContext } from "@/lib/account/auth";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    if (!ctx) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const db = getNeonDb();
    const [row] = await db
      .select()
      .from(archiveJobs)
      .where(and(eq(archiveJobs.id, jobId), eq(archiveJobs.ownerUserId, ctx.user.id)))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Job not found" }, { status: 404 });

    return NextResponse.json({
      job: {
        id: row.id,
        ownerUserId: row.ownerUserId,
        sourceUrl: row.sourceUrl,
        adapterId: row.adapterId,
        adapterName: row.adapterId,
        novelInfo: row.novelInfo,
        status: row.status,
        chapters: row.chaptersPlan.map((c) => ({ ...c, status: "pending", retries: 0 })),
        progress: {
          total: row.totalChapters,
          completed: row.completedChapters,
          skipped: row.skippedChapters,
          failed: row.failedChapters,
          current: row.completedChapters + row.skippedChapters + row.failedChapters,
        },
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
        error: row.lastError,
      },
    });
  }

  const job = jobQueue.getJob(jobId, ctx?.user.id);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ job });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { jobId } = await context.params;
  const ctx = await getAuthContext();
  let body: { action?: string };
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = getNeonDb();
    const patch =
      body.action === "cancel"
        ? { cancelRequested: true, status: "cancelled" as const }
        : body.action === "pause"
        ? { status: "paused" as const }
        : body.action === "resume" || body.action === "retry" || body.action === "start"
        ? { status: "pending" as const, cancelRequested: false, nextRunAt: new Date(), lastError: null }
        : null;

    if (!patch) return NextResponse.json({ error: "Unknown job action" }, { status: 400 });

    const updated = await db
      .update(archiveJobs)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(archiveJobs.id, jobId), eq(archiveJobs.ownerUserId, ctx.user.id)))
      .returning({ id: archiveJobs.id });

    return NextResponse.json({ success: updated.length > 0 });
  }

  let success = false;
  switch (body.action) {
    case "start":
      success = jobQueue.getJob(jobId, ctx?.user.id) ? jobQueue.startJob(jobId) : false;
      break;
    case "pause":
      success = jobQueue.pauseJob(jobId, ctx?.user.id);
      break;
    case "resume":
      success = jobQueue.resumeJob(jobId, ctx?.user.id);
      break;
    case "cancel":
      success = jobQueue.cancelJob(jobId, ctx?.user.id);
      break;
    case "retry":
      success = jobQueue.retryFailed(jobId, ctx?.user.id);
      break;
    default:
      return NextResponse.json({ error: "Unknown job action" }, { status: 400 });
  }

  return NextResponse.json({ success });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { jobId } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    if (!ctx) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const db = getNeonDb();
    const deleted = await db
      .delete(archiveJobs)
      .where(and(eq(archiveJobs.id, jobId), eq(archiveJobs.ownerUserId, ctx.user.id)))
      .returning({ id: archiveJobs.id });
    if (deleted.length === 0) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  }

  const success = jobQueue.deleteJob(jobId, ctx?.user.id);
  if (!success) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
