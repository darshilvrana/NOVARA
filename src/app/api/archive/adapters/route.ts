import { NextResponse } from "next/server";
import { listAdapters } from "@/lib/scraper/registry";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { getHealthMapInDb } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function GET() {
  const base = listAdapters();
  if (isPostgresEnabled()) {
    const healthMap = await getHealthMapInDb(getNeonDb());
    return NextResponse.json({
      adapters: base.map((a) => ({
        ...a,
        health: healthMap[a.id] ?? a.health,
      })),
      engine: "http-cheerio",
      browserWorkerConfigured: process.env.WORKER_ENABLE_PLAYWRIGHT === "true",
    });
  }

  return NextResponse.json({
    adapters: base,
    engine: "http-cheerio",
    browserWorkerConfigured: false,
  });
}
