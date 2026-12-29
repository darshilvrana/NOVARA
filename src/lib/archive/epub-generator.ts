import JSZip from "jszip";

/**
 * EPUB 3 Generator & Validator
 * Upgraded from WebScrapper's client/src/services/epubGenerator.js.
 *
 * Produces OCF-compliant EPUB 3 archives:
 * - Uncompressed mimetype as first entry
 * - META-INF/container.xml
 * - OEBPS/content.opf (EPUB 3 package manifest + spine + metadata)
 * - OEBPS/nav.xhtml (EPUB 3 navigation document)
 * - OEBPS/toc.ncx (EPUB 2 backwards compatibility)
 * - OEBPS/stylesheet.css (selectable typography presets)
 * - OEBPS/cover.xhtml + cover image (optional)
 * - OEBPS/title.xhtml
 * - OEBPS/chapter-N.xhtml
 */

export type TypographyPreset = "editorial" | "modern-sans" | "compact" | "wide";

export interface EPUBChapterInput {
  title: string;
  content: string;
}

export interface EPUBBuildConfig {
  title: string;
  author: string;
  description?: string;
  language?: string;
  publisher?: string;
  preset?: TypographyPreset;
  coverBlob?: Blob | null;
  chapters: EPUBChapterInput[];
  onProgress?: (pct: number, stage: string) => void;
}

export interface EPUBValidationResult {
  valid: boolean;
  entryCount: number;
  chapterCount: number;
  hasMimetype: boolean;
  hasContainer: boolean;
  hasOpf: boolean;
  hasNav: boolean;
  errors: string[];
}

export function getTypographyCSS(preset: TypographyPreset = "editorial"): string {
  const fontMap: Record<TypographyPreset, { family: string; size: string; lh: string; indent: string; width: string }> = {
    editorial: {
      family: "Georgia, 'Times New Roman', serif",
      size: "1em",
      lh: "1.82",
      indent: "1.5em",
      width: "38em",
    },
    "modern-sans": {
      family: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      size: "0.98em",
      lh: "1.72",
      indent: "0",
      width: "40em",
    },
    compact: {
      family: "Georgia, serif",
      size: "0.92em",
      lh: "1.55",
      indent: "1.2em",
      width: "42em",
    },
    wide: {
      family: "Georgia, serif",
      size: "1.06em",
      lh: "2.0",
      indent: "0",
      width: "44em",
    },
  };

  const t = fontMap[preset];
  return `body {
  font-family: ${t.family};
  font-size: ${t.size};
  line-height: ${t.lh};
  color: #1f242c;
  margin: 1em auto;
  max-width: ${t.width};
  padding: 0 0.75em;
}
h1 { font-size: 1.55em; margin: 1.1em 0 0.5em; line-height: 1.25; }
h2 { font-size: 1.3em; margin: 0.9em 0 0.4em; }
h3 { font-size: 1.1em; margin: 0.7em 0 0.3em; }
p { margin: 0.75em 0; text-indent: ${t.indent}; }
p:first-of-type { text-indent: 0; }
blockquote {
  margin: 1em 1.5em;
  padding-left: 1em;
  border-left: 3px solid #94a3b8;
  font-style: italic;
  color: #475569;
}
.title-page { text-align: center; padding: 3.5em 1em; }
.title-page h1 { font-size: 2.1em; margin-bottom: 0.4em; }
.title-page .author { font-size: 1.15em; color: #475569; margin-bottom: 1.8em; }
.title-page .description { font-size: 0.92em; color: #64748b; max-width: 30em; margin: 0 auto; line-height: 1.65; }
.chapter-header { text-align: center; margin-bottom: 1.8em; padding-bottom: 0.9em; border-bottom: 1px solid #cbd5e1; page-break-before: always; }
.chapter-kicker { font-size: 0.75em; letter-spacing: 0.16em; text-transform: uppercase; color: #64748b; margin-bottom: 0.3em; }
.chapter-title { margin: 0; }
img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
hr { border: none; border-top: 1px solid #cbd5e1; margin: 2em 0; }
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
    .replace(/\s+on[a-z]+="[^"]*"/gi, "")
    .replace(/\s+on[a-z]+='[^']*'/gi, "")
    .replace(/<br\s*>/gi, "<br/>")
    .replace(/<hr\s*>/gi, "<hr/>")
    .replace(/<img([^>]*?)(?<!\/)>/gi, "<img$1/>")
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/gi, "&amp;")
    .replace(/<p>\s*<\/p>/gi, "")
    .trim();
}

export async function generateEPUB(config: EPUBBuildConfig): Promise<Blob> {
  const {
    title = "Untitled Novel",
    author = "Unknown Author",
    description = "",
    language = "en",
    publisher = "Novara Archive",
    preset = "editorial",
    coverBlob = null,
    chapters = [],
    onProgress,
  } = config;

  onProgress?.(5, "Initializing EPUB 3 package");

  const zip = new JSZip();
  const bookId = `urn:uuid:${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`}`;
  const now = new Date().toISOString().split(".")[0] + "Z";

  // 1. Uncompressed mimetype (OCF requirement)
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
  zip.file("OEBPS/stylesheet.css", getTypographyCSS(preset));

  // 4. Optional cover
  let coverFilename: string | null = null;
  if (coverBlob) {
    const ext = coverBlob.type.includes("png") ? "png" : coverBlob.type.includes("webp") ? "webp" : "jpg";
    coverFilename = `cover.${ext}`;
    zip.file(`OEBPS/images/${coverFilename}`, coverBlob);
    zip.file(
      "OEBPS/cover.xhtml",
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><meta charset="UTF-8"/><title>Cover</title></head>
<body style="margin:0;padding:0;text-align:center;">
  <img src="images/${coverFilename}" alt="Cover" style="max-width:100%;max-height:100vh;"/>
</body>
</html>`
    );
  }

  // 5. Title page
  zip.file(
    "OEBPS/title.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <div class="title-page">
    <h1>${escapeXml(title)}</h1>
    <p class="author">by ${escapeXml(author)}</p>
    ${description ? `<p class="description">${escapeXml(description.slice(0, 600))}</p>` : ""}
  </div>
</body>
</html>`
  );

  onProgress?.(20, "Packaging chapters");

  // 6. Chapter XHTML files
  chapters.forEach((ch, i) => {
    const num = i + 1;
    const chTitle = ch.title || `Chapter ${num}`;
    const body = sanitizeForXHTML(ch.content);
    zip.file(
      `OEBPS/chapter-${num}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(chTitle)}</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <div class="chapter-header">
    <p class="chapter-kicker">Chapter ${num}</p>
    <h1 class="chapter-title">${escapeXml(chTitle)}</h1>
  </div>
  <div class="chapter-content">
    ${body}
  </div>
</body>
</html>`
    );
    if (i % 10 === 0 && chapters.length > 0) {
      onProgress?.(20 + Math.round(((i + 1) / chapters.length) * 55), `Packaging chapter ${num}/${chapters.length}`);
    }
  });

  // 7. EPUB 3 nav.xhtml
  const navItems = chapters
    .map((ch, i) => `      <li><a href="chapter-${i + 1}.xhtml">${escapeXml(ch.title || `Chapter ${i + 1}`)}</a></li>`)
    .join("\n");
  zip.file(
    "OEBPS/nav.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8"/>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${navItems}
    </ol>
  </nav>
</body>
</html>`
  );

  // 8. Legacy NCX
  const ncxPoints = chapters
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
    <meta name="dtb:depth" content="1"/>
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

  chapters.forEach((_, i) => {
    const num = i + 1;
    manifestItems += `\n    <item id="chapter-${num}" href="chapter-${num}.xhtml" media-type="application/xhtml+xml"/>`;
    spineItems += `\n    <itemref idref="chapter-${num}"/>`;
  });

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookId}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${escapeXml(language)}</dc:language>
    <dc:publisher>${escapeXml(publisher)}</dc:publisher>
    <dc:description>${escapeXml(description)}</dc:description>
    <meta property="dcterms:modified">${now}</meta>
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`
  );

  onProgress?.(85, "Compressing EPUB archive");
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
  const zip = await JSZip.loadAsync(blob);
  const files = Object.keys(zip.files);

  const hasMimetype = files.includes("mimetype");
  const hasContainer = files.includes("META-INF/container.xml");
  const hasOpf = files.includes("OEBPS/content.opf");
  const hasNav = files.includes("OEBPS/nav.xhtml");
  const chapterFiles = files.filter((f) => /^OEBPS\/chapter-\d+\.xhtml$/.test(f));

  if (!hasMimetype) errors.push("Missing mimetype file");
  else {
    const mt = (await zip.file("mimetype")!.async("string")).trim();
    if (mt !== "application/epub+zip") errors.push(`Unexpected mimetype: ${mt}`);
  }
  if (!hasContainer) errors.push("Missing META-INF/container.xml");
  if (!hasOpf) errors.push("Missing OEBPS/content.opf");
  if (!hasNav) errors.push("Missing OEBPS/nav.xhtml");

  return {
    valid: errors.length === 0,
    entryCount: files.length,
    chapterCount: chapterFiles.length,
    hasMimetype,
    hasContainer,
    hasOpf,
    hasNav,
    errors,
  };
}

export async function downloadEPUB(config: EPUBBuildConfig): Promise<{
  filename: string;
  size: number;
  validation: EPUBValidationResult;
}> {
  const blob = await generateEPUB(config);
  const validation = await validateEPUBBlob(blob);
  const safeBase = (config.title || "novel")
    .replace(/[^a-zA-Z0-9\s_-]/g, "")
    .trim()
    .replace(/\s+/g, "_") || "novel";
  const filename = `${safeBase}.epub`;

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
