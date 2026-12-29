import { neon, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleNeonPool } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import { requireDatabaseUrl, loadDatabaseConfig, redactSecret } from "@novara/config";
import * as schema from "./schema";

export type NovaraDatabase = ReturnType<typeof createServerlessDb>;

/**
 * Pooled HTTP client ideal for Vercel serverless / edge-safe Node routes.
 * Uses Neon's pooled DATABASE_URL (PgBouncer).
 */
export function createServerlessDb(url = requireDatabaseUrl(process.env, false)) {
  const client = neon(url);
  return drizzleNeonHttp(client, { schema });
}

/**
 * Persistent WebSocket Pool for long-lived Node services (Render API / Worker)
 * requiring interactive transactions (e.g., FOR UPDATE SKIP LOCKED job claims).
 */
export function createPooledDb(url = requireDatabaseUrl(process.env, false)) {
  const isNeonHost = /\.neon\.tech/i.test(url);
  if (isNeonHost) {
    const pool = new Pool({ connectionString: url });
    return { db: drizzleNeonPool(pool, { schema }), pool };
  }
  const pool = new PgPool({ connectionString: url, max: 10 });
  return { db: drizzlePg(pool, { schema }), pool };
}

/** Non-throwing connectivity check for /ready health probes */
export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  isPooled: boolean;
  latencyMs: number | null;
  error: string | null;
}> {
  const cfg = loadDatabaseConfig();
  if (!cfg.databaseUrl) {
    return {
      configured: false,
      connected: false,
      isPooled: false,
      latencyMs: null,
      error: "DATABASE_URL is not configured",
    };
  }
  const started = Date.now();
  try {
    const sqlClient = neon(cfg.databaseUrl);
    await sqlClient`SELECT 1`;
    return {
      configured: true,
      connected: true,
      isPooled: cfg.isPooled,
      latencyMs: Date.now() - started,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      isPooled: cfg.isPooled,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? redactSecret(err.message) : "Database connectivity failed",
    };
  }
}
