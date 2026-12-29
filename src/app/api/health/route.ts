import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { redactSecret } from "@novara/config";
import { isStorageConfigured } from "@novara/storage/light";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET() {
  const dbEnabled = isPostgresEnabled();
  let dbConnected = false;
  let dbLatencyMs: number | null = null;
  let dbError: string | null = null;

  if (dbEnabled) {
    const started = Date.now();
    try {
      await getNeonDb().execute(sql`SELECT 1`);
      dbConnected = true;
      dbLatencyMs = Date.now() - started;
    } catch (err) {
      dbLatencyMs = Date.now() - started;
      dbError = err instanceof Error ? redactSecret(err.message) : "Database ping failed";
    }
  }

  const storageConfigured = isStorageConfigured();
  const ready = !dbEnabled || dbConnected;

  return NextResponse.json(
    {
      ok: true,
      service: "novara-web",
      persistenceMode: dbEnabled ? "postgres" : "local-json",
      dependencies: {
        database: {
          configured: dbEnabled,
          connected: dbConnected,
          latencyMs: dbLatencyMs,
          error: dbError,
        },
        objectStorage: {
          configured: storageConfigured,
        },
        worker: {
          mode: dbEnabled ? "external-postgres-queue" : "in-process-fallback",
          note: "Check separate Render worker /health on port 4100.",
        },
      },
    },
    { status: ready ? 200 : 503 }
  );
}
