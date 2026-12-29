import crypto from "node:crypto";
import { readJsonFile, writeJsonFile } from "@/lib/scraper/storage";
import type { ArchiveJobRecord, DiscoveredChapter, ExtractedMetadata } from "@/lib/scraper/types";
import {
  buildCatalogSlug,
  canonicalChapterKey,
  extractSourceNovelId,
  normalizeNovelUrlForIdentity,
  normalizeTitle,
  normalizeUrlForIdentity,
} from "./identity";
import {
  getAvailabilityForKind,
  type PublicSharedNovelView,
  type SharedCatalogDB,
  type SharedChapterIndexEntry,
  type SharedNovelRecord,
} from "./types";

const CATALOG_FILE = "shared-catalog.json";
const JOBS_FILE = "archive-jobs.json";

function emptyCatalog(): SharedCatalogDB {
  return { novels: [], scans: [], follows: [], backfilledJobIds: [] };
}

export function readCatalogDB(): SharedCatalogDB {
  const raw = readJsonFile<Partial<SharedCatalogDB>>(CATALOG_FILE, emptyCatalog());
  const db: SharedCatalogDB = {
    novels: Array.isArray(raw.novels) ? raw.novels : [],
    scans: Array.isArray(raw.scans) ? raw.scans : [],
    follows: Array.isArray(raw.follows) ? raw.follows : [],
    backfilledJobIds: Array.isArray(raw.backfilledJobIds) ? raw.backfilledJobIds : [],
  };

  // Safe, idempotent metadata-only backfill from existing archive-jobs.json
  // NEVER copies chapter HTML/text into the public catalog!
  const existingJobs = readJsonFile<ArchiveJobRecord[]>(JOBS_FILE, []);
  let mutated = false;
  for (const job of existingJobs) {
    if (!job?.id || db.backfilledJobIds.includes(job.id)) continue;
    db.backfilledJobIds.push(job.id);
    if (!job.sourceUrl || !job.novelInfo?.title) continue;

    upsertDiscoveryRecordInDB(db, {
      sourceUrl: job.sourceUrl,
      adapterId: job.adapterId || "generic",
      adapterName: job.adapterName || "External Source",
      metadata: {
        title: job.novelInfo.title,
        author: job.novelInfo.author || "",
        description: job.novelInfo.description || "",
        coverUrl: job.novelInfo.coverUrl || "",
        genres: job.novelInfo.genres || [],
        status: job.novelInfo.status || "Unknown",
      },
      chapters: job.chapters.map((c) => ({
        index: c.index,
        number: c.number,
        title: c.title,
        url: c.url,
        fingerprint: c.hash || null,
        wordCount: typeof c.wordCount === "number" ? c.wordCount : null,
      })),
      contributorUserId: "legacy-import",
    });
    mutated = true;
  }

  if (mutated) writeJsonFile(CATALOG_FILE, db);
  return db;
}

export function writeCatalogDB(db: SharedCatalogDB): void {
  writeJsonFile(CATALOG_FILE, db);
}

export function findCanonicalMatch(
  db: SharedCatalogDB,
  sourceUrl: string,
  adapterId: string,
  title?: string
): { record: SharedNovelRecord; matchedBy: "url" | "alias" | "source_id" | "title" } | null {
  const normUrl = normalizeNovelUrlForIdentity(sourceUrl);
  const srcId = extractSourceNovelId(sourceUrl, adapterId);
  const normTitle = title ? normalizeTitle(title) : "";

  for (const n of db.novels) {
    for (const s of n.sources) {
      if (
        normalizeNovelUrlForIdentity(s.canonicalUrl) === normUrl ||
        normalizeNovelUrlForIdentity(s.sourceUrl) === normUrl
      ) {
        return { record: n, matchedBy: "url" };
      }
      if (s.aliases.some((a) => normalizeNovelUrlForIdentity(a) === normUrl)) {
        return { record: n, matchedBy: "alias" };
      }
      if (srcId && s.sourceNovelId === srcId) {
        return { record: n, matchedBy: "source_id" };
      }
    }
  }

  if (normTitle && normTitle.length >= 4) {
    for (const n of db.novels) {
      if (n.normalizedTitle === normTitle) {
        return { record: n, matchedBy: "title" };
      }
    }
  }

  return null;
}

function upsertDiscoveryRecordInDB(
  db: SharedCatalogDB,
  input: {
    sourceUrl: string;
    adapterId: string;
    adapterName: string;
    metadata: {
      title: string;
      author: string;
      description: string;
      coverUrl: string;
      genres: string[];
      status: string;
    };
    chapters?: {
      index: number;
      number: number;
      title: string;
      url: string;
      fingerprint?: string | null;
      wordCount?: number | null;
    }[];
    contributorUserId?: string;
  }
): { record: SharedNovelRecord; isNew: boolean; matchedBy: string | null; newChaptersAdded: number } {
  const now = new Date().toISOString();
  const normUrl = normalizeNovelUrlForIdentity(input.sourceUrl);
  const srcId = extractSourceNovelId(input.sourceUrl, input.adapterId);
  const cleanTitle = input.metadata.title.trim();
  const incompleteMetadata =
    !cleanTitle ||
    cleanTitle === "Untitled Novel" ||
    !input.metadata.author?.trim() ||
    input.metadata.author === "Unknown Author" ||
    !input.metadata.description?.trim();

  const existingMatch = findCanonicalMatch(db, input.sourceUrl, input.adapterId, cleanTitle);

  let record: SharedNovelRecord;
  let isNew = false;
  let matchedBy: string | null = null;

  if (existingMatch) {
    record = existingMatch.record;
    matchedBy = existingMatch.matchedBy;
    record.discoveryCount += 1;
    record.updatedAt = now;
    record.lastVerifiedAt = now;

    // Fill missing metadata without inventing or overwriting higher-trust originals
    if (record.kind === "external_discovery") {
      if (!record.author || record.author === "Unknown Author") {
        record.author = input.metadata.author || record.author;
      }
      if (!record.description && input.metadata.description) {
        record.description = input.metadata.description;
      }
      if (!record.coverUrl && input.metadata.coverUrl) {
        record.coverUrl = input.metadata.coverUrl;
      }
      if (input.metadata.genres.length > record.genres.length) {
        record.genres = Array.from(new Set([...record.genres, ...input.metadata.genres])).slice(0, 12);
      }
      if (input.metadata.status && input.metadata.status !== "Unknown") {
        record.status = input.metadata.status;
      }
      record.incompleteMetadata = incompleteMetadata && !record.description;
    }

    // Add or update source / alias
    const existingSrc = record.sources.find(
      (s) =>
        s.adapterId === input.adapterId &&
        (normalizeNovelUrlForIdentity(s.canonicalUrl) === normUrl || (srcId && s.sourceNovelId === srcId))
    );
    if (existingSrc) {
      if (!existingSrc.aliases.includes(input.sourceUrl) && existingSrc.sourceUrl !== input.sourceUrl) {
        existingSrc.aliases.push(input.sourceUrl);
      }
      existingSrc.available = true;
      existingSrc.lastVerifiedAt = now;
      existingSrc.lastError = null;
    } else {
      record.sources.push({
        id: crypto.randomUUID(),
        adapterId: input.adapterId,
        adapterName: input.adapterName,
        sourceUrl: input.sourceUrl,
        canonicalUrl: normUrl,
        aliases: [],
        sourceNovelId: srcId,
        available: true,
        lastVerifiedAt: now,
        lastError: null,
      });
    }
  } else {
    isNew = true;
    const id = crypto.randomUUID();
    let slug = buildCatalogSlug(cleanTitle, id);
    if (db.novels.some((n) => n.slug === slug)) {
      slug = `${slug}-${id.slice(0, 5)}`;
    }

    record = {
      id,
      slug,
      kind: "external_discovery",
      title: cleanTitle || "Untitled Discovery",
      normalizedTitle: normalizeTitle(cleanTitle),
      author: input.metadata.author?.trim() || "Unknown Author",
      description: input.metadata.description?.trim() || "",
      coverUrl: input.metadata.coverUrl?.trim() || "",
      genres: Array.from(new Set(input.metadata.genres || [])).slice(0, 12),
      tags: [],
      language: "Unknown",
      status: input.metadata.status || "Unknown",
      incompleteMetadata,
      rights: {
        status: "metadata_only",
        declarationText: "External source discovery listing — metadata and source attribution only. Chapter text is not redistributed.",
        verifiedByAdmin: false,
        declaredByUserId: input.contributorUserId ?? null,
        declaredAt: now,
      },
      sources: [
        {
          id: crypto.randomUUID(),
          adapterId: input.adapterId,
          adapterName: input.adapterName,
          sourceUrl: input.sourceUrl,
          canonicalUrl: normUrl,
          aliases: [],
          sourceNovelId: srcId,
          available: true,
          lastVerifiedAt: now,
          lastError: null,
        },
      ],
      chapterIndex: [],
      contributions: [],
      latestChapterNumber: 0,
      latestChapterTitle: null,
      totalIndexedChapters: 0,
      discoveryCount: 1,
      followCount: 0,
      ownerUserId: null,
      createdAt: now,
      updatedAt: now,
      lastVerifiedAt: now,
    };
    db.novels.unshift(record);
  }

  // Merge shared chapter index entries (metadata + hash ONLY — zero chapter text!)
  let newChaptersAdded = 0;
  if (input.chapters && input.chapters.length > 0) {
    const byUrl = new Map<string, SharedChapterIndexEntry>();
    for (const c of record.chapterIndex) {
      byUrl.set(normalizeUrlForIdentity(c.sourceUrl), c);
    }

    for (const ch of input.chapters) {
      const chNormUrl = normalizeUrlForIdentity(ch.url);
      const existingCh = byUrl.get(chNormUrl);
      if (existingCh) {
        existingCh.title = ch.title || existingCh.title;
        existingCh.lastVerifiedAt = now;
        existingCh.available = true;
        if (ch.fingerprint) existingCh.fingerprint = ch.fingerprint;
        if (typeof ch.wordCount === "number" && ch.wordCount > 0) {
          existingCh.wordCount = ch.wordCount;
        }
      } else {
        const entry: SharedChapterIndexEntry = {
          number: ch.number,
          index: ch.index,
          title: ch.title,
          sourceUrl: ch.url,
          adapterId: input.adapterId,
          canonicalKey: canonicalChapterKey(ch.number, ch.title),
          fingerprint: ch.fingerprint ?? null,
          wordCount: ch.wordCount ?? null,
          available: true,
          hasAuthorizedContent: false,
          discoveredAt: now,
          lastVerifiedAt: now,
        };
        record.chapterIndex.push(entry);
        byUrl.set(chNormUrl, entry);
        newChaptersAdded++;
      }
    }

    record.chapterIndex.sort((a, b) => a.number - b.number || a.index - b.index);
    record.totalIndexedChapters = record.chapterIndex.length;
    const latest = record.chapterIndex[record.chapterIndex.length - 1];
    if (latest) {
      record.latestChapterNumber = latest.number;
      record.latestChapterTitle = latest.title;
    }
  }

  if (input.contributorUserId) {
    record.contributions.push({
      id: crypto.randomUUID(),
      contributorUserId: input.contributorUserId,
      sourceUrl: input.sourceUrl,
      adapterId: input.adapterId,
      chaptersIndexed: input.chapters?.length ?? 0,
      timestamp: now,
    });
    if (record.contributions.length > 50) {
      record.contributions = record.contributions.slice(-50);
    }
  }

  return { record, isNew, matchedBy, newChaptersAdded };
}

export function registerExternalDiscovery(params: {
  sourceUrl: string;
  metadata: ExtractedMetadata;
  chapters?: DiscoveredChapter[];
  contributorUserId?: string;
}) {
  const isAuthPage = /\/auth\/login|type=needs_login|\/sign[-_]?in\b|\/login\b/i.test(params.sourceUrl);
  const cleanTitle = params.metadata.title?.trim() || "";
  const isEmptyUntitled =
    (!cleanTitle || cleanTitle === "Untitled Novel") &&
    !params.metadata.description?.trim() &&
    !(params.chapters && params.chapters.length > 0);
  if (isAuthPage || isEmptyUntitled) {
    return null;
  }

  const db = readCatalogDB();
  const res = upsertDiscoveryRecordInDB(db, {
    sourceUrl: params.sourceUrl,
    adapterId: params.metadata.adapterId,
    adapterName: params.metadata.adapterName,
    metadata: {
      title: params.metadata.title,
      author: params.metadata.author,
      description: params.metadata.description,
      coverUrl: params.metadata.coverUrl,
      genres: params.metadata.genres,
      status: params.metadata.status,
    },
    chapters: params.chapters?.map((c) => ({
      index: c.index,
      number: c.number,
      title: c.title,
      url: c.url,
    })),
    contributorUserId: params.contributorUserId,
  });

  // Record scan history
  db.scans.unshift({
    id: crypto.randomUUID(),
    novelId: res.record.id,
    sourceUrl: params.sourceUrl,
    adapterId: params.metadata.adapterId,
    adapterName: params.metadata.adapterName,
    chaptersFound: params.chapters?.length ?? 0,
    newChapters: res.newChaptersAdded,
    missingDetected: 0,
    status: "ok",
    error: null,
    scannedAt: new Date().toISOString(),
  });
  db.scans = db.scans.slice(0, 200);

  writeCatalogDB(db);
  return {
    record: toPublicSharedNovelView(res.record),
    isNew: res.isNew,
    matchedBy: res.matchedBy,
    newChaptersAdded: res.newChaptersAdded,
  };
}

export function updateSharedChapterFingerprints(
  sourceUrl: string,
  adapterId: string,
  chapters: { url: string; number: number; title: string; index: number; hash: string; wordCount: number }[]
): void {
  const db = readCatalogDB();
  const match = findCanonicalMatch(db, sourceUrl, adapterId);
  if (!match) return;
  const record = match.record;
  const now = new Date().toISOString();
  const byUrl = new Map(record.chapterIndex.map((c) => [normalizeUrlForIdentity(c.sourceUrl), c]));

  for (const ch of chapters) {
    const k = normalizeUrlForIdentity(ch.url);
    const existing = byUrl.get(k);
    if (existing) {
      existing.fingerprint = ch.hash || existing.fingerprint;
      existing.wordCount = ch.wordCount || existing.wordCount;
      existing.lastVerifiedAt = now;
      existing.available = true;
    } else {
      record.chapterIndex.push({
        number: ch.number,
        index: ch.index,
        title: ch.title,
        sourceUrl: ch.url,
        adapterId,
        canonicalKey: canonicalChapterKey(ch.number, ch.title),
        fingerprint: ch.hash || null,
        wordCount: ch.wordCount || null,
        available: true,
        hasAuthorizedContent: false,
        discoveredAt: now,
        lastVerifiedAt: now,
      });
    }
  }
  record.chapterIndex.sort((a, b) => a.number - b.number || a.index - b.index);
  record.totalIndexedChapters = record.chapterIndex.length;
  record.lastVerifiedAt = now;
  record.updatedAt = now;
  writeCatalogDB(db);
}

export function toPublicSharedNovelView(r: SharedNovelRecord): PublicSharedNovelView {
  const avail = getAvailabilityForKind(r.kind);
  const primary = r.sources[0] ?? null;
  return {
    id: r.id,
    slug: r.slug,
    kind: r.kind,
    badge: avail.badge,
    actionLabel: avail.actionLabel,
    readableOnNovara: avail.readableOnNovara,
    title: r.title,
    author: r.author,
    description: r.description,
    coverUrl: r.coverUrl,
    genres: r.genres,
    tags: r.tags,
    language: r.language,
    status: r.status,
    incompleteMetadata: r.incompleteMetadata,
    primarySourceName: primary?.adapterName ?? (r.kind === "original" ? "NOVARA Original" : null),
    primarySourceUrl: primary?.sourceUrl ?? null,
    sources: r.sources.map((s) => ({
      adapterId: s.adapterId,
      adapterName: s.adapterName,
      sourceUrl: s.sourceUrl,
      available: s.available,
      lastVerifiedAt: s.lastVerifiedAt,
    })),
    totalIndexedChapters: r.totalIndexedChapters,
    latestChapterNumber: r.latestChapterNumber,
    latestChapterTitle: r.latestChapterTitle,
    discoveryCount: r.discoveryCount,
    followCount: r.followCount,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    lastVerifiedAt: r.lastVerifiedAt,
  };
}
