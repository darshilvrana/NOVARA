import JSZip from "jszip";

/**
 * Professional EPUB 3 Generator & Validator
 * Produces OCF-compliant EPUB 3 archives with:
 * - Uncompressed mimetype as first entry
 * - META-INF/container.xml
 * - OEBPS/content.opf (EPUB 3 package manifest + spine + metadata)
 * - OEBPS/nav.xhtml (nested EPUB 3 TOC with optional Volume grouping)
 * - OEBPS/toc.ncx (EPUB 2 backwards compatibility)
 * - OEBPS/stylesheet.css (selectable typography presets + custom sizing/alignment/sepia)
 * - OEBPS/cover.xhtml + cover image (from upload or imported cover data URL)
 * - OEBPS/title.xhtml, optional OEBPS/volume-N.xhtml, and OEBPS/chapter-N.xhtml
 * - RTL support for Arabic/Hebrew/Persian/Urdu
 * - Full XML/OPF parser validation & readable error/warning reporting
 */

export type TypographyPreset = "editorial" | "modern-sans" | "compact" | "wide";
export type EPUBPaperTheme = "light" | "sepia";
export type EPUBTextAlign = "left" | "justify";

export interface EPUBChapterInput {
  title: string;
  content: string;
  number?: number;
}

export interface EPUBBuildConfig {
  title: string;
  author: string;
  description?: string;
  language?: string;
  publisher?: string;
  preset?: TypographyPreset;
  fontSizePct?: number;
  lineHeight?: number;
  textAlign?: EPUBTextAlign;
  indentParagraphs?: boolean;
  paperTheme?: EPUBPaperTheme;
  volumeSize?: number; // 0 = flat; >0 groups chapters into Volumes of N
  customFilename?: string;
  coverBlob?: Blob | null;
  coverDataUrl?: string | null;
  chapters: EPUBChapterInput[];
  onProgress?: (pct: number, stage: string) => void;
}

export interface EPUBValidationResult {
  valid: boolean;
  entryCount: number;
  chapterCount: number;
  volumeCount: number;
  hasMimetype: boolean;
  hasContainer: boolean;
  hasOpf: boolean;
  hasNav: boolean;
  hasNcx: boolean;
  hasCover: boolean;
  errors: string[];
  warnings: string[];
}

const RTL_LANGS = new Set(["ar", "he", "fa", "ur"]);

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
    if (!match) return null;
    const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function getTypographyCSS(config: {
  preset?: TypographyPreset;
  fontSizePct?: number;
  lineHeight?: number;
  textAlign?: EPUBTextAlign;
  indentParagraphs?: boolean;
  paperTheme?: EPUBPaperTheme;
  isRtl?: boolean;
}): string {
  const preset = config.preset ?? "editorial";
  const fontMap: Record<TypographyPreset, { family: string; size: number; lh: number; indent: boolean; width: string }> = {
    editorial: {
      family: "Georgia, 'Noto Serif', 'Times New Roman', serif",
      size: 100,
      lh: 1.82,
      indent: true,
      width: "38em",
    },
    "modern-sans": {
      family: "system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif",
      size: 98,
      lh: 1.72,
      indent: false,
      width: "40em",
    },
    compact: {
      family: "Georgia, 'Noto Serif', serif",
      size: 92,
      lh: 1.55,
      indent: true,
      width: "42em",
    },
    wide: {
      family: "Georgia, 'Noto Serif', serif",
      size: 106,
      lh: 2.0,
      indent: false,
      width: "44em",
    },
  };

  const base = fontMap[preset];
  const sizeEm = Math.max(0.75, Math.min(1.6, (config.fontSizePct ?? base.size) / 100)).toFixed(2);
  const lh = Math.max(1.25, Math.min(2.4, config.lineHeight ?? base.lh)).toFixed(2);
  const indent = config.indentParagraphs ?? base.indent;
  const align = config.textAlign ?? "left";
  const bg = config.paperTheme === "sepia" ? "#f4ecd8" : "#ffffff";
  const fg = config.paperTheme === "sepia" ? "#2c2218" : "#1f242c";
  const muted = config.paperTheme === "sepia" ? "#6b5a45" : "#64748b";
  const border = config.paperTheme === "sepia" ? "#d6c8ad" : "#cbd5e1";

  return `body {
  font-family: ${base.family};
  font-size: ${sizeEm}em;
  line-height: ${lh};
  color: ${fg};
  background-color: ${bg};
  text-align: ${align};
  direction: ${config.isRtl ? "rtl" : "ltr"};
  margin: 1em auto;
  max-width: ${base.width};
  padding: 0 0.85em;
}
h1 { font-size: 1.55em; margin: 1.1em 0 0.5em; line-height: 1.25; }
h2 { font-size: 1.3em; margin: 0.9em 0 0.4em; }
h3 { font-size: 1.1em; margin: 0.7em 0 0.3em; }
p { margin: ${indent ? "0.45em 0" : "0.85em 0"}; text-indent: ${indent ? "1.5em" : "0"}; }
p:first-of-type { text-indent: 0; }
blockquote {
  margin: 1em 1.4em;
  padding: 0.1em 0.9em;
  border-${config.isRtl ? "right" : "left"}: 3px solid ${border};
  font-style: italic;
  color: ${muted};
}
.title-page, .volume-page { text-align: center; padding: 3.5em 1em; page-break-after: always; }
.title-page h1 { font-size: 2.1em; margin-bottom: 0.4em; }
.title-page .author { font-size: 1.15em; color: ${muted}; margin-bottom: 1.8em; }
.title-page .publisher { font-size: 0.85em; letter-spacing: 0.12em; text-transform: uppercase; color: ${muted}; margin-top: 2em; }
.title-page .description { font-size: 0.92em; color: ${muted}; max-width: 30em; margin: 0 auto; line-height: 1.65; }
.volume-kicker { font-size: 0.8em; letter-spacing: 0.2em; text-transform: uppercase; color: ${muted}; }
.volume-page h1 { font-size: 1.9em; margin: 0.4em 0; }
.chapter-header { text-align: center; margin-bottom: 1.8em; padding-bottom: 0.9em; border-bottom: 1px solid ${border}; page-break-before: always; }
.chapter-kicker { font-size: 0.75em; letter-spacing: 0.16em; text-transform: uppercase; color: ${muted}; margin-bottom: 0.3em; }
.chapter-title { margin: 0; }
img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
hr { border: none; border-top: 1px solid ${border}; margin: 2em 0; }
`;
}

export function escapeXml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function sanitizeForXHTML(html: string): string {
  if (!html?.trim()) return "<p>No content available.</p>";
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[^>]*>/gi, "")
    .replace(/<form[\s\S]*?<\/form>/gi, "")
    .replace(/<(input|button|select|textarea|meta|link)[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/\s+(href|src)\s*=\s*"(?:javascript|vbscript):[^"]*"/gi, "")
    .replace(/\s+(href|src)\s*=\s*'(?:javascript|vbscript):[^']*'/gi, "")
    .replace(/<br\s*>/gi, "<br/>")
    .replace(/<hr\s*>/gi, "<hr/>")
    .replace(/<img([^>]*?)(?<!\/)>/gi, "<img$1/>")
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/g, "&amp;")
    .replace(/<p>\s*<\/p>/gi, "")
    .trim();
}

export function makeSafeFilename(raw: string): string {
  const cleaned = (raw || "novel")
    .replace(/\.epub$/i, "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 120);
  return `${cleaned || "novel"}.epub`;
}

export async function generateEPUB(config: EPUBBuildConfig): Promise<Blob> {
  const {
    title = "Untitled Novel",
    author = "Unknown Author",
    description = "",
    language = "en",
    publisher = "Novara Archive",
    preset = "editorial",
    volumeSize = 0,
    coverBlob = null,
    coverDataUrl = null,
    chapters = [],
    onProgress,
  } = config;

  if (chapters.length === 0) {
    throw new Error("Cannot generate an EPUB with zero chapters.");
  }

  onProgress?.(5, "Initializing EPUB 3 package");

  const langCode = (language || "en").trim().toLowerCase();
  const isRtl = RTL_LANGS.has(langCode.split("-")[0]);
  const dirAttr = isRtl ? ' dir="rtl"' : "";
  const resolvedCover = coverBlob || (coverDataUrl ? dataUrlToBlob(coverDataUrl) : null);
  if (resolvedCover && resolvedCover.size > 5 * 1024 * 1024) {
    throw new Error("Cover image exceeds the 5 MB limit.");
  }

  const zip = new JSZip();
  const bookId = `urn:uuid:${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`}`;
  const now = new Date().toISOString().split(".")[0] + "Z";

  // 1. Uncompressed mimetype (OCF requirement — MUST be first entry)
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });

  // 2. container.xml
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  // 3. Stylesheet
  zip.file(
    "OEBPS/stylesheet.css",
    getTypographyCSS({
      preset,
      fontSizePct: config.fontSizePct,
      lineHeight: config.lineHeight,
      textAlign: config.textAlign,
      indentParagraphs: config.indentParagraphs,
      paperTheme: config.paperTheme,
      isRtl,
    })
  );

  // 4. Optional cover
  let coverFilename: string | null = null;
  if (resolvedCover) {
    const ext = resolvedCover.type.includes("png")
      ? "png"
      : resolvedCover.type.includes("webp")
      ? "webp"
      : "jpg";
    coverFilename = `cover.${ext}`;
    zip.file(`OEBPS/images/${coverFilename}`, resolvedCover);
    zip.file(
      "OEBPS/cover.xhtml",
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(langCode)}"${dirAttr}>
<head><meta charset="UTF-8"/><title>Cover</title></head>
<body style="margin:0;padding:0;text-align:center;">
  <img src="images/${coverFilename}" alt="${escapeXml(title)} cover" style="max-width:100%;max-height:100vh;"/>
</body>
</html>`
    );
  }

  // 5. Title page
  zip.file(
    "OEBPS/title.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(langCode)}"${dirAttr}>
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <div class="title-page">
    <h1>${escapeXml(title)}</h1>
    <p class="author">by ${escapeXml(author)}</p>
    ${description ? `<p class="description">${escapeXml(description.slice(0, 1000))}</p>` : ""}
    <p class="publisher">${escapeXml(publisher)}</p>
  </div>
</body>
</html>`
  );

  onProgress?.(20, "Packaging chapters");

  // 6. Optional volume grouping + Chapter XHTML files
  const useVolumes = volumeSize > 0 && chapters.length > volumeSize;
  const volumeGroups: {
    volNum: number;
    label: string;
    startCh: number;
    endCh: number;
    items: { num: number; displayNum: number; title: string }[];
  }[] = [];

  chapters.forEach((ch, i) => {
    const num = i + 1;
    const displayNum = typeof ch.number === "number" && ch.number > 0 ? ch.number : num;
    const chTitle = ch.title || `Chapter ${displayNum}`;
    const body = sanitizeForXHTML(ch.content);

    if (useVolumes) {
      const volIdx = Math.floor(i / volumeSize);
      if (!volumeGroups[volIdx]) {
        const volNum = volIdx + 1;
        const startCh = i + 1;
        const endCh = Math.min(chapters.length, (volIdx + 1) * volumeSize);
        const label = `Volume ${volNum} (Chapters ${startCh}–${endCh})`;
        volumeGroups[volIdx] = { volNum, label, startCh, endCh, items: [] };
        zip.file(
          `OEBPS/volume-${volNum}.xhtml`,
          `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(langCode)}"${dirAttr}>
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(label)}</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <div class="volume-page">
    <p class="volume-kicker">Volume ${volNum}</p>
    <h1>Chapters ${startCh}–${endCh}</h1>
  </div>
</body>
</html>`
        );
      }
      volumeGroups[volIdx].items.push({ num, displayNum, title: chTitle });
    }

    zip.file(
      `OEBPS/chapter-${num}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(langCode)}"${dirAttr}>
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(chTitle)}</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <div class="chapter-header">
    <p class="chapter-kicker">Chapter ${displayNum}</p>
    <h1 class="chapter-title">${escapeXml(chTitle)}</h1>
  </div>
  <div class="chapter-content">
    ${body}
  </div>
</body>
</html>`
    );

    if (i % 10 === 0 || i === chapters.length - 1) {
      onProgress?.(20 + Math.round(((i + 1) / chapters.length) * 55), `Packaging chapter ${num}/${chapters.length}`);
    }
  });

  // 7. EPUB 3 nav.xhtml (hierarchical when volumes enabled)
  const navBody = useVolumes
    ? volumeGroups
        .map(
          (g) => `      <li>
        <a href="volume-${g.volNum}.xhtml">${escapeXml(g.label)}</a>
        <ol>
${g.items.map((it) => `          <li><a href="chapter-${it.num}.xhtml">${escapeXml(it.title)}</a></li>`).join("\n")}
        </ol>
      </li>`
        )
        .join("\n")
    : chapters
        .map((ch, i) => `      <li><a href="chapter-${i + 1}.xhtml">${escapeXml(ch.title || `Chapter ${i + 1}`)}</a></li>`)
        .join("\n");

  zip.file(
    "OEBPS/nav.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(langCode)}"${dirAttr}>
<head>
  <meta charset="UTF-8"/>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${navBody}
    </ol>
  </nav>
</body>
</html>`
  );

  // 8. Legacy NCX
  let playOrder = 1;
  const ncxPoints = useVolumes
    ? volumeGroups
        .map((g) => {
          const volOrder = playOrder++;
          const children = g.items
            .map((it) => {
              const chOrder = playOrder++;
              return `      <navPoint id="navpoint-ch-${it.num}" playOrder="${chOrder}">
        <navLabel><text>${escapeXml(it.title)}</text></navLabel>
        <content src="chapter-${it.num}.xhtml"/>
      </navPoint>`;
            })
            .join("\n");
          return `    <navPoint id="navpoint-vol-${g.volNum}" playOrder="${volOrder}">
      <navLabel><text>${escapeXml(g.label)}</text></navLabel>
      <content src="volume-${g.volNum}.xhtml"/>
${children}
    </navPoint>`;
        })
        .join("\n")
    : chapters
        .map(
          (ch, i) => `    <navPoint id="navpoint-${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${escapeXml(ch.title || `Chapter ${i + 1}`)}</text></navLabel>
      <content src="chapter-${i + 1}.xhtml"/>
    </navPoint>`
        )
        .join("\n");

  zip.file(
    "OEBPS/toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookId}"/>
    <meta name="dtb:depth" content="${useVolumes ? 2 : 1}"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
${ncxPoints}
  </navMap>
</ncx>`
  );

  // 9. OPF package document
  let manifestItems = `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="stylesheet.css" media-type="text/css"/>
    <item id="title-page" href="title.xhtml" media-type="application/xhtml+xml"/>`;
  let spineItems = `    <itemref idref="title-page"/>`;

  if (coverFilename) {
    const mediaType = coverFilename.endsWith(".png")
      ? "image/png"
      : coverFilename.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
    manifestItems += `\n    <item id="cover-image" href="images/${coverFilename}" media-type="${mediaType}" properties="cover-image"/>`;
    manifestItems += `\n    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`;
    spineItems = `    <itemref idref="cover"/>\n` + spineItems;
  }

  if (useVolumes) {
    volumeGroups.forEach((g) => {
      manifestItems += `\n    <item id="volume-${g.volNum}" href="volume-${g.volNum}.xhtml" media-type="application/xhtml+xml"/>`;
      spineItems += `\n    <itemref idref="volume-${g.volNum}"/>`;
      g.items.forEach((it) => {
        manifestItems += `\n    <item id="chapter-${it.num}" href="chapter-${it.num}.xhtml" media-type="application/xhtml+xml"/>`;
        spineItems += `\n    <itemref idref="chapter-${it.num}"/>`;
      });
    });
  } else {
    chapters.forEach((_, i) => {
      const num = i + 1;
      manifestItems += `\n    <item id="chapter-${num}" href="chapter-${num}.xhtml" media-type="application/xhtml+xml"/>`;
      spineItems += `\n    <itemref idref="chapter-${num}"/>`;
    });
  }

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"${dirAttr}>
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookId}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${escapeXml(langCode)}</dc:language>
    <dc:publisher>${escapeXml(publisher)}</dc:publisher>
    <dc:description>${escapeXml(description)}</dc:description>
    <meta property="dcterms:modified">${now}</meta>
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine toc="ncx"${isRtl ? ' page-progression-direction="rtl"' : ""}>
${spineItems}
  </spine>
</package>`
  );

  onProgress?.(85, "Compressing EPUB 3 archive");
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/epub+zip",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  onProgress?.(100, "Complete");
  return blob;
}

export async function validateEPUBBlob(blob: Blob): Promise<EPUBValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const zip = await JSZip.loadAsync(blob);
  const files = Object.keys(zip.files);

  const hasMimetype = files.includes("mimetype");
  const hasContainer = files.includes("META-INF/container.xml");
  const hasOpf = files.includes("OEBPS/content.opf");
  const hasNav = files.includes("OEBPS/nav.xhtml");
  const hasNcx = files.includes("OEBPS/toc.ncx");
  const hasCover = files.includes("OEBPS/cover.xhtml");
  const chapterFiles = files.filter((f) => /^OEBPS\/chapter-\d+\.xhtml$/.test(f));
  const volumeFiles = files.filter((f) => /^OEBPS\/volume-\d+\.xhtml$/.test(f));

  if (!hasMimetype) {
    errors.push("Missing mimetype entry.");
  } else {
    const mt = (await zip.file("mimetype")!.async("string")).trim();
    if (mt !== "application/epub+zip") errors.push(`Unexpected mimetype: ${mt}`);
  }
  if (!hasContainer) errors.push("Missing META-INF/container.xml.");
  if (!hasOpf) errors.push("Missing OEBPS/content.opf.");
  if (!hasNav) errors.push("Missing OEBPS/nav.xhtml.");
  if (!hasNcx) warnings.push("Missing OEBPS/toc.ncx (EPUB 2 backwards compatibility).");
  if (!hasCover) warnings.push("No cover image embedded.");
  if (chapterFiles.length === 0) errors.push("No chapter XHTML files found.");

  // Parse OPF XML & verify spine/manifest integrity when DOMParser is available
  if (hasOpf && typeof DOMParser !== "undefined") {
    const opfXml = await zip.file("OEBPS/content.opf")!.async("string");
    const doc = new DOMParser().parseFromString(opfXml, "application/xml");
    if (doc.querySelector("parsererror")) {
      errors.push("OEBPS/content.opf contains invalid XML.");
    } else {
      const manifestIds = new Map<string, string>();
      for (const item of Array.from(doc.getElementsByTagNameNS("*", "item"))) {
        const id = item.getAttribute("id") || "";
        const href = item.getAttribute("href") || "";
        if (id && href) manifestIds.set(id, `OEBPS/${href}`);
      }
      for (const ref of Array.from(doc.getElementsByTagNameNS("*", "itemref"))) {
        const idref = ref.getAttribute("idref") || "";
        const target = manifestIds.get(idref);
        if (!target) errors.push(`Spine item "${idref}" missing from manifest.`);
        else if (!files.includes(target)) errors.push(`Spine target file missing in ZIP: ${target}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    entryCount: files.length,
    chapterCount: chapterFiles.length,
    volumeCount: volumeFiles.length,
    hasMimetype,
    hasContainer,
    hasOpf,
    hasNav,
    hasNcx,
    hasCover,
    errors,
    warnings,
  };
}

export async function downloadEPUB(config: EPUBBuildConfig): Promise<{
  filename: string;
  size: number;
  validation: EPUBValidationResult;
}> {
  const blob = await generateEPUB(config);
  const validation = await validateEPUBBlob(blob);
  const filename = makeSafeFilename(config.customFilename || config.title || "novel");

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  return { filename, size: blob.size, validation };
}
