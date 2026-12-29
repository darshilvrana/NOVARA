import * as cheerio from "cheerio";
import { FetchBlockedError, fetchDocumentSafely, politeDelay } from "../http-engine";
import { fetchRenderedHtmlSafely, getBrowserFallbackStatus } from "../browser-fallback";
import { cleanChapterHtml } from "../content-cleaner";
import { detectNeedsBrowserRendering, extractVolumeLabel } from "../extraction-engine";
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
 * FanMTL Adapter v3.0 — supports server-rendered metadata, multi-page TOC pagination,
 * volume label detection, and optional local Playwright fallback for dynamic lists.
 */
export class FanMTLAdapter implements SiteAdapter {
  readonly id = "fanmtl";
  readonly version = "3.0.0";
  readonly name = "FanMTL";
  readonly description = "Machine-translated web novels (fanmtl.com)";
  readonly domains = ["fanmtl.com"];
  readonly isGeneric = false;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: true,
    content: true,
    requiresBrowserFallback: true,
  };
  readonly compatibility = {
    state: "partial_availability" as const,
    label: "Partial Availability",
    reason:
      "Server-rendered metadata, chapters, and paginated TOC links work directly; dynamically expanded JS lists use local Playwright fallback when enabled.",
    alternatives: [
      "Enable local browser fallback (NOVARA_ENABLE_BROWSER_FALLBACK=true) for JS-rendered pages",
      "Import authorized EPUB, HTML, or TXT files directly into IndexedDB",
    ],
  };

  matchUrl(url: string): boolean {
    return /fanmtl\.com/i.test(url);
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const title = firstText($, ["h1.novel-title", "h1", ".novel-title", ".book-name", '[class*="title"] h1', ".name"]);
    const author = firstText($, ['span[itemprop="author"]', ".author span:last-child", ".author", '[class*="author"]', ".info a", ".writer"]);
    const rawCover =
      firstAttr($, [".novel-cover img", ".book-cover img", ".cover img", 'img[class*="cover"]'], "data-src") ||
      firstAttr($, [".novel-cover img", ".book-cover img", ".cover img", 'img[class*="cover"]'], "src") ||
      firstAttr($, ['meta[property="og:image"]'], "content");
    const description =
      firstText($, [".summary .content", ".novel-synopsis", ".description", ".summary", '[class*="synopsis"]', '[class*="desc"]']) ||
      firstAttr($, ['meta[property="og:description"]'], "content");
    const status = firstText($, [".header-stats strong", ".status", '[class*="status"]', ".state"]) || "Unknown";

    const genres: string[] = [];
    $('.categories a.property-item, .genre a, .tags a, [class*="genre"] a, [class*="tag"] a, .categories a').each((_, el) => {
      const g = $(el).text().trim();
      if (g) genres.push(g);
    });

    if (!title && detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      const $r = cheerio.load(rendered.html);
      return {
        title: firstText($r, ["h1", ".novel-title", ".book-name"]) || "Untitled Novel",
        author: firstText($r, ['span[itemprop="author"]', ".author"]) || "Unknown Author",
        coverUrl: resolveAbsoluteUrl(
          firstAttr($r, [".cover img", 'meta[property="og:image"]'], "src") ||
            firstAttr($r, ['meta[property="og:image"]'], "content"),
          rendered.finalUrl
        ),
        description: firstText($r, [".summary .content", ".description", ".summary"]),
        genres: Array.from(new Set(genres)),
        status,
        canonicalUrl: normalizeCanonicalUrl($r, rendered.finalUrl),
        adapterId: this.id,
        adapterName: this.name,
      };
    }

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
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const origin = new URL(finalUrl).origin;
    const raw: { title: string; url: string; volume?: string | null }[] = [];
    const visitedPages = new Set<string>([finalUrl]);

    const collect = (doc: typeof $, base: string) => {
      doc('ul.chapter-list li a, .chapter-list a, [class*="chapter"] a, .list-chapter a, ul.chapters a, .volume a').each(
        (_, el) => {
          const href = doc(el).attr("href");
          const absUrl = resolveAbsoluteUrl(href, base);
          if (!absUrl || /\/e\/extend\/|\/search\//i.test(absUrl)) return;
          const title = doc(el).text().replace(/\s+/g, " ").trim();
          const volHeading = doc(el).closest("section, .volume, .box").find("h2, h3, .volume-title").first().text().trim();
          if (title) {
            raw.push({
              title,
              url: absUrl,
              volume: extractVolumeLabel(volHeading) || extractVolumeLabel(title),
            });
          }
        }
      );
    };

    collect($, finalUrl);

    // Follow paginated chapter list links politely (capped at 25 pages)
    let nextPageUrl: string | null = null;
    const findNext = (doc: typeof $, base: string): string | null => {
      const rel = doc('.pagination a[rel="next"], a[rel="next"]').first().attr("href");
      if (rel) return resolveAbsoluteUrl(rel, base);
      let found: string | null = null;
      doc(".pagination a[href]").each((_, el) => {
        const txt = doc(el).text().trim().toLowerCase();
        if (!found && (txt === ">" || txt === "next" || txt === "»")) {
          found = resolveAbsoluteUrl(doc(el).attr("href"), base);
        }
      });
      return found;
    };

    nextPageUrl = findNext($, finalUrl);
    let pagesFetched = 1;
    while (nextPageUrl && !visitedPages.has(nextPageUrl) && pagesFetched < 25) {
      if (!nextPageUrl.startsWith(origin)) break;
      visitedPages.add(nextPageUrl);
      await politeDelay(350, 650);
      try {
        const pageDoc = await fetchDocumentSafely(nextPageUrl);
        collect(pageDoc.$, pageDoc.finalUrl);
        nextPageUrl = findNext(pageDoc.$, pageDoc.finalUrl);
        pagesFetched++;
      } catch {
        break;
      }
    }

    // Optional local Playwright fallback for publicly accessible JS-rendered chapter lists
    if (raw.length === 0 && detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      const $r = cheerio.load(rendered.html);
      collect($r, rendered.finalUrl);
    }

    const normalized = normalizeChapters(raw).chapters;
    if (normalized.length === 0) {
      throw new FetchBlockedError(
        "No FanMTL chapters found in server-rendered HTML — the list may require JS rendering or changed layout.",
        502,
        false,
        "layout_changed"
      );
    }
    return normalized;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const title = firstText($, [".chapter-header h2", "h1", ".chapter-title", '[class*="chapter-title"]']) || "Chapter";
    let el = $('.chapter-content, .content, .text-content, [class*="chapter-body"], article, .reading-content').first();

    if (!el.length && detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      const $r = cheerio.load(rendered.html);
      el = $r('.chapter-content, .content, .text-content, [class*="chapter-body"], article, .reading-content').first();
      if (el.length) {
        const cleaned = cleanChapterHtml(el.html() || "", rendered.finalUrl);
        return {
          title: firstText($r, ["h1", ".chapter-title"]) || title,
          html: cleaned.html,
          wordCount: cleaned.wordCount,
          hash: cleaned.hash,
          images: cleaned.images,
          url: rendered.finalUrl,
        };
      }
    }

    if (!el.length) {
      throw new FetchBlockedError(
        "Could not locate FanMTL chapter content in server-rendered HTML.",
        502,
        false,
        "layout_changed"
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
