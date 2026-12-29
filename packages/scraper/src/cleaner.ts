import * as cheerio from "cheerio";
import crypto from "node:crypto";

export interface CleanedContent {
  html: string;
  wordCount: number;
  hash: string;
  images: string[];
}

const ALLOWED_TAGS = new Set([
  "p", "br", "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "u", "s", "del", "ins",
  "blockquote", "q", "cite",
  "ul", "ol", "li",
  "a", "img",
  "div", "span",
  "hr", "pre", "code",
  "table", "thead", "tbody", "tr", "th", "td",
  "figure", "figcaption",
  "sup", "sub", "small",
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title"]),
  img: new Set(["src", "alt", "title", "width", "height"]),
};

const DROP_ENTIRELY = [
  "script", "style", "iframe", "noscript", "object", "embed", "applet",
  "svg", "math", "form", "input", "button", "select", "textarea", "meta", "link",
  ".ads", ".ad", ".adsbygoogle", '[class*="ad-container"]', '[class*="ad-wrapper"]',
  '[id*="google_ads"]', '[id*="ad-"]', '[class*="sponsored"]', "ins.adsbygoogle", "[data-ad]",
  "nav", ".navigation", ".breadcrumb", ".breadcrumbs", ".pager", ".prev-next",
  ".chapter-nav", ".chapter-navigation", '[class*="nav-"]', '[class*="pagination"]',
  ".comments", ".comment", "#comments", '[class*="comment-"]', ".disqus", "#disqus_thread",
  ".social", ".share", ".social-share", '[class*="social"]', ".fb-like", ".twitter-share",
  '[class*="share-"]', ".related", ".recommendation", ".suggested", '[class*="related-"]',
  '[class*="recommend"]', ".popup", ".modal", '[class*="popup"]', '[class*="modal"]',
  ".banner", '[class*="banner"]', ".newsletter", '[class*="newsletter"]', '[class*="subscribe"]',
  ".watermark", '[class*="watermark"]', ".disclaimer", '[class*="disclaimer"]', ".sidebar", "aside", "footer",
];

function isSafeUrl(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  if (!lower) return false;
  if (lower.startsWith("#")) return true;
  if (lower.startsWith("http://") || lower.startsWith("https://")) return true;
  if (lower.startsWith("mailto:")) return true;
  return false;
}

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function cleanChapterHtml(rawHtml: string, baseUrl = ""): CleanedContent {
  if (!rawHtml || typeof rawHtml !== "string") {
    return { html: "<p>No content available.</p>", wordCount: 0, hash: sha256(""), images: [] };
  }

  const preNormalized = rawHtml.replace(/(<br\s*\/?>\s*){2,}/gi, "</p><p>");
  const $ = cheerio.load(`<div id="__novara_root__">${preNormalized}</div>`, null, false);
  const root = $("#__novara_root__");

  for (const selector of DROP_ENTIRELY) {
    try {
      root.find(selector).remove();
    } catch {
      // Ignore selector edge cases
    }
  }

  if (baseUrl) {
    root.find("a[href]").each((_, el) => {
      const $el = $(el);
      const href = $el.attr("href")?.trim();
      if (!href) return;
      if (!href.startsWith("http") && !href.startsWith("#") && !href.startsWith("mailto:")) {
        try {
          $el.attr("href", new URL(href, baseUrl).href);
        } catch {
          $el.removeAttr("href");
        }
      }
    });

    root.find("img").each((_, el) => {
      const $img = $(el);
      const src = ($img.attr("data-src") || $img.attr("src") || "").trim();
      if (!src) {
        $img.remove();
        return;
      }
      if (!src.startsWith("http") && !src.startsWith("data:image/")) {
        try {
          $img.attr("src", new URL(src, baseUrl).href);
        } catch {
          $img.remove();
        }
      } else {
        $img.attr("src", src);
      }
    });
  }

  const allElements = root.find("*").toArray().reverse();
  for (const node of allElements) {
    if (node.type !== "tag") continue;
    const tag = node.tagName.toLowerCase();
    const $el = $(node);
    if (!ALLOWED_TAGS.has(tag)) {
      $el.replaceWith($el.contents());
      continue;
    }
    const allowedAttrs = ALLOWED_ATTRS[tag];
    const attribs = { ...(node.attribs || {}) };
    for (const attr of Object.keys(attribs)) {
      const lower = attr.toLowerCase();
      if (!allowedAttrs || !allowedAttrs.has(lower)) {
        $el.removeAttr(attr);
        continue;
      }
      const val = attribs[attr] || "";
      if (lower === "href" && !isSafeUrl(val)) $el.removeAttr(attr);
      if (lower === "src" && !(isSafeUrl(val) || val.toLowerCase().startsWith("data:image/"))) $el.remove();
    }
  }

  root.find("p, div, span").each((_, el) => {
    const $el = $(el);
    if (!$el.text().trim() && $el.find("img, br, hr").length === 0) $el.remove();
  });

  root.find("p, h1, h2, h3, h4, h5, h6, li, blockquote").each((_, el) => {
    const $el = $(el);
    if ($el.children().length === 0) $el.text($el.text().replace(/\s+/g, " ").trim());
  });

  const images: string[] = [];
  root.find("img[src]").each((_, el) => {
    const src = $(el).attr("src");
    if (src && isSafeUrl(src)) images.push(src);
  });

  const sanitized = (root.html() || "").trim();
  const plainText = root.text().replace(/\s+/g, " ").trim();
  const wordCount = plainText ? plainText.split(" ").filter(Boolean).length : 0;

  return {
    html: sanitized || "<p>No content available.</p>",
    wordCount,
    hash: sha256(plainText),
    images: Array.from(new Set(images)),
  };
}
