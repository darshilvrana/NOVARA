import { NextResponse } from "next/server";
import { detectAdapter, recordAdapterOutcome } from "@/lib/scraper/registry";
import { getBrowserFallbackStatus } from "@/lib/scraper/browser-fallback";
import { scoreMetadataConfidence } from "@/lib/scraper/extraction-engine";
import { FetchBlockedError } from "@/lib/scraper/http-engine";
import { SSRFError, validateSafeUrl } from "@/lib/scraper/ssrf-guard";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getAuthContext } from "@/lib/account/auth";
import { registerExternalDiscovery } from "@/lib/catalog/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import {
  recordAdapterOutcomeInDb,
  registerExternalDiscoveryInDb,
} from "@/lib/db/helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rl = checkRateLimit(`metadata:${getClientKey(request)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before making more metadata requests." },
      { status: 429 }
    );
  }

  let body: { url?: string; registerDiscovery?: boolean };
  try {
    body = (await request.json()) as typeof body;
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

    const metadata = await adapter.extractMetadata(safeUrl.href);
    const browserStatus = getBrowserFallbackStatus();
    const confidence = scoreMetadataConfidence(
      metadata,
      adapter.capabilities.requiresBrowserFallback && (!metadata.description || metadata.title === "Untitled Novel")
    );
    if (usePg) {
      await recordAdapterOutcomeInDb(getNeonDb(), adapter.id, "metadata", true);
    } else {
      recordAdapterOutcome(adapter.id, "metadata", true);
    }

    let sharedDiscovery = null;
    if (body.registerDiscovery !== false) {
      const ctx = await getAuthContext();
      if (usePg) {
        sharedDiscovery = await registerExternalDiscoveryInDb(getNeonDb(), {
          sourceUrl: metadata.canonicalUrl || safeUrl.href,
          metadata,
          contributorUserId: ctx?.user.id,
        });
      } else {
        sharedDiscovery = registerExternalDiscovery({
          sourceUrl: metadata.canonicalUrl || safeUrl.href,
          metadata,
          contributorUserId: ctx?.user.id,
        });
      }
    }

    return NextResponse.json({
      metadata,
      adapter: info,
      sharedDiscovery,
      extractionLayer: adapter.isGeneric ? "generic_heuristic" : "http_cheerio",
      confidence,
      executionMode: browserStatus.executionMode,
      browserFallbackAvailable: browserStatus.available,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to extract metadata";
    if (err instanceof SSRFError) {
      return NextResponse.json({ error: message, blocked: true }, { status: 400 });
    }
    if (err instanceof FetchBlockedError) {
      if (usePg) await recordAdapterOutcomeInDb(getNeonDb(), adapterId, "metadata", false, message, err.blocked);
      else recordAdapterOutcome(adapterId, "metadata", false, message, err.blocked);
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
      if (usePg) await recordAdapterOutcomeInDb(getNeonDb(), adapterId, "metadata", false, message, false);
      else recordAdapterOutcome(adapterId, "metadata", false, message, false);
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
