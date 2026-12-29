import crypto from "node:crypto";
import type {
  ArchiveJobRecord,
  ArchiveJobSummary,
  DiscoveredChapter,
  JobOptions,
} from "./types";
import { detectAdapter, recordAdapterOutcome } from "./registry";
import { politeDelay } from "./http-engine";
import { readJsonFile, writeJsonFile } from "./storage";
import { updateSharedChapterFingerprints } from "@/lib/catalog/store";
import { normalizeUrlForIdentity } from "@/lib/catalog/identity";
import { emitNotification } from "@/lib/account/notifications";

const JOBS_FILE = "archive-jobs.json";

interface InternalJobState {
  aborted: boolean;
  running: boolean;
}

class DurableJobQueue {
  private jobs = new Map<string, ArchiveJobRecord>();
  private runtime = new Map<string, InternalJobState>();
  private hydrated = false;

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    const list = readJsonFile<ArchiveJobRecord[]>(JOBS_FILE, []);
    for (const job of list) {
      if (job.status === "running") {
        job.status = "paused";
        for (const ch of job.chapters) {
          if (ch.status === "scraping") ch.status = "pending";
        }
      }
      this.jobs.set(job.id, job);
    }
  }

  private persist(): void {
    const arr = Array.from(this.jobs.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    writeJsonFile(JOBS_FILE, arr.slice(0, 50));
  }

  private canAccess(job: ArchiveJobRecord, viewerUserId?: string | null): boolean {
    // Legacy jobs created before account ownership was added remain accessible locally
    if (!job.ownerUserId) return true;
    return Boolean(viewerUserId && job.ownerUserId === viewerUserId);
  }

  findActiveDuplicate(sourceUrl: string, ownerUserId?: string | null): ArchiveJobRecord | null {
    this.hydrate();
    const norm = normalizeUrlForIdentity(sourceUrl);
    for (const job of this.jobs.values()) {
      if (
        (job.status === "running" || job.status === "pending" || job.status === "paused") &&
        normalizeUrlForIdentity(job.sourceUrl) === norm &&
        (job.ownerUserId ?? null) === (ownerUserId ?? null)
      ) {
        return job;
      }
    }
    return null;
  }

  createJob(params: {
    ownerUserId?: string | null;
    sharedNovelId?: string | null;
    archiveMode?: ArchiveJobRecord["archiveMode"];
    destination?: ArchiveJobRecord["destination"];
    sourceUrl: string;
    novelInfo: ArchiveJobRecord["novelInfo"];
    chapters: DiscoveredChapter[];
    options?: Partial<JobOptions>;
  }): ArchiveJobRecord {
    this.hydrate();
    const { info } = detectAdapter(params.sourceUrl);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const options: JobOptions = {
      concurrency: Math.min(3, Math.max(1, params.options?.concurrency ?? 1)),
      delayMinMs: Math.max(500, params.options?.delayMinMs ?? 1200),
      delayMaxMs: Math.max(800, params.options?.delayMaxMs ?? 2600),
      maxRetries: Math.min(5, Math.max(1, params.options?.maxRetries ?? 2)),
      incremental: params.options?.incremental ?? true,
      existingUrls: params.options?.existingUrls ?? [],
      existingHashes: params.options?.existingHashes ?? [],
    };

    const existingUrlSet = new Set(
      (options.existingUrls ?? []).map((u) => u.split("#")[0].trim())
    );

    const chapters = params.chapters.map((ch) => {
      const cleanUrl = ch.url.split("#")[0].trim();
      const skip = options.incremental && existingUrlSet.has(cleanUrl);
      return {
        index: ch.index,
        number: ch.number,
        title: ch.title,
        url: cleanUrl,
        status: skip ? ("skipped" as const) : ("pending" as const),
        content: null,
        error: null,
        retries: 0,
        scrapedAt: null,
      };
    });

    const skipped = chapters.filter((c) => c.status === "skipped").length;

    const job: ArchiveJobRecord = {
      id,
      ownerUserId: params.ownerUserId ?? null,
      sharedNovelId: params.sharedNovelId ?? null,
      archiveMode: params.archiveMode ?? "range",
      destination: params.destination ?? "library",
      sourceUrl: params.sourceUrl,
      adapterId: info.id,
      adapterName: info.name,
      novelInfo: params.novelInfo,
      status: "pending",
      chapters,
      options,
      progress: {
        total: chapters.length,
        completed: 0,
        skipped,
        failed: 0,
        current: 0,
      },
      createdAt: now,
      startedAt: null,
      completedAt: null,
      updatedAt: now,
      error: null,
    };

    this.jobs.set(id, job);
    this.persist();
    return job;
  }

  startJob(jobId: string): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job) return false;
    const rt = this.runtime.get(jobId);
    if (rt?.running) return false;

    const state: InternalJobState = { aborted: false, running: true };
    this.runtime.set(jobId, state);

    job.status = "running";
    job.startedAt = job.startedAt ?? new Date().toISOString();
    job.updatedAt = new Date().toISOString();
    job.error = null;
    this.persist();

    setImmediate(() => {
      this.processJob(jobId, state).catch((err) => {
        const j = this.jobs.get(jobId);
        if (j) {
          j.status = "failed";
          j.error = err instanceof Error ? err.message : "Unexpected worker error";
          j.updatedAt = new Date().toISOString();
          this.persist();
        }
        state.running = false;
      });
    });

    return true;
  }

  private async processJob(jobId: string, state: InternalJobState): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      state.running = false;
      return;
    }

    const { adapter } = detectAdapter(job.sourceUrl);
    const seenHashes = new Set<string>(job.options.existingHashes ?? []);
    const pending = job.chapters.filter((ch) => ch.status === "pending");
    const completedForFingerprintSync: {
      url: string;
      number: number;
      title: string;
      index: number;
      hash: string;
      wordCount: number;
    }[] = [];

    for (let i = 0; i < pending.length; i++) {
      if (state.aborted) break;

      while (job.status === "paused" && !state.aborted) {
        await new Promise((r) => setTimeout(r, 400));
      }
      if (state.aborted) break;

      const ch = pending[i];
      ch.status = "scraping";
      job.progress.current = i + 1;
      job.updatedAt = new Date().toISOString();
      this.persist();

      let done = false;
      while (!done && !state.aborted) {
        try {
          const result = await adapter.extractContent(ch.url);
          if (job.options.incremental && result.hash && seenHashes.has(result.hash)) {
            ch.status = "skipped";
            ch.hash = result.hash;
            ch.wordCount = result.wordCount;
            job.progress.skipped += 1;
          } else {
            ch.content = result.html;
            ch.title = result.title || ch.title;
            ch.wordCount = result.wordCount;
            ch.hash = result.hash;
            ch.images = result.images;
            ch.status = "completed";
            ch.scrapedAt = new Date().toISOString();
            ch.error = null;
            if (result.hash) seenHashes.add(result.hash);
            job.progress.completed += 1;
            completedForFingerprintSync.push({
              url: ch.url,
              number: ch.number,
              title: ch.title,
              index: ch.index,
              hash: result.hash,
              wordCount: result.wordCount,
            });
          }
          recordAdapterOutcome(adapter.id, "content", true);
          done = true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Extraction failed";
          const blocked =
            typeof err === "object" &&
            err !== null &&
            "blocked" in err &&
            Boolean((err as { blocked?: boolean }).blocked);
          recordAdapterOutcome(adapter.id, "content", false, msg, blocked);

          ch.retries += 1;
          if (blocked || ch.retries >= job.options.maxRetries) {
            ch.status = "failed";
            ch.error = msg;
            job.progress.failed += 1;
            done = true;
            if (blocked) {
              job.error = msg;
              state.aborted = true;
            }
          } else {
            await politeDelay(1000 * ch.retries, 1800 * ch.retries);
          }
        }
      }

      job.updatedAt = new Date().toISOString();
      this.persist();

      if (i < pending.length - 1 && !state.aborted) {
        await politeDelay(job.options.delayMinMs, job.options.delayMaxMs);
      }
    }

    if (state.aborted && job.status !== "failed") {
      job.status = job.error ? "failed" : "cancelled";
    } else if (job.progress.failed > 0 && job.progress.completed === 0 && job.progress.skipped === 0) {
      job.status = "failed";
      job.error = job.error ?? "All chapters failed to extract.";
    } else {
      job.status = "completed";
    }

    job.completedAt = new Date().toISOString();
    job.updatedAt = job.completedAt;
    state.running = false;
    this.persist();

    // Update Shared Archive Intelligence with fingerprints & word counts ONLY (never private chapter text)
    if (completedForFingerprintSync.length > 0) {
      try {
        updateSharedChapterFingerprints(job.sourceUrl, job.adapterId, completedForFingerprintSync);
      } catch {
        // Non-fatal
      }
    }

    // Notify owning user of real archive job completion/failure
    if (job.ownerUserId) {
      emitNotification({
        userId: job.ownerUserId,
        category: "reading",
        title:
          job.status === "completed"
            ? `Archive complete: ${job.novelInfo.title}`
            : `Archive ${job.status}: ${job.novelInfo.title}`,
        description: `${job.progress.completed} saved, ${job.progress.skipped} skipped, ${job.progress.failed} failed out of ${job.progress.total} chapter(s).`,
        href: `/archiver/${job.id}`,
        dedupeKey: `job-done:${job.id}:${job.status}`,
      });
    }
  }

  pauseJob(jobId: string, viewerUserId?: string | null): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId) || job.status !== "running") return false;
    job.status = "paused";
    job.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  resumeJob(jobId: string, viewerUserId?: string | null): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId) || job.status !== "paused") return false;
    const rt = this.runtime.get(jobId);
    if (rt?.running) {
      job.status = "running";
      job.updatedAt = new Date().toISOString();
      this.persist();
      return true;
    }
    return this.startJob(jobId);
  }

  cancelJob(jobId: string, viewerUserId?: string | null): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId)) return false;
    const rt = this.runtime.get(jobId);
    if (rt) rt.aborted = true;
    job.status = "cancelled";
    job.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  retryFailed(jobId: string, viewerUserId?: string | null): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId)) return false;
    let reset = 0;
    for (const ch of job.chapters) {
      if (ch.status === "failed") {
        ch.status = "pending";
        ch.error = null;
        ch.retries = 0;
        reset++;
      }
    }
    if (reset === 0) return false;
    job.progress.failed = Math.max(0, job.progress.failed - reset);
    job.error = null;
    this.persist();
    return this.startJob(jobId);
  }

  getJob(jobId: string, viewerUserId?: string | null): (Omit<ArchiveJobRecord, "chapters"> & {
    chapters: Omit<ArchiveJobRecord["chapters"][number], "content">[];
  }) | null {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId)) return null;
    return {
      ...job,
      chapters: job.chapters.map((ch) => {
        const copy = { ...ch };
        delete copy.content;
        return copy;
      }),
    };
  }

  getJobChapters(jobId: string, viewerUserId?: string | null) {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId)) return null;
    return job.chapters
      .filter((c) => c.status === "completed")
      .map((c) => ({
        index: c.index,
        number: c.number,
        title: c.title,
        url: c.url,
        content: c.content || "",
        wordCount: c.wordCount || 0,
        hash: c.hash || "",
        images: c.images || [],
        scrapedAt: c.scrapedAt || new Date().toISOString(),
      }));
  }

  listJobs(viewerUserId?: string | null): ArchiveJobSummary[] {
    this.hydrate();
    return Array.from(this.jobs.values())
      .filter((j) => this.canAccess(j, viewerUserId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((job) => ({
        id: job.id,
        ownerUserId: job.ownerUserId,
        sharedNovelId: job.sharedNovelId,
        archiveMode: job.archiveMode,
        destination: job.destination,
        sourceUrl: job.sourceUrl,
        adapterId: job.adapterId,
        adapterName: job.adapterName,
        novelInfo: job.novelInfo,
        status: job.status,
        progress: job.progress,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        updatedAt: job.updatedAt,
        error: job.error,
      }));
  }

  deleteJob(jobId: string, viewerUserId?: string | null): boolean {
    this.hydrate();
    const job = this.jobs.get(jobId);
    if (!job || !this.canAccess(job, viewerUserId)) return false;
    const rt = this.runtime.get(jobId);
    if (rt) rt.aborted = true;
    const deleted = this.jobs.delete(jobId);
    if (deleted) this.persist();
    return deleted;
  }
}

const globalForQueue = globalThis as unknown as { __novaraJobQueue?: DurableJobQueue };
export const jobQueue = globalForQueue.__novaraJobQueue ?? new DurableJobQueue();
if (!globalForQueue.__novaraJobQueue) {
  globalForQueue.__novaraJobQueue = jobQueue;
}
