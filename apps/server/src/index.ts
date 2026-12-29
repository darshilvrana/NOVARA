import express from "express";
import cors from "cors";
import helmet from "helmet";
import crypto from "node:crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { loadObjectStorageConfig, loadServerConfig } from "@novara/config";
import {
  archiveJobs,
  checkDatabaseHealth,
  createServerlessDb,
  moderationReports,
  novels,
  novelSources,
  rightsDeclarations,
  sharedChapterIndex,
} from "@novara/database";
import {
  createLogger,
  extractSourceNovelId,
  getAvailabilityForKind,
  normalizeNovelUrlForIdentity,
  normalizeTitle,
  slugifyText,
} from "@novara/shared";
import {
  archiveJobActionSchema,
  catalogMatchSchema,
  catalogQuerySchema,
  createArchiveJobSchema,
  createPublishedWorkSchema,
  createReportSchema,
} from "@novara/validation";
import {
  attachRequestId,
  csrfOriginGuard,
  errorHandler,
  optionalAuth,
  rateLimit,
  requestLogger,
  requireAuth,
  type AuthedRequest,
} from "./middleware";
import { registerAuthRoutes } from "./routes-auth";
import { registerStorageRoutes } from "./routes-storage";
import { registerUserAndCommunityRoutes } from "./routes-user";

const config = loadServerConfig();
const logger = createLogger("novara-api");
const app = express();

if (config.trustProxy) app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (config.allowedOrigins.includes(origin.replace(/\/+$/, ""))) return cb(null, true);
      cb(new Error("Origin blocked by CORS policy"));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(attachRequestId);
app.use(requestLogger);
app.use(csrfOriginGuard);
app.use(optionalAuth);

registerAuthRoutes(app);
registerStorageRoutes(app);
registerUserAndCommunityRoutes(app);

/* ── Health & Readiness ────────────────────────────────────────────────── */

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "novara-api", env: config.nodeEnv, uptimeSec: Math.round(process.uptime()) });
});

app.get("/ready", async (_req, res) => {
  const dbHealth = await checkDatabaseHealth();
  const storage = loadObjectStorageConfig();
  const ready = dbHealth.connected;
  res.status(ready ? 200 : 503).json({
    ok: ready,
    database: dbHealth,
    storage: { provider: storage.provider, configured: storage.provider !== "unconfigured" },
  });
});

/* ── Authenticated User Profile ────────────────────────────────────────── */

app.get("/api/v1/me", requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

/* ── Hybrid Public Novel Catalog ───────────────────────────────────────── */

app.get("/api/v1/catalog", rateLimit("catalog", 90), async (req, res, next) => {
  try {
    const parsed = catalogQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const { page, limit, q, kind, sort } = parsed.data;
    const db = createServerlessDb();

    const filters = [eq(novels.workflowStatus, "published")];
    if (kind) filters.push(eq(novels.kind, kind));
    if (q) {
      const pattern = `%${q}%`;
      const searchCond = or(ilike(novels.title, pattern), ilike(novels.author, pattern));
      if (searchCond) filters.push(searchCond);
    }

    const orderBy =
      sort === "popular"
        ? desc(novels.discoveryCount)
        : sort === "chapters"
        ? desc(novels.totalIndexedChapters)
        : sort === "updated"
        ? desc(novels.updatedAt)
        : desc(novels.createdAt);

    const rows = await db
      .select()
      .from(novels)
      .where(and(...filters))
      .orderBy(orderBy)
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      page,
      limit,
      items: rows.map((r) => ({
        ...r,
        ...getAvailabilityForKind(r.kind),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.get("/api/v1/catalog/:slug", rateLimit("catalog-detail", 90), async (req, res, next) => {
  try {
    const slug = String(req.params.slug);
    const db = createServerlessDb();
    const [novel] = await db
      .select()
      .from(novels)
      .where(and(eq(novels.slug, slug), eq(novels.workflowStatus, "published")))
      .limit(1);

    if (!novel) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "Catalog listing not found." } });
    }

    const sources = await db.select().from(novelSources).where(eq(novelSources.novelId, novel.id));
    // Fingerprint-only metadata index — NEVER leaks unlicensed chapter text!
    const index = await db
      .select({
        chapterNumber: sharedChapterIndex.chapterNumber,
        chapterIndex: sharedChapterIndex.chapterIndex,
        title: sharedChapterIndex.title,
        sourceUrl: sharedChapterIndex.sourceUrl,
        adapterId: sharedChapterIndex.adapterId,
        fingerprintSha256: sharedChapterIndex.fingerprintSha256,
        wordCount: sharedChapterIndex.wordCount,
        available: sharedChapterIndex.available,
        hasAuthorizedContent: sharedChapterIndex.hasAuthorizedContent,
        lastVerifiedAt: sharedChapterIndex.lastVerifiedAt,
      })
      .from(sharedChapterIndex)
      .where(eq(sharedChapterIndex.novelId, novel.id))
      .orderBy(sharedChapterIndex.chapterNumber);

    res.json({
      novel: { ...novel, ...getAvailabilityForKind(novel.kind) },
      sources,
      chapterIndex: index,
    });
  } catch (err) {
    next(err);
  }
});

app.post("/api/v1/catalog/match", rateLimit("catalog-match", 40), async (req, res, next) => {
  try {
    const parsed = catalogMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const { url, adapterId = "generic", title } = parsed.data;
    const normUrl = normalizeNovelUrlForIdentity(url);
    const sourceNovelId = extractSourceNovelId(url, adapterId);
    const db = createServerlessDb();

    const srcConds = [eq(novelSources.canonicalUrl, normUrl)];
    if (sourceNovelId) srcConds.push(eq(novelSources.sourceNovelId, sourceNovelId));

    const matchedSrc = await db
      .select({ novelId: novelSources.novelId })
      .from(novelSources)
      .where(or(...srcConds))
      .limit(1);

    let novel = null;
    let matchedBy: "url" | "title" | null = null;

    if (matchedSrc[0]) {
      const [row] = await db.select().from(novels).where(eq(novels.id, matchedSrc[0].novelId)).limit(1);
      if (row) {
        novel = row;
        matchedBy = "url";
      }
    } else if (title) {
      const normTitle = normalizeTitle(title);
      if (normTitle.length >= 4) {
        const [row] = await db.select().from(novels).where(eq(novels.normalizedTitle, normTitle)).limit(1);
        if (row) {
          novel = row;
          matchedBy = "title";
        }
      }
    }

    res.json({
      matched: Boolean(novel),
      matchedBy,
      novel: novel ? { ...novel, ...getAvailabilityForKind(novel.kind) } : null,
    });
  } catch (err) {
    next(err);
  }
});

/* ── Durable Archive Jobs (Enqueued for Render Worker) ─────────────────── */

app.get("/api/v1/archive/jobs", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = createServerlessDb();
    const rows = await db
      .select()
      .from(archiveJobs)
      .where(eq(archiveJobs.ownerUserId, req.user!.id))
      .orderBy(desc(archiveJobs.createdAt))
      .limit(50);
    res.json({ jobs: rows });
  } catch (err) {
    next(err);
  }
});

app.post("/api/v1/archive/jobs", requireAuth, rateLimit("jobs-create", 15), async (req: AuthedRequest, res, next) => {
  try {
    const parsed = createArchiveJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const input = parsed.data;
    const db = createServerlessDb();

    // Return 409 immediately if an active job already exists for this user + novel URL
    const existing = await db
      .select({ id: archiveJobs.id, status: archiveJobs.status })
      .from(archiveJobs)
      .where(
        and(
          eq(archiveJobs.ownerUserId, req.user!.id),
          eq(archiveJobs.sourceUrl, input.sourceUrl),
          sql`${archiveJobs.status} IN ('pending', 'running', 'paused')`
        )
      )
      .limit(1);

    if (existing[0]) {
      return res.status(409).json({
        error: {
          code: "DUPLICATE_ACTIVE_JOB",
          message: `An active archive job (${existing[0].status}) already exists for this novel.`,
          details: { existingJobId: existing[0].id },
        },
      });
    }

    const [created] = await db
      .insert(archiveJobs)
      .values({
        ownerUserId: req.user!.id,
        sourceUrl: input.sourceUrl,
        adapterId: new URL(input.sourceUrl).hostname.includes("wuxiabox")
          ? "wuxiabox"
          : new URL(input.sourceUrl).hostname.includes("fanmtl")
          ? "fanmtl"
          : new URL(input.sourceUrl).hostname.includes("wtr-lab")
          ? "wtrlab"
          : "generic",
        archiveMode: input.archiveMode,
        destination: input.destination,
        status: input.archiveMode === "metadata_only" ? "completed" : "pending",
        novelInfo: input.novelInfo,
        chaptersPlan: input.chapters,
        options: input.options ?? {
          concurrency: 1,
          delayMinMs: 700,
          delayMaxMs: 1400,
          maxRetries: 2,
        },
        totalChapters: input.chapters.length,
        completedAt: input.archiveMode === "metadata_only" ? new Date() : null,
      })
      .returning();

    res.status(202).json({ job: created });
  } catch (err) {
    next(err);
  }
});

app.get("/api/v1/archive/jobs/:jobId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = createServerlessDb();
    const [job] = await db
      .select()
      .from(archiveJobs)
      .where(and(eq(archiveJobs.id, String(req.params.jobId)), eq(archiveJobs.ownerUserId, req.user!.id)))
      .limit(1);
    if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Archive job not found." } });
    res.json({ job });
  } catch (err) {
    next(err);
  }
});

app.post("/api/v1/archive/jobs/:jobId/action", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const parsed = archiveJobActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const db = createServerlessDb();
    const jobId = String(req.params.jobId);
    const { action } = parsed.data;

    const patch =
      action === "cancel"
        ? { cancelRequested: true, status: "cancelled" as const }
        : action === "pause"
        ? { status: "paused" as const }
        : { status: "pending" as const, cancelRequested: false, nextRunAt: new Date() };

    const [updated] = await db
      .update(archiveJobs)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(archiveJobs.id, jobId), eq(archiveJobs.ownerUserId, req.user!.id)))
      .returning();

    if (!updated) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Archive job not found." } });
    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
});

/* ── Community Publishing & Moderation ─────────────────────────────────── */

app.post("/api/v1/publish/works", requireAuth, rateLimit("publish-create", 10), async (req: AuthedRequest, res, next) => {
  try {
    const parsed = createPublishedWorkSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const input = parsed.data;
    const db = createServerlessDb();
    const slug = `${slugifyText(input.title)}-${crypto.randomBytes(2).toString("hex")}`;

    const [novel] = await db
      .insert(novels)
      .values({
        slug,
        kind: input.kind,
        workflowStatus: "draft",
        title: input.title,
        normalizedTitle: normalizeTitle(input.title),
        author: req.user!.displayName,
        ownerUserId: req.user!.id,
        description: input.synopsis,
        coverUrl: input.coverUrl || "",
        genres: input.genres,
        tags: input.tags,
        contentWarnings: input.contentWarnings,
        language: input.language,
        publicationStatus: input.publicationStatus,
      })
      .returning();

    await db.insert(rightsDeclarations).values({
      novelId: novel.id,
      status: input.kind === "original" ? "original_owner" : "authorized_license",
      declarationText:
        input.rightsStatement ||
        (input.kind === "original"
          ? "Author confirms ownership of this original work."
          : "Publisher confirms license/authorization to redistribute this imported work."),
      sourceAttribution: input.sourceAttribution,
      declaredByUserId: req.user!.id,
    });

    res.status(201).json({ work: novel });
  } catch (err) {
    next(err);
  }
});

app.post("/api/v1/publish/reports", rateLimit("reports-create", 10), async (req: AuthedRequest, res, next) => {
  try {
    const parsed = createReportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    }
    const db = createServerlessDb();
    const [report] = await db
      .insert(moderationReports)
      .values({
        reporterUserId: req.user?.id ?? null,
        ...parsed.data,
      })
      .returning();
    res.status(201).json({ report });
  } catch (err) {
    next(err);
  }
});

app.use(errorHandler);

app.listen(config.port, config.host, () => {
  logger.info("api_started", {
    host: config.host,
    port: config.port,
    env: config.nodeEnv,
    allowedOrigins: config.allowedOrigins,
  });
});
