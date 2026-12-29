import crypto from "node:crypto";
import { readJsonFile, writeJsonFile } from "@/lib/scraper/storage";
import { readCatalogDB, writeCatalogDB } from "@/lib/catalog/store";
import { normalizeTitle } from "@/lib/catalog/identity";
import { emitNotification } from "@/lib/account/notifications";
import type { PublishedChapter, PublishedWork, PublishingDB } from "./types";

const PUB_FILE = "publishing-store.json";

function emptyDB(): PublishingDB {
  return { works: [], chapters: [], reports: [] };
}

export function readPublishingDB(): PublishingDB {
  const raw = readJsonFile<Partial<PublishingDB>>(PUB_FILE, emptyDB());
  return {
    works: Array.isArray(raw.works) ? raw.works : [],
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    reports: Array.isArray(raw.reports) ? raw.reports : [],
  };
}

export function writePublishingDB(db: PublishingDB): void {
  writeJsonFile(PUB_FILE, db);
}

/**
 * Syncs a published original or authorized work into the Hybrid Public Catalog
 * so it appears cleanly alongside discovery listings with accurate rights badges.
 * Draft/rejected works are never published into the public catalog.
 */
export function syncWorkToPublicCatalog(work: PublishedWork, pubDB: PublishingDB): void {
  const catalog = readCatalogDB();
  const now = new Date().toISOString();

  if (work.workflowStatus !== "published") {
    catalog.novels = catalog.novels.filter((n) => n.id !== work.id);
    writeCatalogDB(catalog);
    return;
  }

  const publishedChapters = pubDB.chapters
    .filter((c) => c.workId === work.id && c.status === "published")
    .sort((a, b) => a.number - b.number);

  const existing = catalog.novels.find((n) => n.id === work.id);
  const chapterIndex = publishedChapters.map((c, idx) => ({
    number: c.number,
    index: idx + 1,
    title: c.title,
    sourceUrl: `/catalog/${work.slug}/chapter/${c.number}`,
    adapterId: "novara",
    canonicalKey: `${c.number}:${normalizeTitle(c.title).slice(0, 48)}`,
    fingerprint: null,
    wordCount: c.wordCount,
    available: true,
    hasAuthorizedContent: true,
    discoveredAt: c.publishedAt || c.createdAt,
    lastVerifiedAt: now,
  }));

  const latest = chapterIndex[chapterIndex.length - 1];

  if (existing) {
    existing.kind = work.kind;
    existing.title = work.title;
    existing.normalizedTitle = normalizeTitle(work.title);
    existing.author = work.ownerDisplayName;
    existing.description = work.synopsis;
    existing.coverUrl = work.coverUrl;
    existing.genres = work.genres;
    existing.tags = work.tags;
    existing.language = work.language;
    existing.status = work.publicationStatus;
    existing.incompleteMetadata = false;
    existing.chapterIndex = chapterIndex;
    existing.totalIndexedChapters = chapterIndex.length;
    existing.latestChapterNumber = latest?.number ?? 0;
    existing.latestChapterTitle = latest?.title ?? null;
    existing.updatedAt = now;
    existing.lastVerifiedAt = now;
  } else {
    catalog.novels.unshift({
      id: work.id,
      slug: work.slug,
      kind: work.kind,
      title: work.title,
      normalizedTitle: normalizeTitle(work.title),
      author: work.ownerDisplayName,
      description: work.synopsis,
      coverUrl: work.coverUrl,
      genres: work.genres,
      tags: work.tags,
      language: work.language,
      status: work.publicationStatus,
      incompleteMetadata: false,
      rights: {
        status: work.kind === "original" ? "self_original" : "licensed_import",
        declarationText: work.rightsStatement,
        verifiedByAdmin: false,
        declaredByUserId: work.ownerUserId,
        declaredAt: now,
      },
      sources: [
        {
          id: crypto.randomUUID(),
          adapterId: "novara",
          adapterName: work.kind === "original" ? "NOVARA Original" : "Authorized Import",
          sourceUrl: `/catalog/${work.slug}`,
          canonicalUrl: `/catalog/${work.slug}`,
          aliases: [],
          sourceNovelId: `novara:${work.id}`,
          available: true,
          lastVerifiedAt: now,
          lastError: null,
        },
      ],
      chapterIndex,
      contributions: [],
      latestChapterNumber: latest?.number ?? 0,
      latestChapterTitle: latest?.title ?? null,
      totalIndexedChapters: chapterIndex.length,
      discoveryCount: 1,
      followCount: 0,
      ownerUserId: work.ownerUserId,
      createdAt: work.createdAt,
      updatedAt: now,
      lastVerifiedAt: now,
    });
  }

  writeCatalogDB(catalog);
}

export function notifyFollowersOfNewChapter(work: PublishedWork, chapter: PublishedChapter): void {
  const catalog = readCatalogDB();
  const followers = catalog.follows.filter((f) => f.novelId === work.id || f.novelSlug === work.slug);
  for (const f of followers) {
    if (f.userId === work.ownerUserId) continue;
    emitNotification({
      userId: f.userId,
      category: "novel_update",
      title: `New chapter: ${work.title}`,
      description: `Chapter ${chapter.number} — ${chapter.title} is now available to read on NOVARA.`,
      href: `/catalog/${work.slug}/chapter/${chapter.number}`,
      dedupeKey: `new-ch:${work.id}:${chapter.number}`,
    });
  }
}

export function sanitizeAuthorChapterHtml(raw: string): { html: string; wordCount: number } {
  // Simple safe escaping if plain text, or minimal safe block formatting
  const escaped = raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const paragraphs = escaped
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`);
  const plain = raw.replace(/\s+/g, " ").trim();
  return {
    html: paragraphs.join("\n") || "<p></p>",
    wordCount: plain ? plain.split(" ").filter(Boolean).length : 0,
  };
}
