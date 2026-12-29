import { validateSafeUrl, SSRFError } from "./ssrf-guard";
import { FetchBlockedError } from "./http-engine";

export interface BrowserFallbackStatus {
  available: boolean;
  executionMode: "local-browser-available" | "serverless-http-only";
  reason: string;
}

const AUTH_REDIRECT_PATTERN = /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i;

/**
 * Checks whether optional local Playwright browser rendering is enabled and available.
 * Never runs on Vercel serverless (which does not support persistent Chromium workers).
 * Never uses stealth fingerprinting, proxy rotation, cookie injection, or auth bypass.
 */
export function getBrowserFallbackStatus(): BrowserFallbackStatus {
  if (process.env.VERCEL === "1") {
    return {
      available: false,
      executionMode: "serverless-http-only",
      reason:
        "Vercel serverless uses HTTP + Cheerio extraction only. Local Playwright browser rendering requires running NOVARA locally with NOVARA_ENABLE_BROWSER_FALLBACK=true.",
    };
  }
  if (process.env.NOVARA_ENABLE_BROWSER_FALLBACK !== "true") {
    return {
      available: false,
      executionMode: "serverless-http-only",
      reason:
        "Browser fallback is disabled by default. Set NOVARA_ENABLE_BROWSER_FALLBACK=true locally (with Chromium installed) to enable public JS-rendered page extraction.",
    };
  }
  return {
    available: true,
    executionMode: "local-browser-available",
    reason: "Local Playwright Chromium rendering is enabled for publicly accessible JS-rendered pages.",
  };
}

interface MinimalPlaywrightPage {
  route(pattern: string, handler: (route: { request(): { url(): string; resourceType(): string }; abort(): Promise<void>; continue(): Promise<void> }) => Promise<void>): Promise<void>;
  goto(url: string, opts: { waitUntil: "networkidle"; timeout: number }): Promise<{ status(): number } | null>;
  url(): string;
  content(): Promise<string>;
}

interface MinimalPlaywrightModule {
  chromium?: {
    launch(opts: { headless: boolean; args: string[] }): Promise<{
      newContext(opts: { userAgent: string; javaScriptEnabled: boolean }): Promise<{ newPage(): Promise<MinimalPlaywrightPage> }>;
      close(): Promise<void>;
    }>;
  };
}

/**
 * Renders a publicly accessible JavaScript page with Playwright when HTTP extraction
 * cannot retrieve dynamic content. Strictly enforces SSRF checks on the initial URL
 * and sub-requests, rejects login redirects, and never bypasses CAPTCHAs or paywalls.
 */
export async function fetchRenderedHtmlSafely(
  rawUrl: string,
  options?: { timeoutMs?: number; maxBytes?: number }
): Promise<{ html: string; finalUrl: string }> {
  const status = getBrowserFallbackStatus();
  if (!status.available) {
    throw new FetchBlockedError(status.reason, 501, false, "unsupported_content");
  }

  const safeTarget = await validateSafeUrl(rawUrl);
  const timeoutMs = Math.min(options?.timeoutMs ?? 20_000, 30_000);
  const maxBytes = options?.maxBytes ?? 4 * 1024 * 1024;

  // Indirect runtime-only import so Vercel / Turbopack never traces or bundles Playwright
  const pkgName = "playwright";
  const pwMod = (await import(/* webpackIgnore: true */ pkgName).catch(() => null)) as MinimalPlaywrightModule | null;
  if (!pwMod?.chromium) {
    throw new FetchBlockedError(
      "Playwright Chromium is not available in this runtime. Install Playwright browsers locally to enable JS fallback.",
      501,
      false,
      "unsupported_content"
    );
  }

  const browser = await pwMod.chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const context = await browser.newContext({
      userAgent: "NovaraArchive/3.0 (+https://localhost; personal novel archiver)",
      javaScriptEnabled: true,
    });
    const page = await context.newPage();

    // Enforce SSRF protection on browser sub-requests (block private/loopback/metadata IPs)
    await page.route("**/*", async (route) => {
      const reqUrl = route.request().url();
      const resourceType = route.request().resourceType();
      if (resourceType === "media" || resourceType === "font") {
        await route.abort();
        return;
      }
      if (!/^https?:\/\//i.test(reqUrl)) {
        await route.abort();
        return;
      }
      try {
        await validateSafeUrl(reqUrl);
        await route.continue();
      } catch {
        await route.abort();
      }
    });

    const resp = await page.goto(safeTarget.href, {
      waitUntil: "networkidle",
      timeout: timeoutMs,
    });

    const finalUrl = page.url();
    if (AUTH_REDIRECT_PATTERN.test(finalUrl) && !AUTH_REDIRECT_PATTERN.test(safeTarget.href)) {
      throw new FetchBlockedError(
        "Source redirected to a sign-in page — login-gated content is not bypassed.",
        401,
        true,
        "login_required"
      );
    }

    const httpStatus = resp?.status() ?? 200;
    if (httpStatus === 401) {
      throw new FetchBlockedError("Source requires sign-in (HTTP 401).", 401, true, "login_required");
    }
    if (httpStatus === 403 || httpStatus === 451) {
      throw new FetchBlockedError(
        `Source denied automated access (HTTP ${httpStatus}).`,
        httpStatus,
        true,
        "anti_bot"
      );
    }

    await validateSafeUrl(finalUrl);
    const html = await page.content();
    if (html.length > maxBytes) {
      throw new FetchBlockedError("Rendered page exceeded maximum allowed size.", 413, false, "unsupported_content");
    }
    return { html, finalUrl };
  } catch (err) {
    if (err instanceof SSRFError || err instanceof FetchBlockedError) throw err;
    throw new FetchBlockedError(
      err instanceof Error ? err.message : "Browser rendering failed.",
      502,
      false,
      "network_error"
    );
  } finally {
    await browser.close().catch(() => {});
  }
}
