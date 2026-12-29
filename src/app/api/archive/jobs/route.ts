import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { archiveJobs } from "@novara/database/serverless";
import { jobQueue } from "@/lib/scraper/job-queue";
import { validateSafeUrl, SSRFError } from "@/lib/scraper/ssrf-guard";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getAuthContext } from "@/lib/account/auth";
import { emitNotification } from "@/lib/account/notifications";
import { registerExternalDiscovery } from "@/lib/catalog/store";
import { detectAdapter } from "@/lib/scraper/registry";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";
import type { ArchiveJobRecord, DiscoveredChapter, JobOptions } from "@/lib/scraper/types";

export const runtime = "nodejs";

function mapDestination(raw?: string): "library" | "private_archive" | "local" | "epub" {
  if (raw === "epub" || raw === "local" || raw === "library") return raw;
  return "private_archive";
}

export async function GET() {
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    if (!ctx) return NextResponse.json({ jobs: [] });
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(archiveJobs)
      .where(eq(archiveJobs.ownerUserId, ctx.user.id))
      .orderBy(desc(archiveJobs.createdAt))
      .limit(50);

    return NextResponse.json({
      jobs: rows.map((r) => ({
        id: r.id,
        ownerUserId: r.ownerUserId,
        sharedNovelId: r.sharedNovelId,
        archiveMode: r.archiveMode,
        destination: r.destination,
        sourceUrl: r.sourceUrl,
        adapterId: r.adapterId,
        adapterName: r.adapterId,
        novelInfo: r.novelInfo,
        status: r.status,
        progress: {
          total: r.totalChapters,
          completed: r.completedChapters,
          skipped: r.skippedChapters,
          failed: r.failedChapters,
          current: r.completedChapters + r.skippedChapters + r.failedChapters,
        },
        createdAt: r.createdAt.toISOString(),
        startedAt: r.lockedAt?.toISOString() ?? null,
        completedAt: r.completedAt?.toISOString() ?? null,
        updatedAt: r.updatedAt.toISOString(),
        error: r.lastError,
      })),
    });
  }

  return NextResponse.json({ jobs: jobQueue.listJobs(ctx?.user.id) });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const rl = checkRateLimit(`jobs-create:${getClientKey(request)}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: {
    sourceUrl?: string;
    archiveMode?: ArchiveJobRecord["archiveMode"];
    destination?: ArchiveJobRecord["destination"];
    registerPublicDiscovery?: boolean;
    novelInfo?: ArchiveJobRecord["novelInfo"];
    chapters?: DiscoveredChapter[];
    options?: Partial<JobOptions>;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.sourceUrl || !Array.isArray(body.chapters) || body.chapters.length === 0) {
    return NextResponse.json(
      { error: "sourceUrl and a non-empty chapters array are required" },
      { status: 400 }
    );
  }

  if (body.chapters.length > 500) {
    return NextResponse.json(
      { error: "Batch capped at 500 chapters per job to protect source servers." },
      { status: 400 }
    );
  }

  try {
    const ctx = await getAuthContext();
    const safeSource = await validateSafeUrl(body.sourceUrl);
    const { info } = detectAdapter(safeSource.href);

    if (isPostgresEnabled()) {
      if (!ctx) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }
      const db = getNeonDb();
      const existing = await db
        .select({ id: archiveJobs.id, status: archiveJobs.status })
        .from(archiveJobs)
        .where(
          and(
            eq(archiveJobs.ownerUserId, ctx.user.id),
            eq(archiveJobs.sourceUrl, safeSource.href),
            sql`${archiveJobs.status} IN ('pending', 'running', 'paused')`
          )
        )
        .limit(1);

      if (existing[0]) {
        return NextResponse.json(
          {
            error: `An active archive job (${existing[0].status}) already exists for this novel.`,
            existingJobId: existing[0].id,
          },
          { status: 409 }
        );
      }

      const plan = body.chapters.map((c, idx) => ({
        index: c.index ?? idx + 1,
        number: c.number ?? idx + 1,
        title: c.title?.trim() || `Chapter ${idx + 1}`,
        url: String(c.url || ""),
      }));

      const [created] = await db
        .insert(archiveJobs)
        .values({
          ownerUserId: ctx.user.id,
          sourceUrl: safeSource.href,
          adapterId: info.id,
          archiveMode: body.archiveMode ?? "range",
          destination: mapDestination(body.destination),
          status: body.archiveMode === "metadata_only" ? "completed" : "pending",
          novelInfo: {
            title: body.novelInfo?.title?.trim() || "Untitled Novel",
            author: body.novelInfo?.author?.trim() || "Unknown Author",
            coverUrl: body.novelInfo?.coverUrl,
            description: body.novelInfo?.description,
            genres: body.novelInfo?.genres,
            status: body.novelInfo?.status,
          },
          chaptersPlan: plan,
          options: {
            concurrency: Math.min(3, Math.max(1, body.options?.concurrency ?? 1)),
            delayMinMs: Math.max(500, body.options?.delayMinMs ?? 700),
            delayMaxMs: Math.max(800, body.options?.delayMaxMs ?? 1400),
            maxRetries: Math.min(5, Math.max(0, body.options?.maxRetries ?? 2)),
          },
          totalChapters: plan.length,
          completedAt: body.archiveMode === "metadata_only" ? new Date() : null,
        })
        .returning();

      return NextResponse.json(
        {
          jobId: created.id,
          queuedForWorker: true,
          job: {
            id: created.id,
            ownerUserId: created.ownerUserId,
            sourceUrl: created.sourceUrl,
            adapterId: created.adapterId,
            adapterName: info.name,
            novelInfo: created.novelInfo,
            status: created.status,
            progress: {
              total: created.totalChapters,
              completed: created.completedChapters,
              skipped: created.skippedChapters,
              failed: created.failedChapters,
              current: 0,
            },
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
        },
        { status: 201 }
      );
    }

    // Local JSON fallback mode when DATABASE_URL is unset
    const dup = jobQueue.findActiveDuplicate(safeSource.href, ctx?.user.id);
    if (dup) {
      return NextResponse.json(
        {
          error: `An active archive job (${dup.status}) already exists for this novel.`,
          existingJobId: dup.id,
        },
        { status: 409 }
      );
    }

    let sharedNovelId: string | null = null;
    if (body.registerPublicDiscovery !== false) {
      const reg = registerExternalDiscovery({
        sourceUrl: safeSource.href,
        metadata: {
          title: body.novelInfo?.title?.trim() || "Untitled Novel",
          author: body.novelInfo?.author?.trim() || "Unknown Author",
          coverUrl: body.novelInfo?.coverUrl || "",
          description: body.novelInfo?.description || "",
          genres: body.novelInfo?.genres || [],
          status: body.novelInfo?.status || "Unknown",
          canonicalUrl: safeSource.href,
          adapterId: info.id,
          adapterName: info.name,
        },
        chapters: body.chapters.map((c, idx) => ({
          index: c.index ?? idx + 1,
          number: c.number ?? idx + 1,
          title: c.title?.trim() || `Chapter ${idx + 1}`,
          url: String(c.url || ""),
        })),
        contributorUserId: ctx?.user.id,
      });
      if (reg) {
        sharedNovelId = reg.record.id;
        if (ctx && !reg.isNew) {
          emitNotification({
            userId: ctx.user.id,
            category: "novel_update",
            title: `Shared index matched: ${reg.record.title}`,
            description: `NOVARA already tracks this novel (${reg.record.totalIndexedChapters} indexed chapters). Archiving your private copy.`,
            href: `/catalog/${reg.record.slug}`,
            dedupeKey: `shared-match:${reg.record.id}:${ctx.user.id}`,
          });
        }
      }
    }

    const job = jobQueue.createJob({
      ownerUserId: ctx?.user.id ?? null,
      sharedNovelId,
      archiveMode: body.archiveMode ?? "range",
      destination: body.destination ?? "library",
      sourceUrl: safeSource.href,
      novelInfo: {
        title: body.novelInfo?.title?.trim() || "Untitled Novel",
        author: body.novelInfo?.author?.trim() || "Unknown Author",
        coverUrl: body.novelInfo?.coverUrl,
        description: body.novelInfo?.description,
        genres: body.novelInfo?.genres,
        status: body.novelInfo?.status,
      },
      chapters: body.chapters.map((c, idx) => ({
        index: c.index ?? idx + 1,
        number: c.number ?? idx + 1,
        title: c.title?.trim() || `Chapter ${idx + 1}`,
        url: String(c.url || ""),
      })),
      options: body.options,
    });

    if (body.archiveMode !== "metadata_only") {
      jobQueue.startJob(job.id);
    }

    const summary = jobQueue.listJobs(ctx?.user.id).find((j) => j.id === job.id);
    return NextResponse.json({ jobId: job.id, job: summary, sharedNovelId }, { status: 201 });
  } catch (err) {
    if (err instanceof SSRFError) {
      return NextResponse.json({ error: err.message, blocked: true }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create archive job" },
      { status: 500 }
    );
  }
}
