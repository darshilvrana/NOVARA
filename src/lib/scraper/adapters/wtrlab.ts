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
  readonly name = "WTR-Lab";
  readonly description = "Web novel translation lab (wtr-lab.com)";
  readonly domains = ["wtr-lab.com", "wtr-lab.net"];
  readonly isGeneric = false;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: false,
    content: true,
    requiresBrowserFallback: true,
  };

  matchUrl(url: string): boolean {
    return /wtr-lab\.(com|net)/i.test(url);
  }

  private assertNotAuthPage(url: string): void {
    if (/\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(url)) {
      throw new FetchBlockedError(
        "WTR-Lab redirected to a sign-in page — login-gated content is not bypassed.",
        401,
        true
      );
    }
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    this.assertNotAuthPage(url);
    const { $, finalUrl } = await fetchDocumentSafely(url);
    this.assertNotAuthPage(finalUrl);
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
    const { $, finalUrl } = await fetchDocumentSafely(url);
    this.assertNotAuthPage(finalUrl);
    const raw: { title: string; url: string }[] = [];

    $('.chapter-list a, [class*="chapter"] a, .list a[href*="chapter"], .episodes a').each(
      (_, el) => {
        const href = $(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, finalUrl);
        const title = $(el).text().trim();
        if (absUrl && title) raw.push({ title, url: absUrl });
      }
    );

    return normalizeChapters(raw).chapters;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    this.assertNotAuthPage(url);
    const { $, finalUrl } = await fetchDocumentSafely(url);
    this.assertNotAuthPage(finalUrl);
    const title = firstText($, ["h1", ".chapter-title", '[class*="chapter-title"]']) || "Chapter";
    const el = $('.chapter-content, .content, article, [class*="chapter-body"], .reading-content').first();
    if (!el.length) {
      throw new Error("Could not locate WTR-Lab chapter content in server-rendered HTML.");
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
