import type { CheerioAPI } from "cheerio";
import type {
  AdapterCapabilities,
  AdapterCompatibility,
  DiscoveredChapter,
  ExtractedChapterContent,
  ExtractedMetadata,
} from "../types";

export interface SiteAdapter {
  readonly id: string;
  readonly version?: string;
  readonly name: string;
  readonly description: string;
  readonly domains: string[];
  readonly capabilities: AdapterCapabilities;
  readonly compatibility?: AdapterCompatibility;
  readonly isGeneric: boolean;

  matchUrl(url: string): boolean;
  extractMetadata(url: string): Promise<ExtractedMetadata>;
  discoverChapters(url: string): Promise<DiscoveredChapter[]>;
  extractContent(url: string): Promise<ExtractedChapterContent>;
}

export function extractChapterNumber(title: string, url: string, fallback: number): number {
  const titleMatch = title.match(/(?:chapter|ch\.?|episode|ep\.?|part)\s*(\d+)/i);
  if (titleMatch) return parseInt(titleMatch[1], 10);

  const urlMatch = url.match(/(?:chapter|ch|episode|ep|part)[-_/\s]?(\d+)/i);
  if (urlMatch) return parseInt(urlMatch[1], 10);

  const leadingNum = title.match(/^(\d{1,5})\b/);
  if (leadingNum) return parseInt(leadingNum[1], 10);

  return fallback;
}

export function normalizeCanonicalUrl($: CheerioAPI, fallbackUrl: string): string {
  const href = $('link[rel="canonical"]').attr("href")?.trim();
  if (!href) return fallbackUrl;
  try {
    return new URL(href, fallbackUrl).href;
  } catch {
    return fallbackUrl;
  }
}

export function resolveAbsoluteUrl(raw: string | undefined, baseUrl: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("javascript:") || trimmed === "#") return "";
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return "";
  }
}

export function normalizeChapters(rawChapters: { title: string; url: string; explicitNumber?: number; volume?: string | null }[]): {
  chapters: DiscoveredChapter[];
  duplicatesRemoved: number;
  missingNumbers: number[];
} {
  const seenUrls = new Set<string>();
  const deduped: DiscoveredChapter[] = [];
  let duplicatesRemoved = 0;

  for (let i = 0; i < rawChapters.length; i++) {
    const item = rawChapters[i];
    const cleanUrl = item.url.split("#")[0].trim();
    if (!cleanUrl || seenUrls.has(cleanUrl)) {
      duplicatesRemoved++;
      continue;
    }
    seenUrls.add(cleanUrl);
    const title = item.title.replace(/\s+/g, " ").trim();
    if (!title || title.length > 220) continue;

    const number =
      typeof item.explicitNumber === "number" && Number.isFinite(item.explicitNumber)
        ? item.explicitNumber
        : extractChapterNumber(title, cleanUrl, deduped.length + 1);

    deduped.push({
      index: deduped.length + 1,
      number,
      title,
      url: cleanUrl,
      volume: item.volume ?? null,
    });
  }

  // Sort ascending by chapter number if numbers look meaningful (not all duplicates)
  const uniqueNums = new Set(deduped.map((c) => c.number));
  if (deduped.length > 1 && uniqueNums.size >= deduped.length * 0.7) {
    deduped.sort((a, b) => a.number - b.number || a.index - b.index);
  }

  // Re-index sequentially
  deduped.forEach((ch, idx) => {
    ch.index = idx + 1;
  });

  // Detect missing chapter numbers (capped so sparse gaps don't blow up arrays)
  const missingNumbers: number[] = [];
  if (deduped.length > 1 && uniqueNums.size >= deduped.length * 0.8) {
    const sortedNums = Array.from(uniqueNums).sort((a, b) => a - b);
    const min = Math.max(1, sortedNums[0]);
    const max = sortedNums[sortedNums.length - 1];
    if (max - min <= 5000) {
      for (let n = min; n <= max; n++) {
        if (!uniqueNums.has(n)) {
          missingNumbers.push(n);
          if (missingNumbers.length >= 200) break;
        }
      }
    }
  }

  return { chapters: deduped, duplicatesRemoved, missingNumbers };
}

export function firstText($: CheerioAPI, selectors: string[]): string {
  for (const s of selectors) {
    const text = $(s).first().text().replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return "";
}

export function firstAttr($: CheerioAPI, selectors: string[], attr: string): string {
  for (const s of selectors) {
    const val = $(s).first().attr(attr)?.trim();
    if (val) return val;
  }
  return "";
}
