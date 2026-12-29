"use client";

import Dexie, { type Table } from "dexie";

/**
 * Local Offline Archive Database (Dexie / IndexedDB).
 * Adapted and upgraded from WebScrapper's client/src/services/database.js.
 *
 * Connects archived novels directly to NOVARA's Library, Novel Detail,
 * Reader (/archived/[id]/chapter/[number]), and EPUB 3 Studio.
 */

export interface ArchivedNovel {
  id?: number;
  title: string;
  author: string;
  description: string;
  coverUrl: string;
  genres: string[];
  status: string;
  language: string;
  sourceUrl: string;
  adapterId: string;
  adapterName: string;
  chapterCount: number;
  wordCount: number;
  lastReadChapter?: number;
  bookmarked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArchivedChapter {
  id?: number;
  novelId: number;
  index: number;
  number: number;
  title: string;
  url: string;
  content: string;
  wordCount: number;
  hash: string;
  images?: string[];
  scrapedAt: string;
}

export interface ArchiveEPUBExport {
  id?: number;
  novelId: number;
  novelTitle: string;
  filename: string;
  chapterCount: number;
  sizeBytes: number;
  createdAt: string;
}

export interface ArchiveHistoryEntry {
  id?: number;
  novelId?: number;
  novelTitle?: string;
  action: "archived" | "updated" | "exported" | "deleted" | "imported" | "read";
  detail: string;
  timestamp: string;
}

class NovaraArchiveDB extends Dexie {
  novels!: Table<ArchivedNovel, number>;
  chapters!: Table<ArchivedChapter, number>;
  epubExports!: Table<ArchiveEPUBExport, number>;
  history!: Table<ArchiveHistoryEntry, number>;

  constructor() {
    super("NovaraArchiveDB");
    this.version(1).stores({
      novels: "++id, title, author, sourceUrl, adapterId, bookmarked, updatedAt, createdAt",
      chapters: "++id, novelId, [novelId+number], index, url, hash, scrapedAt",
      epubExports: "++id, novelId, filename, createdAt",
      history: "++id, novelId, action, timestamp",
    });
  }
}

export const archiveDB = new NovaraArchiveDB();

export async function upsertArchivedNovel(
  input: Omit<ArchivedNovel, "id" | "createdAt" | "updatedAt" | "chapterCount" | "wordCount">
): Promise<{ id: number; created: boolean }> {
  const existing = await archiveDB.novels
    .where("sourceUrl")
    .equals(input.sourceUrl)
    .first();

  const now = new Date().toISOString();
  if (existing && existing.id !== undefined) {
    await archiveDB.novels.update(existing.id, {
      ...input,
      updatedAt: now,
    });
    return { id: existing.id, created: false };
  }

  const id = await archiveDB.novels.add({
    ...input,
    chapterCount: 0,
    wordCount: 0,
    bookmarked: true,
    createdAt: now,
    updatedAt: now,
  });

  await archiveDB.history.add({
    novelId: id,
    novelTitle: input.title,
    action: "archived",
    detail: `Added from ${input.adapterName}`,
    timestamp: now,
  });

  return { id, created: true };
}

export async function saveArchivedChapters(
  novelId: number,
  chapters: Omit<ArchivedChapter, "id" | "novelId">[]
): Promise<{ added: number; skippedDuplicates: number }> {
  const existing = await archiveDB.chapters.where("novelId").equals(novelId).toArray();
  const urlSet = new Set(existing.map((c) => c.url));
  const hashSet = new Set(existing.map((c) => c.hash).filter(Boolean));

  const toAdd: ArchivedChapter[] = [];
  let skippedDuplicates = 0;

  for (const ch of chapters) {
    if (urlSet.has(ch.url) || (ch.hash && hashSet.has(ch.hash))) {
      skippedDuplicates++;
      continue;
    }
    urlSet.add(ch.url);
    if (ch.hash) hashSet.add(ch.hash);
    toAdd.push({ ...ch, novelId });
  }

  if (toAdd.length > 0) {
    await archiveDB.chapters.bulkAdd(toAdd);
  }

  const all = await archiveDB.chapters.where("novelId").equals(novelId).toArray();
  const totalWords = all.reduce((sum, c) => sum + (c.wordCount || 0), 0);
  const novel = await archiveDB.novels.get(novelId);
  await archiveDB.novels.update(novelId, {
    chapterCount: all.length,
    wordCount: totalWords,
    updatedAt: new Date().toISOString(),
  });

  if (toAdd.length > 0) {
    await archiveDB.history.add({
      novelId,
      novelTitle: novel?.title,
      action: "updated",
      detail: `Saved ${toAdd.length} chapter(s) (${skippedDuplicates} duplicate(s) skipped)`,
      timestamp: new Date().toISOString(),
    });
  }

  return { added: toAdd.length, skippedDuplicates };
}

export async function deleteArchivedNovel(novelId: number): Promise<void> {
  const novel = await archiveDB.novels.get(novelId);
  await archiveDB.transaction("rw", archiveDB.novels, archiveDB.chapters, archiveDB.history, async () => {
    await archiveDB.chapters.where("novelId").equals(novelId).delete();
    await archiveDB.novels.delete(novelId);
    await archiveDB.history.add({
      novelId,
      novelTitle: novel?.title,
      action: "deleted",
      detail: "Removed archived novel and local chapters",
      timestamp: new Date().toISOString(),
    });
  });
}

export async function getArchiveStats() {
  const [novels, chapters, exports, history] = await Promise.all([
    archiveDB.novels.toArray(),
    archiveDB.chapters.count(),
    archiveDB.epubExports.count(),
    archiveDB.history.count(),
  ]);
  const totalWords = novels.reduce((sum, n) => sum + (n.wordCount || 0), 0);
  return {
    novels: novels.length,
    chapters,
    exports,
    history,
    totalWords,
  };
}

export async function findDuplicateNovels(): Promise<ArchivedNovel[][]> {
  const novels = await archiveDB.novels.toArray();
  const byTitle = new Map<string, ArchivedNovel[]>();
  for (const n of novels) {
    const key = n.title.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!key) continue;
    const group = byTitle.get(key) ?? [];
    group.push(n);
    byTitle.set(key, group);
  }
  return Array.from(byTitle.values()).filter((g) => g.length > 1);
}

export async function exportArchiveBackup(): Promise<string> {
  const [novels, chapters, epubExports, history] = await Promise.all([
    archiveDB.novels.toArray(),
    archiveDB.chapters.toArray(),
    archiveDB.epubExports.toArray(),
    archiveDB.history.toArray(),
  ]);
  return JSON.stringify(
    {
      format: "novara-archive-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      novels,
      chapters,
      epubExports,
      history,
    },
    null,
    2
  );
}

export async function importArchiveBackup(jsonText: string): Promise<{ novels: number; chapters: number }> {
  const parsed = JSON.parse(jsonText) as {
    format?: string;
    novels?: ArchivedNovel[];
    chapters?: ArchivedChapter[];
  };
  if (parsed.format !== "novara-archive-backup" || !Array.isArray(parsed.novels)) {
    throw new Error("Invalid backup file — expected a Novara archive backup JSON.");
  }
  let importedNovels = 0;
  let importedChapters = 0;

  for (const n of parsed.novels) {
    const oldId = n.id;
    const { id } = await upsertArchivedNovel({
      title: n.title,
      author: n.author,
      description: n.description || "",
      coverUrl: n.coverUrl || "",
      genres: n.genres || [],
      status: n.status || "Unknown",
      language: n.language || "en",
      sourceUrl: n.sourceUrl,
      adapterId: n.adapterId || "generic",
      adapterName: n.adapterName || "Imported",
    });
    importedNovels++;

    const chs = (parsed.chapters || [])
      .filter((c) => c.novelId === oldId)
      .map((c) => {
        const copy: Partial<ArchivedChapter> = { ...c };
        delete copy.id;
        delete copy.novelId;
        return copy as Omit<ArchivedChapter, "id" | "novelId">;
      });

    if (chs.length > 0) {
      const res = await saveArchivedChapters(id, chs);
      importedChapters += res.added;
    }
  }

  return { novels: importedNovels, chapters: importedChapters };
}
