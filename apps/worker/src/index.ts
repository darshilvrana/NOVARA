import http from "node:http";
import { and, eq, lt, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { loadWorkerConfig, loadDatabaseConfig } from "@novara/config";
import * as dbSchema from "@novara/database/schema";
import {
  archiveJobAttempts,
  archiveJobs,
  createPooledDb,
  privateArchiveChapters,
  privateArchives,
  sharedChapterIndex,
  sourceHealth,
} from "@novara/database";
import {
  extractChapterContentWithAdapter,
  FetchBlockedError,
  SSRFError,
  type ExtractedChapter,
} from "@novara/scraper";
import { createLogger } from "@novara/shared";

const cfg = loadWorkerConfig();
const logger = createLogger("novara-worker");

let shuttingDown = false;
let activeJobs = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WorkerDb = PgDatabase<any, typeof dbSchema>;

export async function recoverStaleLocks(db: WorkerDb, lockTimeoutMs = cfg.lockTimeoutMs) {
  const cutoff = new Date(Date.now() - lockTimeoutMs);
  const recovered = await db
    .update(archiveJobs)
    .set({
      status: "pending",
      lockedBy: null,
      lockedAt: null,
      heartbeatAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(archiveJobs.status, "running"), lt(archiveJobs.heartbeatAt, cutoff)))
    .returning({ id: archiveJobs.id });

  if (recovered.length > 0) {
    logger.warn("stale_locks_recovered", { count: recovered.length, ids: recovered.map((r) => r.id) });
  }
  return recovered.map((r) => r.id);
}

export async function claimNextJob(db: WorkerDb, workerId = cfg.workerId): Promise<string | null> {
  const result = await db.execute<{ id: string }>(sql`
    UPDATE archive_jobs
    SET status = 'running',
        locked_by = ${workerId},
        locked_at = NOW(),
        heartbeat_at = NOW(),
        attempt_count = attempt_count + 1,
        updated_at = NOW()
    WHERE id = (
      SELECT id FROM archive_jobs
      WHERE status = 'pending' AND next_run_at <= NOW() AND cancel_requested = FALSE
      ORDER BY created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const rows = (result as unknown as { rows?: { id: string }[] }).rows ?? [];
  return rows[0]?.id ?? null;
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

function classifyError(err: unknown): { message: string; permanent: boolean; blocked: boolean; httpStatus: number | null } {
  if (err instanceof SSRFError) {
    return { message: err.message, permanent: true, blocked: true, httpStatus: 400 };
  }
  if (err instanceof FetchBlockedError) {
    return { message: err.message, permanent: err.permanent, blocked: err.blocked, httpStatus: err.status };
  }
  const msg = err instanceof Error ? err.message : String(err);
  return { message: msg, permanent: false, blocked: false, httpStatus: null };
}

async function recordAdapterHealth(
  db: WorkerDb,
  adapterId: string,
  ok: boolean,
  errorMsg: string | null,
  blocked: boolean
) {
  const now = new Date();
  await db
    .insert(sourceHealth)
    .values({
      adapterId,
      status: ok ? "healthy" : blocked ? "blocked" : "degraded",
      lastContentOkAt: ok ? now : null,
      lastError: ok ? null : errorMsg,
      lastErrorAt: ok ? null : now,
      totalAttempts: 1,
      totalFailures: ok ? 0 : 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: sourceHealth.adapterId,
      set: {
        status: ok ? "healthy" : blocked ? "blocked" : "degraded",
        lastContentOkAt: ok ? now : undefined,
        lastError: ok ? undefined : errorMsg,
        lastErrorAt: ok ? undefined : now,
        totalAttempts: sql`${sourceHealth.totalAttempts} + 1`,
        totalFailures: ok ? sourceHealth.totalFailures : sql`${sourceHealth.totalFailures} + 1`,
        updatedAt: now,
      },
    });
}

async function extractWithBackoff(
  db: WorkerDb,
  jobId: string,
  adapterId: string,
  chapterNumber: number,
  chapterUrl: string,
  maxRetries: number,
  baseAttemptOffset: number
): Promise<{ chapter?: ExtractedChapter; blockedFatal: boolean; error?: string }> {
  let attempt = 0;
  while (attempt <= maxRetries) {
    attempt++;
    const started = Date.now();
    try {
      const ch = await extractChapterContentWithAdapter(chapterUrl, adapterId as "wuxiabox" | "fanmtl" | "wtrlab" | "generic");
      await db.insert(archiveJobAttempts).values({
        jobId,
        chapterNumber,
        chapterUrl,
        attemptNumber: baseAttemptOffset + attempt,
        status: "ok",
        httpStatus: ch.httpStatus,
        wordCount: ch.wordCount,
        contentHash: ch.hash,
        durationMs: Date.now() - started,
      });
      await recordAdapterHealth(db, ch.adapterId, true, null, false);
      return { chapter: ch, blockedFatal: false };
    } catch (err) {
      const info = classifyError(err);
      await db.insert(archiveJobAttempts).values({
        jobId,
        chapterNumber,
        chapterUrl,
        attemptNumber: baseAttemptOffset + attempt,
        status: info.blocked ? "blocked" : "failed",
        httpStatus: info.httpStatus,
        errorMessage: info.message,
        durationMs: Date.now() - started,
      });
      await recordAdapterHealth(db, adapterId, false, info.message, info.blocked);

      if (info.permanent || attempt > maxRetries) {
        return { blockedFatal: info.blocked, error: info.message };
      }
      // Bounded exponential backoff + jitter
      const exp = Math.min(15_000, 1000 * Math.pow(2, attempt - 1));
      const jitter = Math.floor(Math.random() * 500);
      await sleep(exp + jitter);
    }
  }
  return { blockedFatal: false, error: "Exhausted retries" };
}

export async function processClaimedJob(db: WorkerDb, jobId: string) {
  activeJobs++;
  try {
    const [job] = await db.select().from(archiveJobs).where(eq(archiveJobs.id, jobId)).limit(1);
    if (!job) return;

    logger.info("job_started", { jobId, sourceUrl: job.sourceUrl, total: job.chaptersPlan.length });

    let archiveId = job.privateArchiveId;
    if (!archiveId) {
      const info = job.novelInfo as { title?: string; author?: string; coverUrl?: string };
      const [existing] = await db
        .select({ id: privateArchives.id })
        .from(privateArchives)
        .where(and(eq(privateArchives.ownerUserId, job.ownerUserId), eq(privateArchives.sourceUrl, job.sourceUrl)))
        .limit(1);
      if (existing) {
        archiveId = existing.id;
      } else {
        const [created] = await db
          .insert(privateArchives)
          .values({
            ownerUserId: job.ownerUserId,
            novelId: job.sharedNovelId,
            sourceUrl: job.sourceUrl,
            adapterId: job.adapterId,
            title: info.title || "Untitled Novel",
            author: info.author || "Unknown Author",
            coverUrl: info.coverUrl || "",
          })
          .returning({ id: privateArchives.id });
        archiveId = created.id;
      }
      await db.update(archiveJobs).set({ privateArchiveId: archiveId }).where(eq(archiveJobs.id, jobId));
    }

    let completed = 0;
    let skipped = 0;
    let failed = 0;
    let fatalError: string | null = null;
    const maxRetries = job.options?.maxRetries ?? cfg.maxRetriesPerChapter;

    for (let i = 0; i < job.chaptersPlan.length; i++) {
      const ch = job.chaptersPlan[i];
      if (shuttingDown) {
        await db.update(archiveJobs).set({ status: "pending", lockedBy: null, heartbeatAt: null }).where(eq(archiveJobs.id, jobId));
        logger.info("job_yielded_for_shutdown", { jobId });
        return;
      }

      const [live] = await db
        .select({ cancelRequested: archiveJobs.cancelRequested, status: archiveJobs.status })
        .from(archiveJobs)
        .where(eq(archiveJobs.id, jobId))
        .limit(1);

      if (!live || live.cancelRequested || live.status === "paused") {
        logger.info("job_stopped_by_control", { jobId, status: live?.status });
        return;
      }

      await db.update(archiveJobs).set({ heartbeatAt: new Date(), updatedAt: new Date() }).where(eq(archiveJobs.id, jobId));

      const [already] = await db
        .select({ id: privateArchiveChapters.id })
        .from(privateArchiveChapters)
        .where(
          and(
            eq(privateArchiveChapters.archiveId, archiveId),
            eq(privateArchiveChapters.chapterNumber, ch.number)
          )
        )
        .limit(1);

      if (already) {
        skipped++;
        await db.insert(archiveJobAttempts).values({
          jobId,
          chapterNumber: ch.number,
          chapterUrl: ch.url,
          attemptNumber: job.attemptCount,
          status: "skipped",
        });
        continue;
      }

      const outcome = await extractWithBackoff(
        db,
        jobId,
        job.adapterId,
        ch.number,
        ch.url,
        maxRetries,
        Math.max(0, job.attemptCount - 1) * 10
      );

      if (outcome.chapter) {
        const extracted = outcome.chapter;
        await db
          .insert(privateArchiveChapters)
          .values({
            archiveId,
            ownerUserId: job.ownerUserId,
            chapterNumber: ch.number,
            title: extracted.title || ch.title,
            sourceUrl: ch.url,
            contentHtml: extracted.html,
            contentHash: extracted.hash,
            wordCount: extracted.wordCount,
          })
          .onConflictDoNothing();

        // Update fingerprint-only shared index (zero raw chapter text!)
        if (job.sharedNovelId) {
          await db
            .insert(sharedChapterIndex)
            .values({
              novelId: job.sharedNovelId,
              adapterId: job.adapterId,
              chapterNumber: ch.number,
              chapterIndex: ch.index,
              title: extracted.title || ch.title,
              sourceUrl: ch.url,
              canonicalKey: `${ch.number}:${(extracted.title || ch.title).toLowerCase().slice(0, 48)}`,
              fingerprintSha256: extracted.hash,
              wordCount: extracted.wordCount,
              hasAuthorizedContent: false,
            })
            .onConflictDoUpdate({
              target: [sharedChapterIndex.novelId, sharedChapterIndex.sourceUrl],
              set: {
                fingerprintSha256: extracted.hash,
                wordCount: extracted.wordCount,
                lastVerifiedAt: new Date(),
                available: true,
              },
            });
        }
        completed++;
      } else {
        failed++;
        if (outcome.blockedFatal) {
          fatalError = outcome.error || "Source blocked automated access.";
          break;
        }
      }

      await db
        .update(archiveJobs)
        .set({
          completedChapters: completed,
          skippedChapters: skipped,
          failedChapters: failed,
          updatedAt: new Date(),
        })
        .where(eq(archiveJobs.id, jobId));

      if (i < job.chaptersPlan.length - 1 && !shuttingDown) {
        const delayMin = job.options?.delayMinMs ?? cfg.chapterDelayMinMs;
        const delayMax = job.options?.delayMaxMs ?? cfg.chapterDelayMaxMs;
        const jitter = delayMin + Math.floor(Math.random() * Math.max(1, delayMax - delayMin));
        await sleep(jitter);
      }
    }

    const finalStatus =
      fatalError || (failed > 0 && completed === 0 && skipped === 0)
        ? "failed"
        : failed > 0
        ? "completed_with_errors"
        : "completed";

    await db
      .update(archiveJobs)
      .set({
        status: finalStatus,
        completedChapters: completed,
        skippedChapters: skipped,
        failedChapters: failed,
        lastError: fatalError,
        lockedBy: null,
        lockedAt: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(archiveJobs.id, jobId));

    await db
      .update(privateArchives)
      .set({
        chapterCount: sql`(SELECT COUNT(*)::int FROM private_archive_chapters WHERE archive_id = ${archiveId})`,
        totalWordCount: sql`(SELECT COALESCE(SUM(word_count), 0)::int FROM private_archive_chapters WHERE archive_id = ${archiveId})`,
        lastSyncedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(privateArchives.id, archiveId));

    logger.info("job_finished", { jobId, status: finalStatus, completed, skipped, failed });
  } catch (err) {
    logger.error("job_crashed", { jobId, error: err instanceof Error ? err.message : String(err) });
    await db
      .update(archiveJobs)
      .set({
        status: "failed",
        lastError: err instanceof Error ? err.message : String(err),
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(archiveJobs.id, jobId))
      .catch(() => {});
  } finally {
    activeJobs--;
  }
}

function startHealthServer() {
  const srv = http.createServer((req, res) => {
    if (req.url === "/health" || req.url === "/ready") {
      const dbOk = Boolean(loadDatabaseConfig().databaseUrl);
      const code = req.url === "/ready" && !dbOk ? 503 : 200;
      res.writeHead(code, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: code === 200,
          service: "novara-worker",
          workerId: cfg.workerId,
          activeJobs,
          playwrightEnabled: cfg.enablePlaywright,
          databaseConfigured: dbOk,
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  srv.listen(cfg.healthPort, "0.0.0.0", () => {
    logger.info("worker_health_ready", { port: cfg.healthPort, workerId: cfg.workerId });
  });
  return srv;
}

function isCliEntry(): boolean {
  const entry = process.argv[1] || "";
  return entry.endsWith("index.ts") || entry.endsWith("index.js");
}

async function main() {
  const healthSrv = startHealthServer();

  const onSignal = (sig: string) => {
    logger.info("shutdown_signal", { sig, activeJobs });
    shuttingDown = true;
    healthSrv.close();
  };
  process.on("SIGTERM", () => onSignal("SIGTERM"));
  process.on("SIGINT", () => onSignal("SIGINT"));

  if (!loadDatabaseConfig().databaseUrl) {
    logger.warn("database_not_configured", {
      msg: "Set DATABASE_URL (Neon PostgreSQL) to start polling archive_jobs.",
    });
    return;
  }

  const { db, pool } = createPooledDb();
  logger.info("worker_loop_started", {
    workerId: cfg.workerId,
    maxConcurrentJobs: cfg.maxConcurrentJobs,
    pollIntervalMs: cfg.pollIntervalMs,
    playwrightEnabled: cfg.enablePlaywright,
  });

  while (!shuttingDown) {
    try {
      await recoverStaleLocks(db);
      while (activeJobs < cfg.maxConcurrentJobs && !shuttingDown) {
        const jobId = await claimNextJob(db);
        if (!jobId) break;
        void processClaimedJob(db, jobId);
      }
    } catch (err) {
      logger.error("poll_error", { error: err instanceof Error ? err.message : String(err) });
    }
    await sleep(cfg.pollIntervalMs);
  }

  while (activeJobs > 0) await sleep(500);
  await pool.end();
  logger.info("worker_exited_cleanly");
}

if (isCliEntry()) {
  main().catch((err) => {
    logger.error("worker_fatal", { error: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  });
}
