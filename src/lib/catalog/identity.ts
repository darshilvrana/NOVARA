import { slugifyText } from "@/lib/account/store";

export function normalizeUrlForIdentity(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = "";
    // Strip common tracking query params
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "ref", "fbclid"]) {
      u.searchParams.delete(k);
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = u.pathname.replace(/\/+$/, "");
    const search = u.searchParams.toString();
    return `${u.protocol}//${host}${pathname}${search ? `?${search}` : ""}`;
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, "");
  }
}

export function normalizeNovelUrlForIdentity(rawUrl: string): string {
  const base = normalizeUrlForIdentity(rawUrl);
  // Normalize WuxiaBox novel page/chapter-index aliases (_1.html, _2.html) to canonical novel URL
  return base.replace(/(\/novel\/[a-z0-9]+)_\d+(\.html)$/i, "$1$2");
}

export function extractSourceNovelId(url: string, adapterId: string): string | null {
  if (adapterId === "wuxiabox") {
    const m = url.match(/\/novel\/([a-zA-Z0-9]+?)(?:_\d+)?\.html/i);
    return m ? `wuxiabox:${m[1].toLowerCase()}` : null;
  }
  if (adapterId === "fanmtl") {
    const m = url.match(/\/novel\/([^/?#]+?)(?:\.html)?$/i);
    return m ? `fanmtl:${m[1].toLowerCase()}` : null;
  }
  if (adapterId === "wtrlab") {
    const m = url.match(/\/serie-(\d+)/i) || url.match(/\/novel\/(\d+)(?:\/|$|\?)/i);
    return m ? `wtrlab:${m[1]}` : null;
  }
  return null;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildCatalogSlug(title: string, fallbackSeed: string): string {
  const base = slugifyText(title);
  if (base && base !== "collection" && base.length >= 2) return base.slice(0, 72);
  return `novel-${fallbackSeed.slice(0, 8).toLowerCase()}`;
}

export function canonicalChapterKey(number: number, title: string): string {
  return `${number}:${normalizeTitle(title).slice(0, 48)}`;
}
