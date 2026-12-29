import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { requireDatabaseUrl } from "@novara/config";
import * as schema from "./schema";

export * from "./schema";

export type NovaraDatabase = ReturnType<typeof createServerlessDb>;

/**
 * Pooled HTTP client for Next.js / Vercel serverless routes.
 * Uses @neondatabase/serverless HTTP driver ONLY (zero node-postgres / pg import).
 */
export function createServerlessDb(url = requireDatabaseUrl(process.env, false)) {
  const client = neon(url);
  return drizzleNeonHttp(client, { schema });
}
