import { fetchDocumentSafely, politeDelay } from "../http-engine";
import { cleanChapterHtml } from "../content-cleaner";
import type {
  DiscoveredChapter,
  ExtractedChapterContent,
  ExtractedMetadata,
} from "../types";
import {
  type SiteAdapter,
  firstText,
  normalizeCanonicalUrl,
  normalizeChapters,
  resolveAbsoluteUrl,
} from "./base";

/**
 * WuxiaBox Adapter — ported from WebScrapper's WuxiaBoxAdapter.js.
 * Uses pure SSRF-safe HTTP + Cheerio for metadata, paginated chapter discovery
 * (/e/extend/fy.php?page=N&wjm=NOVEL_ID), and chapter content extraction.
 */
export class WuxiaBoxAdapter implements SiteAdapter {
  readonly id = "wuxiabox";
  readonly version = "3.0.0";
  readonly name = "WuxiaBox";
  readonly description = "Wuxia & Xianxia web novels with paginated chapter discovery";
  readonly domains = ["wuxiabox.com", "wuxiabox.net"];
  readonly isGeneric = false;
  readonly capabilities = {
    metadata: true,
    chapters: true,
    pagination: true,
    content: true,
    requiresBrowserFallback: false,
  };
  readonly compatibility = {
    state: "supported_accessible" as const,
    label: "Supported & Accessible",
    reason: "Dedicated server-rendered adapter with paginated chapter discovery and content extraction.",
    alternatives: [],
  };

  matchUrl(url: string): boolean {
    return /wuxiabox\.(com|net)/i.test(url);
  }

  private extractNovelId(url: string): string | null {
    const match = url.match(/\/novel\/([a-zA-Z0-9]+?)(?:_\d+)?\.html/i);
    return match ? match[1] : null;
  }

  async extractMetadata(url: string): Promise<ExtractedMetadata> {
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const origin = new URL(finalUrl).origin;

    const title = firstText($, ["h1.novel-title", "h1"]);
    const author = firstText($, ['span[itemprop="author"]', ".author span:last-child", ".author"]);

    let coverUrl =
      $(".cover img").attr("data-src") ||
      $(".cover img").attr("src") ||
      $('meta[property="og:image"]').attr("content") ||
      "";
    if (coverUrl && coverUrl.includes("placeholder")) coverUrl = "";
    coverUrl = resolveAbsoluteUrl(coverUrl, origin);

    const description = firstText($, [".summary .content", ".description"]);
    const genres: string[] = [];
    $(".categories a.property-item").each((_, el) => {
      const g = $(el).text().trim();
      if (g) genres.push(g);
    });

    let status = "Unknown";
    let chapterCount: number | undefined;
    $(".header-stats span").each((_, el) => {
      const label = $(el).find("small").text().trim().toLowerCase();
      if (label === "status") {
        status = $(el).find("strong").text().trim() || status;
      } else if (label === "chapters") {
        const digits = $(el).find("strong").text().replace(/\D/g, "");
        if (digits) chapterCount = parseInt(digits, 10);
      }
    });

    return {
      title: title || "Untitled Novel",
      author: author || "Unknown Author",
      coverUrl,
      description,
      genres,
      status,
      chapterCount,
      canonicalUrl: normalizeCanonicalUrl($, finalUrl),
      adapterId: this.id,
      adapterName: this.name,
    };
  }

  async discoverChapters(url: string): Promise<DiscoveredChapter[]> {
    const novelId = this.extractNovelId(url);
    if (!novelId) {
      throw new Error("Could not extract WuxiaBox novel ID (expected /novel/<id>.html)");
    }

    const { $, finalUrl } = await fetchDocumentSafely(url);
    const origin = new URL(finalUrl).origin;
    const raw: { title: string; url: string; explicitNumber?: number }[] = [];

    const collect = (doc: typeof $) => {
      doc("ul.chapter-list li a").each((_, el) => {
        const href = doc(el).attr("href");
        const absUrl = resolveAbsoluteUrl(href, origin);
        if (!absUrl) return;
        const chNoText = doc(el).find(".chapter-no").text().trim();
        const chTitle = doc(el).find(".chapter-title").text().trim();
        const explicitNumber = parseInt(chNoText, 10);
        raw.push({
          title: chTitle || (chNoText ? `Chapter ${chNoText}` : doc(el).text().trim()),
          url: absUrl,
          explicitNumber: Number.isNaN(explicitNumber) ? undefined : explicitNumber,
        });
      });
    };

    collect($);

    // Count pagination pages (capped at 40 pages per request to stay polite)
    let maxPage = 1;
    $("ul.pagination li").each((_, li) => {
      const n = parseInt($(li).text().trim(), 10);
      if (!Number.isNaN(n) && n > maxPage) maxPage = n;
    });
    const pageLimit = Math.min(maxPage, 40);

    for (let page = 1; page < pageLimit; page++) {
      await politeDelay(350, 650);
      try {
        const pageUrl = `${origin}/e/extend/fy.php?page=${page}&wjm=${encodeURIComponent(novelId)}`;
        const { $: $page } = await fetchDocumentSafely(pageUrl);
        collect($page);
      } catch {
        break;
      }
    }

    return normalizeChapters(raw).chapters;
  }

  async extractContent(url: string): Promise<ExtractedChapterContent> {
    const { $, finalUrl } = await fetchDocumentSafely(url);
    const title =
      firstText($, [".chapter-header .titles h2", ".chapter-header h2", "h1", "h2"]) ||
      "Chapter";
    const contentEl = $(".chapter-content").first();
    if (!contentEl.length) {
      throw new Error(
        "Chapter content selector (.chapter-content) was not found — the page may require JS rendering or changed layout."
      );
    }
    const cleaned = cleanChapterHtml(contentEl.html() || "", finalUrl);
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
