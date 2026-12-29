"use client";

import JSZip from "jszip";

/**
 * Safe Client-Side Novel File & Text Importer
 * Runs 100% in the browser (IndexedDB-ready) — zero Vercel ephemeral filesystem usage.
 *
 * Security guards:
 * - ZIP-bomb caps (archive bytes, entry count, per-entry bytes, total uncompressed bytes)
 * - Path traversal blocking (rejects "..", leading "/", backslashes, null bytes)
 * - Strict HTML sanitization (strips scripts, styles, iframes, objects, event handlers, javascript:/vbscript: URLs)
 * - Full Unicode / multilingual support (UTF-8)
 */

export const IMPORT_LIMITS = {
  maxArchiveBytes: 35 * 1024 * 1024, // 35 MB upload cap
  maxTextFileBytes: 15 * 1024 * 1024, // 15 MB TXT/HTML/MD cap
  maxZipEntries: 2500,
  maxSingleEntryBytes: 10 * 1024 * 1024, // 10 MB per chapter/asset
  maxTotalUncompressedBytes: 100 * 1024 * 1024, // 100 MB ZIP-bomb cap
  maxCoverDataUrlBytes: 3 * 1024 * 1024, // 3 MB cover preview cap
};

export interface ImportedChapter {
  index: number;
  number: number;
  title: string;
  url: string;
  content: string;
  wordCount: number;
  hash: string;
  scrapedAt: string;
}

export interface ImportedNovelPayload {
  sourceFormat: "epub" | "html" | "txt" | "md" | "paste";
  title: string;
  author: string;
  description: string;
  language: string;
  publisher: string;
  coverUrl: string;
  genres: string[];
  sourceUrl: string;
  chapters: ImportedChapter[];
  warnings: string[];
}

function isSafeZipPath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes("\0")) return false;
  if (entryPath.startsWith("/") || entryPath.startsWith("\\")) return false;
  const normalized = entryPath.replace(/\\/g, "/");
  if (/^[a-zA-Z]:/.test(normalized)) return false;
  return !normalized.split("/").some((seg) => seg === "..");
}

function resolveZipRelativePath(baseDir: string, relativeHref: string): string {
  const cleanHref = relativeHref.split("#")[0].split("?")[0];
  let decoded = cleanHref;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    // keep raw if malformed percent-encoding
  }
  const combined = baseDir ? `${baseDir}/${decoded}` : decoded;
  const out: string[] = [];
  for (const part of combined.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

export function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function countWords(text: string): number {
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return 0;
  // Handle both whitespace-delimited languages and CJK characters
  const cjkChars = (plain.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g) || []).length;
  const nonCjkWords = plain
    .replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return nonCjkWords + cjkChars;
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // fallback below
  }
  // Lightweight deterministic fallback hash if SubtleCrypto is unavailable
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).repeat(4);
}

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "em",
  "i",
  "strong",
  "b",
  "u",
  "s",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "sup",
  "sub",
  "span",
  "div",
]);

/** Sanitizes imported HTML strictly using browser DOMParser (zero XSS vectors). */
export function sanitizeImportedHtml(rawHtml: string): string {
  if (!rawHtml?.trim()) return "<p>No content available.</p>";
  if (typeof DOMParser === "undefined") {
    return `<p>${escapeHtmlText(rawHtml)}</p>`;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<!DOCTYPE html><body>${rawHtml}</body>`, "text/html");

  const forbidden = doc.querySelectorAll("script,style,iframe,object,embed,form,input,button,textarea,select,link,meta,noscript,svg");
  forbidden.forEach((el) => el.remove());

  const cleanNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtmlText(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(cleanNode).join("");

    if (tag === "br") return "<br/>";
    if (tag === "hr") return "<hr/>";
    if (tag === "img") {
      const src = (el.getAttribute("src") || "").trim();
      if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(src) && src.length <= IMPORT_LIMITS.maxCoverDataUrlBytes) {
        const alt = escapeHtmlText((el.getAttribute("alt") || "").slice(0, 140));
        return `<img src="${src}" alt="${alt}"/>`;
      }
      return "";
    }
    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }
    if (tag === "div" || tag === "span") {
      return tag === "div" ? (inner.trim() ? `<p>${inner}</p>` : "") : inner;
    }
    return `<${tag}>${inner}</${tag}>`;
  };

  const out = Array.from(doc.body.childNodes)
    .map(cleanNode)
    .join("")
    .replace(/<p>\s*<\/p>/g, "")
    .trim();

  return out || "<p>No readable text found.</p>";
}

function plainTextToParagraphs(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return "<p>No content available.</p>";
  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length === 1 && normalized.includes("\n")) {
    return normalized
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escapeHtmlText(line)}</p>`)
      .join("\n");
  }
  return blocks
    .map((b) => `<p>${escapeHtmlText(b).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
}

const CHAPTER_HEADING_RE =
  /^(?:#{1,3}\s*)?(?:((?:chapter|ch\.?|episode|ep\.?|part|book|volume|vol\.?)\s*\d+(?:\.\d+)?(?:\s*[:\-–—.]\s*.*)?)|((?:prologue|epilogue|interlude|afterword|preface)(?:\s*[:\-–—]\s*.*)?)|(第\s*[\d零一二三四五六七八九十百千万]+\s*[章回节卷](?:\s*.*)?))$/i;

export function extractChapterNum(title: string, fallback: number): number {
  const m = title.match(/(?:chapter|ch\.?|episode|ep\.?|part)\s*(\d+)/i) || title.match(/第\s*(\d+)\s*[章回节]/);
  if (m) return parseInt(m[1], 10);
  return fallback;
}

export async function parsePlainTextToChapters(
  text: string,
  options: { autoSplit?: boolean; fallbackTitle?: string; sourcePrefix: string }
): Promise<ImportedChapter[]> {
  const now = new Date().toISOString();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const segments: { title: string; body: string }[] = [];

  if (options.autoSplit !== false) {
    let currentTitle = "";
    let buffer: string[] = [];

    const flush = () => {
      const body = buffer.join("\n").trim();
      if (!body && !currentTitle) return;
      if (body.length > 0) {
        segments.push({
          title: currentTitle || options.fallbackTitle || `Chapter ${segments.length + 1}`,
          body,
        });
      }
      buffer = [];
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (trimmed.length > 0 && trimmed.length <= 120 && CHAPTER_HEADING_RE.test(trimmed)) {
        flush();
        currentTitle = trimmed.replace(/^#{1,3}\s*/, "").trim();
      } else {
        buffer.push(rawLine);
      }
    }
    flush();
  }

  if (segments.length === 0) {
    segments.push({
      title: options.fallbackTitle || "Chapter 1",
      body: text.trim(),
    });
  }

  const chapters: ImportedChapter[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const html = plainTextToParagraphs(seg.body);
    const hash = await sha256Hex(html);
    chapters.push({
      index: i + 1,
      number: extractChapterNum(seg.title, i + 1),
      title: seg.title.slice(0, 180),
      url: `${options.sourcePrefix}#ch-${i + 1}`,
      content: html,
      wordCount: countWords(seg.body),
      hash,
      scrapedAt: now,
    });
  }
  return chapters;
}

export async function parseEPUBFile(file: File): Promise<ImportedNovelPayload> {
  if (file.size > IMPORT_LIMITS.maxArchiveBytes) {
    throw new Error(`EPUB file exceeds the ${Math.round(IMPORT_LIMITS.maxArchiveBytes / 1024 / 1024)} MB safety limit.`);
  }
  const warnings: string[] = [];
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);

  if (entryNames.length > IMPORT_LIMITS.maxZipEntries) {
    throw new Error(`EPUB archive contains too many entries (${entryNames.length} > ${IMPORT_LIMITS.maxZipEntries}).`);
  }

  for (const name of entryNames) {
    if (!isSafeZipPath(name)) {
      throw new Error(`Unsafe path detected inside EPUB archive: "${name}".`);
    }
  }

  const containerEntry = zip.file("META-INF/container.xml");
  if (!containerEntry) {
    throw new Error("Invalid EPUB: missing META-INF/container.xml.");
  }
  const containerXml = await containerEntry.async("string");
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, "application/xml");
  const rootfileEl = containerDoc.querySelector("rootfile");
  const opfPath = rootfileEl?.getAttribute("full-path")?.trim();
  if (!opfPath || !isSafeZipPath(opfPath)) {
    throw new Error("Invalid EPUB: container.xml does not point to a valid OPF package path.");
  }

  const opfEntry = zip.file(opfPath);
  if (!opfEntry) {
    throw new Error(`Invalid EPUB: package file "${opfPath}" not found in archive.`);
  }
  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";
  const opfXml = await opfEntry.async("string");
  const opfDoc = parser.parseFromString(opfXml, "application/xml");
  if (opfDoc.querySelector("parsererror")) {
    throw new Error("Invalid EPUB: content.opf XML could not be parsed.");
  }

  const getMeta = (localName: string): string => {
    const els = opfDoc.getElementsByTagNameNS("*", localName);
    return els[0]?.textContent?.trim() || "";
  };

  const title = getMeta("title") || file.name.replace(/\.epub$/i, "");
  const author = getMeta("creator") || "Unknown Author";
  const description = getMeta("description");
  const language = getMeta("language") || "en";
  const publisher = getMeta("publisher") || "Imported EPUB";
  const genres = Array.from(opfDoc.getElementsByTagNameNS("*", "subject"))
    .map((e) => e.textContent?.trim() || "")
    .filter(Boolean)
    .slice(0, 12);

  // Build manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  for (const item of Array.from(opfDoc.getElementsByTagNameNS("*", "item"))) {
    const id = item.getAttribute("id") || "";
    const href = item.getAttribute("href") || "";
    const mediaType = item.getAttribute("media-type") || "";
    const properties = item.getAttribute("properties") || "";
    if (id && href) manifest.set(id, { href, mediaType, properties });
  }

  // Extract optional cover image safely
  let coverUrl = "";
  let coverId = "";
  for (const meta of Array.from(opfDoc.getElementsByTagNameNS("*", "meta"))) {
    if (meta.getAttribute("name") === "cover") {
      coverId = meta.getAttribute("content") || "";
    }
  }
  const coverItem =
    (coverId && manifest.get(coverId)) ||
    Array.from(manifest.values()).find((m) => m.properties.includes("cover-image") && m.mediaType.startsWith("image/"));
  if (coverItem) {
    const coverPath = resolveZipRelativePath(opfDir, coverItem.href);
    const coverEntry = isSafeZipPath(coverPath) ? zip.file(coverPath) : null;
    if (coverEntry) {
      try {
        const bytes = await coverEntry.async("uint8array");
        if (bytes.byteLength <= IMPORT_LIMITS.maxCoverDataUrlBytes) {
          let bin = "";
          for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
          const mime = coverItem.mediaType || "image/jpeg";
          coverUrl = `data:${mime};base64,${btoa(bin)}`;
        } else {
          warnings.push("Embedded cover image exceeded 3 MB and was skipped.");
        }
      } catch {
        warnings.push("Could not read embedded cover image.");
      }
    }
  }

  // Build spine reading order
  const spineIds = Array.from(opfDoc.getElementsByTagNameNS("*", "itemref"))
    .map((el) => el.getAttribute("idref") || "")
    .filter(Boolean);

  const sourceUrl = `local://epub/${encodeURIComponent(file.name)}/${file.size}`;
  const chapters: ImportedChapter[] = [];
  const now = new Date().toISOString();
  let totalUncompressed = 0;

  for (const idref of spineIds) {
    const item = manifest.get(idref);
    if (!item || !item.mediaType.includes("html")) continue;
    if (/nav\.xhtml|toc\.xhtml|cover\.xhtml|title\.xhtml/i.test(item.href)) continue;

    const chPath = resolveZipRelativePath(opfDir, item.href);
    if (!isSafeZipPath(chPath)) continue;
    const chEntry = zip.file(chPath);
    if (!chEntry) {
      warnings.push(`Skipped missing spine entry: ${item.href}`);
      continue;
    }

    const rawBytes = await chEntry.async("uint8array");
    if (rawBytes.byteLength > IMPORT_LIMITS.maxSingleEntryBytes) {
      warnings.push(`Skipped oversized chapter entry: ${item.href}`);
      continue;
    }
    totalUncompressed += rawBytes.byteLength;
    if (totalUncompressed > IMPORT_LIMITS.maxTotalUncompressedBytes) {
      throw new Error("EPUB exceeded maximum safe uncompressed size limit (ZIP-bomb protection).");
    }

    const rawHtml = new TextDecoder("utf-8").decode(rawBytes);
    const chDoc = parser.parseFromString(rawHtml, "text/html");
    const bodyText = (chDoc.body?.textContent || "").replace(/\s+/g, " ").trim();
    if (!bodyText || bodyText.length < 10) continue;

    const chTitle =
      chDoc.querySelector(".chapter-title, h1, h2, title")?.textContent?.replace(/\s+/g, " ").trim() ||
      `Chapter ${chapters.length + 1}`;
    const sanitized = sanitizeImportedHtml(chDoc.body?.innerHTML || "");
    const hash = await sha256Hex(sanitized);

    chapters.push({
      index: chapters.length + 1,
      number: extractChapterNum(chTitle, chapters.length + 1),
      title: chTitle.slice(0, 180),
      url: `${sourceUrl}#${encodeURIComponent(chPath)}`,
      content: sanitized,
      wordCount: countWords(bodyText),
      hash,
      scrapedAt: now,
    });
  }

  if (chapters.length === 0) {
    throw new Error("No readable chapters were found inside this EPUB archive.");
  }

  return {
    sourceFormat: "epub",
    title,
    author,
    description,
    language,
    publisher,
    coverUrl,
    genres,
    sourceUrl,
    chapters,
    warnings,
  };
}

export async function parseNovelFile(
  file: File,
  options?: { autoSplit?: boolean }
): Promise<ImportedNovelPayload> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".epub")) {
    return parseEPUBFile(file);
  }
  if (file.size > IMPORT_LIMITS.maxTextFileBytes) {
    throw new Error(`File exceeds the ${Math.round(IMPORT_LIMITS.maxTextFileBytes / 1024 / 1024)} MB safety limit.`);
  }

  const baseTitle = file.name.replace(/\.(html?|txt|md|markdown)$/i, "").replace(/[_-]+/g, " ").trim() || "Imported Novel";
  const text = await file.text();

  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "text/html");
    const detectedTitle = doc.querySelector("h1, title")?.textContent?.replace(/\s+/g, " ").trim() || baseTitle;
    const sanitized = sanitizeImportedHtml(doc.body?.innerHTML || text);
    const hash = await sha256Hex(sanitized);
    const sourceUrl = `local://html/${encodeURIComponent(file.name)}/${file.size}`;
    return {
      sourceFormat: "html",
      title: detectedTitle,
      author: doc.querySelector('meta[name="author"]')?.getAttribute("content")?.trim() || "Unknown Author",
      description: doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || "",
      language: doc.documentElement.lang || "en",
      publisher: "Local HTML Import",
      coverUrl: "",
      genres: [],
      sourceUrl,
      chapters: [
        {
          index: 1,
          number: 1,
          title: detectedTitle,
          url: `${sourceUrl}#ch-1`,
          content: sanitized,
          wordCount: countWords(sanitized),
          hash,
          scrapedAt: new Date().toISOString(),
        },
      ],
      warnings: [],
    };
  }

  const isMd = lower.endsWith(".md") || lower.endsWith(".markdown");
  const sourceUrl = `local://${isMd ? "md" : "txt"}/${encodeURIComponent(file.name)}/${file.size}`;
  const chapters = await parsePlainTextToChapters(text, {
    autoSplit: options?.autoSplit ?? true,
    fallbackTitle: baseTitle,
    sourcePrefix: sourceUrl,
  });

  return {
    sourceFormat: isMd ? "md" : "txt",
    title: baseTitle,
    author: "Unknown Author",
    description: "",
    language: "en",
    publisher: isMd ? "Local Markdown Import" : "Local Text Import",
    coverUrl: "",
    genres: [],
    sourceUrl,
    chapters,
    warnings: [],
  };
}

export async function parsePastedContent(input: {
  title: string;
  author?: string;
  chapterTitle?: string;
  content: string;
  language?: string;
  autoSplit?: boolean;
}): Promise<ImportedNovelPayload> {
  const cleanTitle = input.title.trim() || "Untitled Novel";
  const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60) || "pasted";
  const sourceUrl = `local://paste/${slug}`;
  const chapters = await parsePlainTextToChapters(input.content, {
    autoSplit: input.autoSplit ?? true,
    fallbackTitle: input.chapterTitle?.trim() || "Chapter 1",
    sourcePrefix: `${sourceUrl}/${Date.now()}`,
  });

  return {
    sourceFormat: "paste",
    title: cleanTitle,
    author: input.author?.trim() || "Unknown Author",
    description: "",
    language: input.language?.trim() || "en",
    publisher: "User-Provided Content",
    coverUrl: "",
    genres: [],
    sourceUrl,
    chapters,
    warnings: [],
  };
}
