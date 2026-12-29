import type { Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { eq, gt, and } from "drizzle-orm";
import { loadServerConfig, redactSecret } from "@novara/config";
import { createServerlessDb, userSessions, users } from "@novara/database";
import { createLogger, type SafeUserSummary } from "@novara/shared";

const logger = createLogger("novara-api");
const config = loadServerConfig();

export interface AuthedRequest extends Request {
  requestId?: string;
  user?: SafeUserSummary;
  sessionId?: string;
}

export function attachRequestId(req: AuthedRequest, res: Response, next: NextFunction) {
  const id = (req.headers["x-request-id"] as string) || crypto.randomUUID();
  req.requestId = id;
  res.setHeader("x-request-id", id);
  next();
}

export function requestLogger(req: AuthedRequest, res: Response, next: NextFunction) {
  const started = Date.now();
  res.on("finish", () => {
    logger.info("http_request", {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      status: res.statusCode,
      durationMs: Date.now() - started,
      userId: req.user?.id ?? null,
    });
  });
  next();
}

/** Reject state-changing cookie requests from unauthorized Origins (CSRF defense) */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  const origin = req.headers.origin;
  if (!origin) return next(); // Non-browser CLI/worker requests carry no Origin header
  const normalized = origin.replace(/\/+$/, "");
  if (config.allowedOrigins.includes(normalized)) return next();
  return res.status(403).json({
    error: { code: "CSRF_ORIGIN_BLOCKED", message: "Origin not permitted for state-changing request." },
  });
}

/** Simple sliding-window in-memory limiter (swap to Redis when scaling horizontally) */
const buckets = new Map<string, number[]>();
export function rateLimit(keyPrefix: string, maxRequests = config.rateLimitMaxRequests, windowMs = config.rateLimitWindowMs) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      res.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({
        error: { code: "RATE_LIMITED", message: "Too many requests. Please slow down." },
      });
    }
    hits.push(now);
    buckets.set(key, hits);
    next();
  };
}

function parseCookieHeader(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    if (!process.env.DATABASE_URL) return next();
    const raw = parseCookieHeader(req.headers.cookie, config.sessionCookieName);
    if (!raw) return next();

    const tokenHash = crypto.createHash("sha256").update(raw).digest("hex");
    const db = createServerlessDb();
    const rows = await db
      .select({
        sessionId: userSessions.id,
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        avatarUrl: users.avatarUrl,
        isPublicProfile: users.isPublicProfile,
        createdAt: users.createdAt,
      })
      .from(userSessions)
      .innerJoin(users, eq(users.id, userSessions.userId))
      .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
      .limit(1);

    const row = rows[0];
    if (row) {
      req.sessionId = row.sessionId;
      req.user = {
        id: row.userId,
        username: row.username,
        displayName: row.displayName,
        role: row.role,
        avatarUrl: row.avatarUrl,
        isPublicProfile: row.isPublicProfile,
        createdAt: row.createdAt.toISOString(),
      };
    }
  } catch (err) {
    logger.warn("auth_lookup_failed", { error: err instanceof Error ? err.message : String(err) });
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Authentication required.", requestId: req.requestId },
    });
  }
  next();
}

export function errorHandler(err: unknown, req: AuthedRequest, res: Response, _next: NextFunction) {
  void _next;
  const message = err instanceof Error ? err.message : "Internal server error";
  if (message === "Origin blocked by CORS policy") {
    logger.warn("cors_origin_blocked", { requestId: req.requestId, origin: req.headers.origin ?? null });
    return res.status(403).json({
      error: {
        code: "CORS_ORIGIN_BLOCKED",
        message: "Origin is not permitted by CORS policy.",
        requestId: req.requestId,
      },
    });
  }
  logger.error("unhandled_error", { requestId: req.requestId, error: redactSecret(message) });
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: config.nodeEnv === "production" ? "An unexpected error occurred." : message,
      requestId: req.requestId,
    },
  });
}
