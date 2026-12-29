import * as cheerio from "cheerio";
import { validateSafeUrl } from "./ssrf";

export class FetchBlockedError extends Error {
  status: number;
  blocked: boolean;
  permanent: boolean;
  constructor(message: string, status: number, blocked = true, permanent = true) {
    super(message);
    this.name = "FetchBlockedError";
    this.status = status;
    this.blocked = blocked;
    this.permanent = permanent;
  }
}

export interface FetchHtmlOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
}

export interface FetchHtmlResult {
  html: string;
  finalUrl: string;
  status: number;
  contentType: string;
}

const DEFAULT_USER_AGENT = "NovaraArchive/1.0 (+https://localhost; personal novel archiver)";
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_REDIRECTS = 5;

const BLOCK_TITLES = [
  "just a moment",
  "attention required",
  "access denied",
  "checking your browser",
  "verify you are human",
];

const AUTH_REDIRECT_PATTERN = /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i;

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function politeDelay(minMs = 700, maxMs = 1500): Promise<void> {
  const span = Math.max(0, maxMs - minMs);
  const wait = minMs + Math.floor(Math.random() * (span + 1));
  await new Promise((resolve) => setTimeout(resolve, wait));
}

export async function fetchHtmlSafely(
  rawUrl: string,
  options: FetchHtmlOptions = {}
): Promise<FetchHtmlResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;

  let currentUrl = (await validateSafeUrl(rawUrl)).href;
  let hops = 0;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: options.accept ?? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.8",
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new FetchBlockedError(`Request timed out after ${timeoutMs}ms`, 504, false, false);
      }
      throw new FetchBlockedError(
        err instanceof Error ? err.message : "Network error while fetching URL",
        502,
        false,
        false
      );
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new FetchBlockedError(`Redirect response (${res.status}) missing Location header`, 502, false, true);
      }
      hops++;
      if (hops > maxRedirects) {
        throw new FetchBlockedError("Too many redirects", 502, false, true);
      }
      const nextUrl = new URL(location, currentUrl).href;
      if (AUTH_REDIRECT_PATTERN.test(nextUrl) && !AUTH_REDIRECT_PATTERN.test(currentUrl)) {
        throw new FetchBlockedError(
          "Source redirected to a sign-in page — login-gated content is not bypassed.",
          401,
          true,
          true
        );
      }
      currentUrl = (await validateSafeUrl(nextUrl)).href;
      continue;
    }

    if (res.status === 401 || res.status === 403 || res.status === 451) {
      throw new FetchBlockedError(
        `Source denied automated access (HTTP ${res.status}). Respecting access restrictions.`,
        res.status,
        true,
        true
      );
    }
    if (res.status === 429) {
      throw new FetchBlockedError(
        "Source rate-limited the request (HTTP 429). Wait before retrying.",
        429,
        true,
        false
      );
    }
    if (res.status === 404 || res.status === 410) {
      throw new FetchBlockedError(`Page not found (HTTP ${res.status}).`, res.status, false, true);
    }
    if (!res.ok) {
      const isPermanent = res.status >= 400 && res.status < 500;
      throw new FetchBlockedError(`Source returned HTTP ${res.status}.`, res.status, false, isPermanent);
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > maxBytes) {
      throw new FetchBlockedError(
        `Response exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB).`,
        413,
        false,
        true
      );
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text/plain")) {
      throw new FetchBlockedError(`Unexpected content type "${contentType}" — expected HTML.`, 415, false, true);
    }

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new FetchBlockedError("Response body exceeded size limit.", 413, false, true);
          }
          chunks.push(value);
        }
      }
    }
    const html = new TextDecoder("utf-8").decode(concatUint8Arrays(chunks));
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const titleLower = (titleMatch?.[1] || "").trim().toLowerCase();
    if (BLOCK_TITLES.some((t) => titleLower.includes(t))) {
      throw new FetchBlockedError(
        "Source presented an anti-bot or human-verification challenge. Automated retrieval stopped.",
        403,
        true,
        true
      );
    }

    return { html, finalUrl: currentUrl, status: res.status, contentType };
  }
}

export async function fetchDocumentSafely(url: string, options?: FetchHtmlOptions) {
  const result = await fetchHtmlSafely(url, options);
  const $ = cheerio.load(result.html);
  return { $, ...result };
}
