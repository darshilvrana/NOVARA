import { fetchDocumentSafely } from "../http-engine";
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
 * FanMTL Adapter — ported from WebScrapper's FanMTLAdapter.js.
 * Uses HTTP + Cheerio with FanMTL selectors; dynamic JS-expanded lists may require
 * the optional Playwright worker service.
 */
export class FanMTLAdapter implements SiteAdapter {
  readonly id = "fanmtl";
  readonly name = "FanMTL";
  readonly description = "Machine-translated web novels (fanmtl.com)";
  readonly domains = ["fanmtl.com"];
  readonly isGeneric = false;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: false,
    content: true,
    requiresBrowserFallback: true,
  };
  readonly compatibility = {
    state: "partial_availability" as const,
    label: "Partial Availability",
    reason: "Metadata and server-rendered chapters work directly; dynamically expanded chapter lists may be incomplete without a dedicated worker.",
    alternatives: [
      "Import missing chapters via EPUB/HTML/TXT file import",
      "Paste authorized chapter text directly into your private archive",
    ],
  };

  matchUrl(url: string): boolean {
    return /fanmtl\.com/i.test(url);
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const title = firstText($, ["h1", ".novel-title", ".book-name", '[class*="title"] h1', ".name"]);
    const author = firstText($, [".author", '[class*="author"]', ".info a", ".writer"]);
    const rawCover =
      firstAttr($, [".novel-cover img", ".book-cover img", ".cover img", 'img[class*="cover"]'], "data-src") ||
      firstAttr($, [".novel-cover img", ".book-cover img", ".cover img", 'img[class*="cover"]'], "src") ||
      firstAttr($, ['meta[property="og:image"]'], "content");
    const description =
      firstText($, [".novel-synopsis", ".description", ".summary", '[class*="synopsis"]', '[class*="desc"]']) ||
      firstAttr($, ['meta[property="og:description"]'], "content");
    const status = firstText($, [".status", '[class*="status"]', ".state"]) || "Unknown";

    const genres: string[] = [];
    $('.genre a, .tags a, [class*="genre"] a, [class*="tag"] a, .categories a').each((_, el) => {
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
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const raw: { title: string; url: string }[] = [];

    $('.chapter-list a, [class*="chapter"] a, .list-chapter a, ul.chapters a, .volume a').each(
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
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const title = firstText($, ["h1", ".chapter-title", '[class*="chapter-title"]']) || "Chapter";
    const el = $('.chapter-content, .content, .text-content, [class*="chapter-body"], article, .reading-content').first();
    if (!el.length) {
      throw new Error("Could not locate FanMTL chapter content in server-rendered HTML.");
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
