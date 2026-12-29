import type { CheerioAPI } from "cheerio";
import type {
  DiscoveredChapter,
  ExtractedMetadata,
  ExtractionConfidence,
} from "./types";

/**
 * Universal Novel Extraction Engine 3.0 — Shared Intelligence & Scoring Utilities
 * Provides:
 * - Volume label detection (Volume 1, Book 2, 第1卷)
 * - Next/previous chapter & pagination link discovery
 * - JS/SPA shell & login/error/junk page detection (never silently accepts bad pages)
 * - Extraction confidence scoring (high / medium / low / rejected)
 * - JSON-LD structured metadata extraction
 */

const LOGIN_TEXT_RE = /\b(sign\s+in\s+to\s+continue|please\s+log\s*in|create\s+an\s+account\s+to\s+read|login\s+required)\b/i;
const ERROR_TITLE_RE = /\b(404|not\s+found|error|access\s+denied|forbidden|just\s+a\s+moment|attention\s+required)\b/i;

export function extractVolumeLabel(text: string): string | null {
  const m =
    text.match(/(?:volume|vol\.?|book)\s*(\d+)(?:\s*[:\-–—]\s*([^|–—\n]{1,40}))?/i) ||
    text.match(/第\s*([\d零一二三四五六七八九十百]+)\s*卷(?:\s*([^\n]{1,30}))?/);
  if (!m) return null;
  const suffix = m[2]?.trim();
  return suffix ? `Volume ${m[1]}: ${suffix}` : `Volume ${m[1]}`;
}

export function extractJsonLdMetadata($: CheerioAPI): Partial<ExtractedMetadata> {
  const out: Partial<ExtractedMetadata> = {};
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const raw = $(el).text().trim();
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown> | Record<string, unknown>[];
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        const type = String(item["@type"] || "").toLowerCase();
        if (!["book", "article", "creativework", "story", "webpage"].includes(type)) continue;
        if (!out.title && typeof item.name === "string") out.title = item.name.trim();
        if (!out.description && typeof item.description === "string") out.description = item.description.trim();
        if (!out.coverUrl && typeof item.image === "string") out.coverUrl = item.image.trim();
        if (!out.coverUrl && item.image && typeof item.image === "object" && "url" in item.image) {
          out.coverUrl = String((item.image as { url?: string }).url || "").trim();
        }
        if (!out.author && item.author) {
          if (typeof item.author === "string") out.author = item.author.trim();
          else if (typeof item.author === "object" && "name" in item.author) {
            out.author = String((item.author as { name?: string }).name || "").trim();
          }
        }
        if (!out.genres?.length && item.genre) {
          out.genres = Array.isArray(item.genre)
            ? item.genre.map((g) => String(g).trim()).filter(Boolean)
            : [String(item.genre).trim()];
        }
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  });
  return out;
}

export function detectNextPrevLinks(
  $: CheerioAPI,
  baseUrl: string
): { nextUrl: string | null; prevUrl: string | null } {
  const resolve = (href?: string): string | null => {
    if (!href?.trim() || href.startsWith("javascript:") || href === "#") return null;
    try {
      return new URL(href.trim(), baseUrl).href;
    } catch {
      return null;
    }
  };

  let nextUrl = resolve($('a[rel="next"], link[rel="next"]').first().attr("href"));
  let prevUrl = resolve($('a[rel="prev"], link[rel="prev"]').first().attr("href"));

  if (!nextUrl || !prevUrl) {
    $("a[href]").each((_, el) => {
      const label = $(el).text().replace(/\s+/g, " ").trim().toLowerCase();
      const href = $(el).attr("href");
      if (!nextUrl && /^(next|next chapter|next ch\.?|next page|下一章|下一页)\b/.test(label)) {
        nextUrl = resolve(href);
      }
      if (!prevUrl && /^(prev|previous|prev chapter|previous chapter|上一章|上一页)\b/.test(label)) {
        prevUrl = resolve(href);
      }
    });
  }

  return { nextUrl, prevUrl };
}

export function detectNeedsBrowserRendering($: CheerioAPI, rawHtml: string): boolean {
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const scriptCount = $("script[src]").length;
  const hasSpaRoot = Boolean($("#__next, #root, #app, [data-reactroot], [ng-app]").length);
  if (bodyText.length < 180 && (hasSpaRoot || scriptCount >= 4)) return true;
  if (/__NEXT_DATA__|window\.__NUXT__/.test(rawHtml) && $("p").length < 2 && $("a[href*='chapter']").length === 0) {
    return true;
  }
  return false;
}

export function detectRejectedPage($: CheerioAPI, rawHtml: string): { rejected: boolean; reason?: string } {
  const pageTitle = $("title").text().replace(/\s+/g, " ").trim();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  if (ERROR_TITLE_RE.test(pageTitle) && bodyText.length < 800) {
    return { rejected: true, reason: `Page title indicates an error or access block ("${pageTitle.slice(0, 80)}").` };
  }
  const hasPasswordField = $('input[type="password"]').length > 0;
  if (hasPasswordField && bodyText.length < 2500 && LOGIN_TEXT_RE.test(rawHtml)) {
    return { rejected: true, reason: "Page appears to be a sign-in form rather than novel or chapter content." };
  }
  if (bodyText.length < 40) {
    return { rejected: true, reason: "Page returned virtually empty readable text (likely requires JavaScript rendering or blocked access)." };
  }
  return { rejected: false };
}

export function scoreMetadataConfidence(
  meta: ExtractedMetadata,
  needsBrowserRendering: boolean,
  rejected?: { rejected: boolean; reason?: string }
): ExtractionConfidence {
  const signals: string[] = [];
  const warnings: string[] = [];
  let score = 0;

  if (rejected?.rejected) {
    return {
      score: 0,
      level: "rejected",
      signals: [],
      warnings: [rejected.reason || "Page rejected as non-novel content."],
      needsBrowserRendering,
      rejectedReason: rejected.reason,
    };
  }

  if (meta.title && meta.title !== "Untitled Novel") {
    score += 35;
    signals.push("Title detected");
  } else {
    warnings.push("Title could not be reliably extracted");
  }

  if (meta.author && meta.author !== "Unknown Author") {
    score += 20;
    signals.push("Author detected");
  } else {
    warnings.push("Author missing");
  }

  if (meta.description && meta.description.length > 30) {
    score += 20;
    signals.push("Synopsis extracted");
  } else {
    warnings.push("Synopsis missing or very short");
  }

  if (meta.coverUrl) {
    score += 15;
    signals.push("Cover image detected");
  }

  if (meta.genres.length > 0) {
    score += 10;
    signals.push(`${meta.genres.length} genre tag(s)`);
  }

  if (needsBrowserRendering) {
    score = Math.min(score, 55);
    warnings.push("Page appears JavaScript-rendered; dynamic chapters may require local browser fallback.");
  }

  const level = score >= 75 ? "high" : score >= 45 ? "medium" : score > 0 ? "low" : "rejected";
  return { score, level, signals, warnings, needsBrowserRendering };
}

export function scoreChapterListConfidence(
  chapters: DiscoveredChapter[],
  duplicatesRemoved: number,
  missingNumbers: number[],
  needsBrowserRendering: boolean
): ExtractionConfidence {
  const signals: string[] = [];
  const warnings: string[] = [];
  let score = 0;

  if (chapters.length === 0) {
    return {
      score: 0,
      level: "rejected",
      signals: [],
      warnings: [
        needsBrowserRendering
          ? "No chapters in server HTML — page likely requires JavaScript rendering or sign-in."
          : "No chapter links detected on this page.",
      ],
      needsBrowserRendering,
      rejectedReason: "Zero chapters discovered.",
    };
  }

  if (chapters.length >= 20) {
    score += 60;
    signals.push(`${chapters.length} chapters discovered`);
  } else if (chapters.length >= 5) {
    score += 45;
    signals.push(`${chapters.length} chapters discovered`);
  } else {
    score += 25;
    warnings.push(`Only ${chapters.length} chapter link(s) found — pagination or JS loading may hide more.`);
  }

  const uniqueNums = new Set(chapters.map((c) => c.number));
  if (uniqueNums.size >= chapters.length * 0.85) {
    score += 25;
    signals.push("Clean ascending numbering");
  } else {
    warnings.push("Some chapters share duplicate or inferred numbers");
  }

  if (missingNumbers.length === 0) {
    score += 15;
    signals.push("No gaps detected in chapter numbering");
  } else {
    warnings.push(`${missingNumbers.length} gap(s) detected in chapter numbering`);
  }

  if (duplicatesRemoved > 0) {
    warnings.push(`${duplicatesRemoved} duplicate URL(s) removed`);
  }

  if (needsBrowserRendering && chapters.length < 10) {
    score = Math.min(score, 55);
    warnings.push("Additional chapters may load dynamically via JavaScript.");
  }

  const level = score >= 75 ? "high" : score >= 45 ? "medium" : "low";
  return { score, level, signals, warnings, needsBrowserRendering };
}

export function extractUniqueVolumes(chapters: DiscoveredChapter[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of chapters) {
    if (ch.volume && !seen.has(ch.volume)) {
      seen.add(ch.volume);
      out.push(ch.volume);
    }
  }
  return out;
}
