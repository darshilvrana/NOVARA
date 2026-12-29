import * as cheerio from "cheerio";
import { cleanChapterHtml as sharedCleanChapterHtml, sha256 as sharedSha256 } from "@novara/scraper";
import type { CleanedContent } from "./types";

export const sha256 = sharedSha256;

export function cleanChapterHtml(rawHtml: string, baseUrl = ""): CleanedContent {
  return sharedCleanChapterHtml(rawHtml, baseUrl);
}

export function isDuplicateContent(hashA: string, hashB: string): boolean {
  return Boolean(hashA && hashB && hashA === hashB);
}

export function htmlToPlainText(html: string): string {
  const $ = cheerio.load(html, null, false);
  return $.text().replace(/\s+/g, " ").trim();
}
