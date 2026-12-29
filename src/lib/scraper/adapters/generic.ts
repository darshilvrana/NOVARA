import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { FetchBlockedError, fetchDocumentSafely, politeDelay } from "../http-engine";
import { fetchRenderedHtmlSafely, getBrowserFallbackStatus } from "../browser-fallback";
import { cleanChapterHtml } from "../content-cleaner";
import {
  detectNeedsBrowserRendering,
  detectNextPrevLinks,
  detectRejectedPage,
  extractJsonLdMetadata,
  extractVolumeLabel,
} from "../extraction-engine";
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
 * Generic Intelligent Fallback Adapter v3.0
 * Handles unknown public web-novel sites using:
 * - Layer 1: JSON-LD structured data (Book / Article / CreativeWork)
 * - Layer 2: OpenGraph / Twitter / semantic HTML heuristics
 * - Layer 3: TOC container & pagination discovery + volume label detection
 * - Layer 4: Paragraph-density chapter extraction + rejected/login page filtering
 * - Layer 5: Optional local Playwright fallback for publicly accessible JS-rendered pages
 */
export class GenericAdapter implements SiteAdapter {
  readonly id = "generic";
  readonly version = "3.0.0";
  readonly name = "Generic Heuristic";
  readonly description = "Intelligent fallback with JSON-LD, TOC pagination, and paragraph-density scoring";
  readonly domains = ["*"];
  readonly isGeneric = true;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: true,
    content: true,
    requiresBrowserFallback: true,
  };
  readonly compatibility = {
    state: "unsupported" as const,
    label: "Heuristic Fallback",
    reason:
      "No dedicated adapter exists for this domain. Extraction uses JSON-LD, OpenGraph, and HTML density heuristics for publicly accessible pages.",
    alternatives: [
      "Enable local Playwright fallback if the site renders chapters via JavaScript",
      "Import an authorized EPUB, HTML, or TXT file directly into IndexedDB",
      "Paste authorized chapter text in Guided Import or EPUB 3 Studio",
    ],
  };

  matchUrl(): boolean {
    return true;
  }

  private parseMeta($: cheerio.CheerioAPI, finalUrl: string): ExtractedMetadata {
    const ld = extractJsonLdMetadata($);
    const title =
      ld.title ||
      firstText($, ["h1", ".novel-title", ".book-name", ".story-title", '[class*="title"] h1']) ||
      firstAttr($, ['meta[property="og:title"]', 'meta[name="twitter:title"]'], "content") ||
      $("title").text().split("|")[0].split("—")[0].split("-")[0].trim();

    const author =
      ld.author ||
      firstText($, ['[itemprop="author"]', ".author", '[class*="author"]', 'a[href*="author"]', ".writer", ".creator"]) ||
      firstAttr($, ['meta[name="author"]'], "content");

    const rawCover =
      ld.coverUrl ||
      firstAttr($, ['meta[property="og:image"]', 'meta[name="twitter:image"]'], "content") ||
      firstAttr($, [".cover img", ".thumbnail img", 'img[class*="cover"]', 'img[class*="thumb"]'], "data-src") ||
      firstAttr($, [".cover img", ".thumbnail img", 'img[class*="cover"]', 'img[class*="thumb"]'], "src");

    const description =
      ld.description ||
      firstText($, [".description", ".synopsis", ".summary", '[class*="synopsis"]', '[class*="desc"]']) ||
      firstAttr($, ['meta[property="og:description"]', 'meta[name="description"]'], "content");

    const genres: string[] = [...(ld.genres ?? [])];
    $('.genre a, .tags a, [class*="genre"] a, [class*="tag"] a, .categories a').each((_, el) => {
      const g = $(el).text().trim();
      if (g && g.length < 40) genres.push(g);
    });

    return {
      title: title || "Untitled Novel",
      author: author || "Unknown Author",
      coverUrl: resolveAbsoluteUrl(rawCover, finalUrl),
      description,
      genres: Array.from(new Set(genres)).slice(0, 12),
      status: firstText($, [".status", '[class*="status"]']) || "Unknown",
      canonicalUrl: normalizeCanonicalUrl($, finalUrl),
      adapterId: this.id,
      adapterName: this.name,
    };
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const rejected = detectRejectedPage($, html);
    if (rejected.rejected && !detectNeedsBrowserRendering($, html)) {
      throw new FetchBlockedError(
        rejected.reason || "Page did not appear to contain novel metadata.",
        422,
        false,
        "unsupported_content"
      );
    }

    if (detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      const $r = cheerio.load(rendered.html);
      return this.parseMeta($r, rendered.finalUrl);
    }

    return this.parseMeta($, finalUrl);
  }

  async discoverChapters(url: string): Promise<DiscoveredChapter[]> {
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const origin = new URL(finalUrl).origin;
    const chapterUrlRe = /(chapter|ch|episode|ep|part|section)[-_/\s]?\d+|\d+\.html?$/i;
    const chapterTextRe = /(chapter|ch\.?|episode|ep\.?|part|prologue|epilogue)\s*\d*|第\s*[\d零一二三四五六七八九十百]+\s*[章回节]/i;

    const raw: { title: string; url: string; volume?: string | null }[] = [];
    const collect = (doc: cheerio.CheerioAPI, base: string) => {
      const containers = doc(
        '.chapter-list, [class*="chapter"], .list-chapter, ul.chapters, .table-of-contents, .toc, ol.chapters'
      );
      const scope = containers.length > 0 ? containers.find("a[href]") : doc("a[href]");
      scope.each((_, el) => {
        const href = doc(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, base);
        const title = doc(el).text().replace(/\s+/g, " ").trim();
        if (!absUrl || !title || title.length > 200) return;
        if (chapterUrlRe.test(absUrl) || chapterTextRe.test(title)) {
          const vol = doc(el).closest("section, .volume, .book").find("h2, h3, .volume-title").first().text().trim();
          raw.push({ title, url: absUrl, volume: extractVolumeLabel(vol) || extractVolumeLabel(title) });
        }
      });

      if (raw.length < 3) {
        doc("a[href]").each((_, el) => {
          const href = doc(el).attr("href");
          const absUrl = resolveAbsoluteUrl(href, base);
          const title = doc(el).text().replace(/\s+/g, " ").trim();
          if (absUrl && title && (chapterUrlRe.test(absUrl) || chapterTextRe.test(title))) {
            raw.push({ title, url: absUrl, volume: extractVolumeLabel(title) });
          }
        });
      }
    };

    collect($, finalUrl);

    // Follow paginated TOC next links politely (max 15 pages)
    const visited = new Set<string>([finalUrl]);
    let nextUrl = detectNextPrevLinks($, finalUrl).nextUrl;
    let pages = 1;
    while (nextUrl && nextUrl.startsWith(origin) && !visited.has(nextUrl) && pages < 15) {
      if (!/(page|p)=?\d+/i.test(nextUrl) && !/\/page\/\d+/i.test(nextUrl)) break;
      visited.add(nextUrl);
      await politeDelay(350, 650);
      try {
        const nextDoc = await fetchDocumentSafely(nextUrl);
        collect(nextDoc.$, nextDoc.finalUrl);
        nextUrl = detectNextPrevLinks(nextDoc.$, nextDoc.finalUrl).nextUrl;
        pages++;
      } catch {
        break;
      }
    }

    // Optional local Playwright fallback for JS-rendered TOCs
    if (raw.length === 0 && detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      collect(cheerio.load(rendered.html), rendered.finalUrl);
    }

    return normalizeChapters(raw).chapters;
  }

  private extractBestContentHtml($: cheerio.CheerioAPI): string {
    const candidates = $(
      'article, main, .chapter-content, .reading-content, .content, [class*="content"], .text-left, .post-content, .entry-content'
    );
    let bestHtml = "";
    let bestScore = 0;

    const scoreEl = (el: Element) => {
      let score = 0;
      $(el)
        .find("p")
        .each((_, p) => {
          const len = $(p).text().trim().length;
          if (len > 20) score += len;
        });
      return score;
    };

    candidates.each((_, el) => {
      const s = scoreEl(el as Element);
      if (s > bestScore) {
        bestScore = s;
        bestHtml = $(el).html() || "";
      }
    });

    if (bestScore < 200) {
      $("div").each((_, el) => {
        const s = scoreEl(el as Element);
        if (s > bestScore) {
          bestScore = s;
          bestHtml = $(el).html() || "";
        }
      });
    }

    return bestHtml;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    const { $, finalUrl, html } = await fetchDocumentSafely(url);
    const rejected = detectRejectedPage($, html);
    if (rejected.rejected && !detectNeedsBrowserRendering($, html)) {
      throw new FetchBlockedError(
        rejected.reason || "Page did not appear to contain chapter content.",
        422,
        false,
        "unsupported_content"
      );
    }

    let doc = $;
    let activeUrl = finalUrl;
    let bestHtml = this.extractBestContentHtml(doc);

    if ((!bestHtml || bestHtml.length < 180) && detectNeedsBrowserRendering($, html) && getBrowserFallbackStatus().available) {
      const rendered = await fetchRenderedHtmlSafely(finalUrl);
      doc = cheerio.load(rendered.html);
      activeUrl = rendered.finalUrl;
      bestHtml = this.extractBestContentHtml(doc);
    }

    if (!bestHtml) {
      throw new FetchBlockedError(
        "Could not locate readable chapter content on this page. It may require JavaScript rendering or a dedicated adapter.",
        422,
        false,
        "layout_changed"
      );
    }

    const title = firstText(doc, ["h1", "h2", ".chapter-title"]) || doc("title").text().trim() || "Chapter";
    const cleaned = cleanChapterHtml(bestHtml, activeUrl);
    if (cleaned.wordCount < 15) {
      throw new FetchBlockedError(
        "Extracted page contained too little readable text — refusing to save empty or navigation-only content.",
        422,
        false,
        "unsupported_content"
      );
    }

    return {
      title,
      html: cleaned.html,
      wordCount: cleaned.wordCount,
      hash: cleaned.hash,
      images: cleaned.images,
      url: activeUrl,
    };
  }
}
