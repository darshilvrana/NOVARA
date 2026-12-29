export type NodeEnv = "development" | "preview" | "production" | "test";

export interface DatabaseConfig {
  /** Neon pooled connection string (PgBouncer) for runtime / serverless access */
  databaseUrl: string;
  /** Neon direct (unpooled) connection string for migrations */
  directUrl: string;
  /** True when running against Neon serverless pooled endpoint */
  isPooled: boolean;
}

export interface ObjectStorageConfig {
  provider: "r2" | "s3" | "b2" | "unconfigured";
  bucket: string | null;
  endpoint: string | null;
  region: string;
  accessKeyId: string | null;
  secretAccessKey: string | null;
  publicBaseUrl: string | null;
  maxUploadBytes: number;
}

export interface ServerConfig {
  nodeEnv: NodeEnv;
  port: number;
  host: string;
  allowedOrigins: string[];
  sessionCookieName: string;
  sessionTtlDays: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  trustProxy: boolean;
}

export interface WorkerConfig {
  nodeEnv: NodeEnv;
  workerId: string;
  pollIntervalMs: number;
  maxConcurrentJobs: number;
  lockTimeoutMs: number;
  chapterDelayMinMs: number;
  chapterDelayMaxMs: number;
  maxRetriesPerChapter: number;
  enablePlaywright: boolean;
  healthPort: number;
}

function parseEnvName(raw?: string): NodeEnv {
  if (raw === "production" || raw === "preview" || raw === "test") return raw;
  return "development";
}

function parseIntEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function parseListEnv(raw: string | undefined, fallback: string[]): string[] {
  if (!raw?.trim()) return fallback;
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const databaseUrl = env.DATABASE_URL?.trim() || "";
  const directUrl = env.DATABASE_URL_UNPOOLED?.trim() || env.DIRECT_URL?.trim() || databaseUrl;
  const isPooled = /-pooler\./i.test(databaseUrl) || /pgbouncer=true/i.test(databaseUrl);
  return { databaseUrl, directUrl, isPooled };
}

export function requireDatabaseUrl(env: NodeJS.ProcessEnv = process.env, direct = false): string {
  const cfg = loadDatabaseConfig(env);
  const url = direct ? cfg.directUrl : cfg.databaseUrl;
  if (!url) {
    throw new Error(
      direct
        ? "Missing DATABASE_URL_UNPOOLED (or DATABASE_URL) for Neon PostgreSQL migrations."
        : "Missing DATABASE_URL for Neon PostgreSQL connection."
    );
  }
  return url;
}

export function loadObjectStorageConfig(env: NodeJS.ProcessEnv = process.env): ObjectStorageConfig {
  const bucket = env.STORAGE_BUCKET?.trim() || null;
  const endpoint = env.STORAGE_ENDPOINT?.trim() || null;
  const accessKeyId = env.STORAGE_ACCESS_KEY_ID?.trim() || null;
  const secretAccessKey = env.STORAGE_SECRET_ACCESS_KEY?.trim() || null;
  const rawProvider = env.STORAGE_PROVIDER?.trim().toLowerCase();

  const explicitlyDisabled =
    rawProvider === "disabled" || rawProvider === "none" || rawProvider === "unconfigured";
  const configured = !explicitlyDisabled && Boolean(bucket && accessKeyId && secretAccessKey);
  const provider: ObjectStorageConfig["provider"] = !configured
    ? "unconfigured"
    : rawProvider === "r2" || rawProvider === "b2" || rawProvider === "s3"
    ? rawProvider
    : endpoint?.includes("r2.cloudflarestorage.com")
    ? "r2"
    : endpoint?.includes("backblazeb2.com")
    ? "b2"
    : "s3";

  return {
    provider,
    bucket,
    endpoint,
    region: env.STORAGE_REGION?.trim() || (provider === "r2" ? "auto" : "us-east-1"),
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: env.STORAGE_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") || null,
    maxUploadBytes: parseIntEnv(env.STORAGE_MAX_UPLOAD_BYTES, 25 * 1024 * 1024, 1024, 100 * 1024 * 1024),
  };
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = parseEnvName(env.VERCEL_ENV || env.NODE_ENV);
  return {
    nodeEnv,
    port: parseIntEnv(env.PORT, 4000, 1, 65535),
    host: env.HOST?.trim() || "0.0.0.0",
    allowedOrigins: parseListEnv(env.ALLOWED_ORIGINS, [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]),
    sessionCookieName: env.SESSION_COOKIE_NAME?.trim() || "novara_session",
    sessionTtlDays: parseIntEnv(env.SESSION_TTL_DAYS, 30, 1, 90),
    rateLimitWindowMs: parseIntEnv(env.RATE_LIMIT_WINDOW_MS, 60_000, 1_000, 3_600_000),
    rateLimitMaxRequests: parseIntEnv(env.RATE_LIMIT_MAX_REQUESTS, 120, 5, 10_000),
    trustProxy: env.TRUST_PROXY === "true" || nodeEnv === "production",
  };
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const nodeEnv = parseEnvName(env.NODE_ENV);
  const hostSuffix = env.RENDER_INSTANCE_ID?.slice(0, 8) || String(process.pid);
  return {
    nodeEnv,
    workerId: env.WORKER_ID?.trim() || `novara-worker-${hostSuffix}`,
    pollIntervalMs: parseIntEnv(env.WORKER_POLL_INTERVAL_MS, 3_000, 500, 60_000),
    maxConcurrentJobs: parseIntEnv(env.WORKER_MAX_CONCURRENT_JOBS, 2, 1, 8),
    lockTimeoutMs: parseIntEnv(env.WORKER_LOCK_TIMEOUT_MS, 5 * 60_000, 30_000, 60 * 60_000),
    chapterDelayMinMs: parseIntEnv(env.WORKER_CHAPTER_DELAY_MIN_MS, 600, 100, 10_000),
    chapterDelayMaxMs: parseIntEnv(env.WORKER_CHAPTER_DELAY_MAX_MS, 1_400, 200, 20_000),
    maxRetriesPerChapter: parseIntEnv(env.WORKER_MAX_RETRIES, 3, 0, 10),
    enablePlaywright: env.WORKER_ENABLE_PLAYWRIGHT === "true",
    healthPort: parseIntEnv(env.PORT, 4100, 1, 65535),
  };
}

/** Mask credentials in URLs or strings before logging */
export function redactSecret(input: string): string {
  return input
    .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, "$1***$2")
    .replace(/(bearer\s+)[A-Za-z0-9._\-]+/gi, "$1***")
    .replace(/(novara_session=)[^;\s]+/gi, "$1***");
}
