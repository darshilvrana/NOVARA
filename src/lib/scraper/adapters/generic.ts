import type { Element } from "domhandler";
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
 * Generic Heuristic Adapter — ported from WebScrapper's GenericAdapter.js.
 * Fallback for HTML-rendered sites without a dedicated adapter.
 * Uses OpenGraph/meta heuristics, TOC link matching, and paragraph-density scoring.
 */
export class GenericAdapter implements SiteAdapter {
  readonly id = "generic";
  readonly name = "Generic Heuristic";
  readonly description = "Heuristic HTML fallback for sites without a dedicated adapter";
  readonly domains = ["*"];
  readonly isGeneric = true;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: false,
    content: true,
    requiresBrowserFallback: true,
  };
  readonly compatibility = {
    state: "unsupported" as const,
    label: "Heuristic Fallback",
    reason: "No dedicated adapter exists for this domain. Extraction is best-effort for simple public HTML pages only.",
    alternatives: [
      "Import an authorized EPUB, HTML, or TXT file directly in-browser",
      "Paste authorized chapter text into Guided Import or EPUB 3 Studio",
    ],
  };

  matchUrl(): boolean {
    return true;
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    const { $, finalUrl } = await fetchDocumentSafely(url);

    const title =
      firstText($, ["h1", ".novel-title", ".book-name", ".story-title", '[class*="title"] h1']) ||
      firstAttr($, ['meta[property="og:title"]'], "content") ||
      $("title").text().split("|")[0].split("—")[0].split("-")[0].trim();

    const author =
      firstText($, [".author", '[class*="author"]', 'a[href*="author"]', ".writer", ".creator"]) ||
      firstAttr($, ['meta[name="author"]'], "content");

    const rawCover =
      firstAttr($, ['meta[property="og:image"]'], "content") ||
      firstAttr($, [".cover img", ".thumbnail img", 'img[class*="cover"]', 'img[class*="thumb"]'], "data-src") ||
      firstAttr($, [".cover img", ".thumbnail img", 'img[class*="cover"]', 'img[class*="thumb"]'], "src");

    const description =
      firstText($, [".description", ".synopsis", ".summary", '[class*="synopsis"]', '[class*="desc"]']) ||
      firstAttr($, ['meta[property="og:description"]', 'meta[name="description"]'], "content");

    const genres: string[] = [];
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
      status: "Unknown",
      canonicalUrl: normalizeCanonicalUrl($, finalUrl),
      adapterId: this.id,
      adapterName: this.name,
    };
  }

  async discoverChapters(url: string): Promise<DiscoveredChapter[]> {
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const chapterUrlRe = /(chapter|ch|episode|ep|part)[-_/\s]?\d+|\d+\.html?$/i;
    const chapterTextRe = /(chapter|ch\.?|episode|ep\.?|part)\s*\d+/i;

    const raw: { title: string; url: string }[] = [];

    // First pass: TOC-like containers
    const containers = $(
      '.chapter-list, [class*="chapter"], .list-chapter, ul.chapters, .table-of-contents, .toc'
    );
    if (containers.length > 0) {
      containers.find("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, finalUrl);
        const title = $(el).text().trim();
        if (absUrl && title && (chapterUrlRe.test(absUrl) || chapterTextRe.test(title))) {
          raw.push({ title, url: absUrl });
        }
      });
    }

    // Fallback: scan all links
    if (raw.length < 3) {
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, finalUrl);
        const title = $(el).text().trim();
        if (absUrl && title && (chapterUrlRe.test(absUrl) || chapterTextRe.test(title))) {
          raw.push({ title, url: absUrl });
        }
      });
    }

    return normalizeChapters(raw).chapters;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const title = firstText($, ["h1", "h2", ".chapter-title"]) || $("title").text().trim() || "Chapter";

    // Score candidate containers by paragraph text density
    const candidates = $(
      'article, main, .content, .chapter-content, [class*="content"], .text-left, .post-content, .entry-content'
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

    if (!bestHtml) {
      bestHtml = $("body").html() || "<p>Could not extract content.</p>";
    }

    const cleaned = cleanChapterHtml(bestHtml, finalUrl);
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
