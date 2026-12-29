import { FetchBlockedError, fetchDocumentSafely } from "../http-engine";
import { cleanChapterHtml } from "../content-cleaner";
import type {
  DiscoveredChapter,
  ExtractedChapterContent,
  ExtractedMetadata,
} from "../types";
import {
  type SiteAdapter,
  firstAttr,
  firstText,
  normalizeCanonicalUrl,
  normalizeChapters,
  resolveAbsoluteUrl,
} from "./base";

/**
 * WTR-Lab Adapter — ported from WebScrapper's WTRLabAdapter.js.
 * Uses HTTP + Cheerio; dynamic client-side chapters may require the optional worker.
 */
export class WTRLabAdapter implements SiteAdapter {
  readonly id = "wtrlab";
  readonly version = "3.0.0";
  readonly name = "WTR-Lab";
  readonly description = "Web novel translation lab (wtr-lab.com)";
  readonly domains = ["wtr-lab.com", "wtr-lab.net"];
  readonly isGeneric = false;
  readonly capabilities = {
    metadata: true,
    chapters: false,
    pagination: false,
    content: false,
    requiresBrowserFallback: true,
  };
  readonly compatibility = {
    state: "supported_login_restricted" as const,
    label: "Login-Restricted",
    reason:
      "WTR-Lab redirects chapter pages (and often novel catalogs) to a sign-in wall. NOVARA never bypasses authentication, CAPTCHAs, paywalls, or requests your website cookies/passwords.",
    alternatives: [
      "Import an authorized EPUB, HTML, or TXT file into your private NOVARA archive",
      "Paste authorized chapter text directly in Guided Import or EPUB 3 Studio",
      "Read directly on WTR-Lab in your browser with your own account",
    ],
  };

  matchUrl(url: string): boolean {
    return /wtr-lab\.(com|net)/i.test(url);
  }

  private parseWtrChapterUrl(url: string): { novelSlugUrl: string; chapterNumber: number } | null {
    const match = url.match(/^(https?:\/\/[^/]+\/[a-z]{2}\/novel\/\d+\/[^/?#]+)\/chapter-(\d+)/i);
    if (!match) return null;
    return {
      novelSlugUrl: match[1],
      chapterNumber: parseInt(match[2], 10),
    };
  }

  private assertNotAuthPage(url: string, html?: string): void {
    const chapterInfo = this.parseWtrChapterUrl(url);
    const isAuthUrl = /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(url);
    const isAuthHtml =
      html !== undefined &&
      (/type=needs_login/i.test(html) ||
        (/sign in to continue|please sign in|login required/i.test(html) &&
          !/chapter-content|reading-content/i.test(html)));

    if (isAuthUrl || isAuthHtml) {
      const chHint = chapterInfo ? ` (Chapter ${chapterInfo.chapterNumber})` : "";
      throw new FetchBlockedError(
        `WTR-Lab redirected to a sign-in page${chHint} — login-gated content is not bypassed. Use File Import (EPUB/HTML/TXT) or Paste Chapter Text for authorized copies.`,
        401,
        true,
        "login_required"
      );
    }
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    this.assertNotAuthPage(url);
    const chapterInfo = this.parseWtrChapterUrl(url);
    const targetUrl = chapterInfo ? chapterInfo.novelSlugUrl : url;
    const { $, finalUrl, html } = await fetchDocumentSafely(targetUrl);
    this.assertNotAuthPage(finalUrl, html);
    const title = firstText($, ["h1", ".novel-title", '[class*="title"] h1', ".series-title"]);
    const author = firstText($, [".author", '[class*="author"]']);
    const rawCover =
      firstAttr($, [".cover img", ".novel-cover img", 'img[class*="cover"]', ".thumbnail img"], "src") ||
      firstAttr($, ['meta[property="og:image"]'], "content");
    const description =
      firstText($, [".description", ".synopsis", '[class*="synopsis"]', '[class*="desc"]', ".summary"]) ||
      firstAttr($, ['meta[property="og:description"]'], "content");
    const status = firstText($, [".status", '[class*="status"]']) || "Unknown";

    const genres: string[] = [];
    $('.genre a, .tags a, [class*="tag"] a, .categories a').each((_, el) => {
      const g = $(el).text().trim();
      if (g) genres.push(g);
    });

    return {
      title: title || "Untitled Novel",
      author: author || "Unknown Author",
      coverUrl: resolveAbsoluteUrl(rawCover, finalUrl),
      description,
      genres: Array.from(new Set(genres)),
      status,
      canonicalUrl: normalizeCanonicalUrl($, finalUrl),
      adapterId: this.id,
      adapterName: this.name,
    };
  }

  async discoverChapters(url: string): Promise<DiscoveredChapter[]> {
    this.assertNotAuthPage(url);
    const chapterInfo = this.parseWtrChapterUrl(url);
    const targetUrl = chapterInfo ? chapterInfo.novelSlugUrl : url;
    const { $, finalUrl, html } = await fetchDocumentSafely(targetUrl);
    this.assertNotAuthPage(finalUrl, html);
    const raw: { title: string; url: string }[] = [];

    $('.chapter-list a, [class*="chapter"] a, .list a[href*="chapter"], .episodes a').each(
      (_, el) => {
        const href = $(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, finalUrl);
        const title = $(el).text().trim();
        if (absUrl && title) raw.push({ title, url: absUrl });
      }
    );

    const chapters = normalizeChapters(raw).chapters;
    if (chapters.length === 0) {
      throw new FetchBlockedError(
        "Novel page loaded, but WTR-Lab chapters are unavailable without client-side scripts or sign-in. Import an authorized EPUB/HTML/TXT file or paste chapter text instead.",
        401,
        true,
        "login_required"
      );
    }
    return chapters;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    this.assertNotAuthPage(url);
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    this.assertNotAuthPage(finalUrl, html);
    const title = firstText($, ["h1", ".chapter-title", '[class*="chapter-title"]']) || "Chapter";
    const el = $('.chapter-content, .content, article, [class*="chapter-body"], .reading-content').first();
    if (!el.length) {
      throw new FetchBlockedError(
        "WTR-Lab chapter content is unavailable without sign-in or client-side rendering. NOVARA does not bypass login restrictions.",
        401,
        true,
        "login_required"
      );
    }
    const cleaned = cleanChapterHtml(el.html() || "", finalUrl);
    return {
      title,
      html: cleaned.html,
      wordCount: cleaned.wordCount,
      hash: cleaned.hash,
      images: cleaned.images,
      url: finalUrl,
    };
  }
}
