import { NextResponse } from "next/server";
import { detectAdapter } from "@/lib/scraper/registry";
import { getBrowserFallbackStatus } from "@/lib/scraper/browser-fallback";
import { validateSafeUrl, SSRFError } from "@/lib/scraper/ssrf-guard";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { getHealthMapInDb } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rl = checkRateLimit(`detect:${getClientKey(request)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before trying again." },
      { status: 429 }
    );
  }

  let body: { url?: string };
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.url || typeof body.url !== "string") {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  try {
    const safeUrl = await validateSafeUrl(body.url);
    const { info } = detectAdapter(safeUrl.href);
    const browserStatus = getBrowserFallbackStatus();
    if (isPostgresEnabled()) {
      const healthMap = await getHealthMapInDb(getNeonDb());
      return NextResponse.json({
        adapter: { ...info, health: healthMap[info.id] ?? info.health },
        url: safeUrl.href,
        executionMode: browserStatus.executionMode,
        browserFallbackAvailable: browserStatus.available,
        browserFallbackReason: browserStatus.reason,
      });
    }
    return NextResponse.json({
      adapter: info,
      url: safeUrl.href,
      executionMode: browserStatus.executionMode,
      browserFallbackAvailable: browserStatus.available,
      browserFallbackReason: browserStatus.reason,
    });
  } catch (err) {
    if (err instanceof SSRFError) {
      return NextResponse.json({ error: err.message, blocked: true }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect URL" },
      { status: 500 }
    );
  }
}
