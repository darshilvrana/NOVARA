import { NextResponse } from "next/server";
import { detectAdapter, recordAdapterOutcome } from "@/lib/scraper/registry";
import { normalizeChapters } from "@/lib/scraper/adapters/base";
import { getBrowserFallbackStatus } from "@/lib/scraper/browser-fallback";
import { extractUniqueVolumes, scoreChapterListConfidence } from "@/lib/scraper/extraction-engine";
import { FetchBlockedError } from "@/lib/scraper/http-engine";
import { SSRFError, validateSafeUrl } from "@/lib/scraper/ssrf-guard";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { recordAdapterOutcomeInDb } from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rl = checkRateLimit(`chapters:${getClientKey(request)}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before discovering more chapter lists." },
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

  const usePg = isPostgresEnabled();
  let adapterId = "unknown";
  let detectedInfo: ReturnType<typeof detectAdapter>["info"] | null = null;
  try {
    const safeUrl = await validateSafeUrl(body.url);
    const { adapter, info } = detectAdapter(safeUrl.href);
    adapterId = adapter.id;
    detectedInfo = info;

    const rawChapters = await adapter.discoverChapters(safeUrl.href);
    const normalized = normalizeChapters(
      rawChapters.map((c) => ({
        title: c.title,
        url: c.url,
        explicitNumber: c.number,
        volume: c.volume ?? null,
      }))
    );
    const browserStatus = getBrowserFallbackStatus();
    const volumes = extractUniqueVolumes(normalized.chapters);
    const confidence = scoreChapterListConfidence(
      normalized.chapters,
      normalized.duplicatesRemoved,
      normalized.missingNumbers,
      adapter.capabilities.requiresBrowserFallback && normalized.chapters.length < 5
    );

    if (usePg) await recordAdapterOutcomeInDb(getNeonDb(), adapter.id, "chapters", true);
    else recordAdapterOutcome(adapter.id, "chapters", true);

    return NextResponse.json({
      chapters: normalized.chapters,
      total: normalized.chapters.length,
      duplicatesRemoved: normalized.duplicatesRemoved,
      missingNumbers: normalized.missingNumbers,
      volumes,
      canonicalUrl: safeUrl.href,
      adapterId: adapter.id,
      adapterName: adapter.name,
      extractionLayer: adapter.isGeneric ? "generic_heuristic" : "http_cheerio",
      confidence,
      executionMode: browserStatus.executionMode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to discover chapters";
    if (err instanceof SSRFError) {
      return NextResponse.json({ error: message, blocked: true }, { status: 400 });
    }
    if (err instanceof FetchBlockedError) {
      if (usePg) await recordAdapterOutcomeInDb(getNeonDb(), adapterId, "chapters", false, message, err.blocked);
      else recordAdapterOutcome(adapterId, "chapters", false, message, err.blocked);
      return NextResponse.json(
        {
          error: message,
          blocked: err.blocked,
          code: err.code,
          adapter: detectedInfo,
        },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    if (adapterId !== "unknown") {
      if (usePg) await recordAdapterOutcomeInDb(getNeonDb(), adapterId, "chapters", false, message, false);
      else recordAdapterOutcome(adapterId, "chapters", false, message, false);
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
