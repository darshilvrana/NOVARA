import { createServerlessDb, type NovaraDatabase } from "@novara/database/serverless";
import { loadDatabaseConfig } from "@novara/config";

export type { NovaraDatabase };

const globalForDb = globalThis as unknown as {
  __novaraDb?: NovaraDatabase;
  __novaraTestDb?: NovaraDatabase | null;
};

export function isPostgresEnabled(): boolean {
  if (globalForDb.__novaraTestDb) return true;
  return Boolean(loadDatabaseConfig().databaseUrl);
}

export function getNeonDb(): NovaraDatabase {
  if (globalForDb.__novaraTestDb) return globalForDb.__novaraTestDb;
  if (!globalForDb.__novaraDb) {
    globalForDb.__novaraDb = createServerlessDb();
  }
  return globalForDb.__novaraDb;
}
