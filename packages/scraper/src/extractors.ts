import { fetchDocumentSafely } from "./http";
import { cleanChapterHtml } from "./cleaner";

export interface ExtractedChapter {
  adapterId: string;
  title: string;
  html: string;
  wordCount: number;
  hash: string;
  images: string[];
  url: string;
  httpStatus: number;
}

export function detectAdapterIdFromUrl(url: string): "wuxiabox" | "fanmtl" | "wtrlab" | "generic" {
  if (/wuxiabox\.(com|net)/i.test(url)) return "wuxiabox";
  if (/fanmtl\.com/i.test(url)) return "fanmtl";
  if (/wtr-lab\.(com|net)/i.test(url)) return "wtrlab";
  return "generic";
}

export async function extractChapterContentWithAdapter(
  url: string,
  adapterId = detectAdapterIdFromUrl(url)
): Promise<ExtractedChapter> {
  if (adapterId === "wtrlab" && /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(url)) {
    throw new Error("WTR-Lab redirected to a sign-in page — login-gated content is not bypassed.");
  }

  const { $, finalUrl, status } = await fetchDocumentSafely(url);

  if (adapterId === "wuxiabox") {
    const title =
      $(".chapter-header .titles h2, .chapter-header h2, h1, h2").first().text().trim() || "Chapter";
    const el = $(".chapter-content").first();
    if (!el.length) {
      throw new Error("WuxiaBox chapter selector (.chapter-content) not found.");
    }
    const cleaned = cleanChapterHtml(el.html() || "", finalUrl);
    return { adapterId, title, ...cleaned, url: finalUrl, httpStatus: status };
  }

  if (adapterId === "fanmtl") {
    const title = $("h1, .chapter-title, [class*='chapter-title']").first().text().trim() || "Chapter";
    const el = $(".chapter-content, .content, .text-content, [class*='chapter-body'], article, .reading-content").first();
    if (!el.length) {
      throw new Error("Could not locate FanMTL chapter content in server-rendered HTML.");
    }
    const cleaned = cleanChapterHtml(el.html() || "", finalUrl);
    return { adapterId, title, ...cleaned, url: finalUrl, httpStatus: status };
  }

  if (adapterId === "wtrlab") {
    if (/\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(finalUrl)) {
      throw new Error("WTR-Lab redirected to a sign-in page — login-gated content is not bypassed.");
    }
    const title = $("h1, .chapter-title, [class*='chapter-title']").first().text().trim() || "Chapter";
    const el = $(".chapter-content, .content, article, [class*='chapter-body'], .reading-content").first();
    if (!el.length) {
      throw new Error("Could not locate WTR-Lab chapter content in server-rendered HTML.");
    }
    const cleaned = cleanChapterHtml(el.html() || "", finalUrl);
    return { adapterId, title, ...cleaned, url: finalUrl, httpStatus: status };
  }

  // Generic density fallback
  const title = $("h1, h2, .chapter-title").first().text().trim() || $("title").text().trim() || "Chapter";
  let bestHtml = "";
  let bestScore = 0;
  $("article, main, .content, .chapter-content, [class*='content'], .post-content, .entry-content").each((_, el) => {
    let score = 0;
    $(el)
      .find("p")
      .each((__, p) => {
        const len = $(p).text().trim().length;
        if (len > 20) score += len;
      });
    if (score > bestScore) {
      bestScore = score;
      bestHtml = $(el).html() || "";
    }
  });
  if (!bestHtml) bestHtml = $("body").html() || "";
  const cleaned = cleanChapterHtml(bestHtml, finalUrl);
  return { adapterId: "generic", title, ...cleaned, url: finalUrl, httpStatus: status };
}
