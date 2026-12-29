"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  FileDown,
  RefreshCw,
  Search,
  Trash2,
  Play,
  AlertTriangle,
} from "lucide-react";
import {
  archiveDB,
  deleteArchivedNovel,
  type ArchivedChapter,
  type ArchivedNovel,
} from "@/lib/archive/db";
import { archiveAPI } from "@/lib/archive/api-client";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCompact, timeAgo } from "@/lib/utils";

export default function ArchivedNovelPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const novelId = Number(params.id);

  const [novel, setNovel] = useState<ArchivedNovel | null>(null);
  const [chapters, setChapters] = useState<ArchivedChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [desc, setDesc] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      archiveDB.novels.get(novelId),
      archiveDB.chapters.where("novelId").equals(novelId).sortBy("index"),
    ]).then(([n, chs]) => {
      if (!active) return;
      setNovel(n ?? null);
      setChapters(chs);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [novelId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chapters.filter(
      (c) => !q || c.title.toLowerCase().includes(q) || String(c.number).includes(q)
    );
    return [...list].sort((a, b) => (desc ? b.number - a.number : a.number - b.number));
  }, [chapters, query, desc]);

  const handleSync = async () => {
    if (!novel) return;
    setSyncing(true);
    setSyncMsg(null);
    try {
      const discovery = await archiveAPI.discoverChapters(novel.sourceUrl);
      const existingUrls = new Set(chapters.map((c) => c.url));
      const newOnes = discovery.chapters.filter((c) => !existingUrls.has(c.url));
      if (newOnes.length === 0) {
        setSyncMsg(`Up to date — all ${discovery.total} discovered chapters are already archived.`);
        return;
      }
      await archiveAPI.createJob({
        sourceUrl: novel.sourceUrl,
        novelInfo: {
          title: novel.title,
          author: novel.author,
          coverUrl: novel.coverUrl,
          description: novel.description,
          genres: novel.genres,
          status: novel.status,
        },
        chapters: newOnes.slice(0, 100),
        options: {
          incremental: true,
          existingUrls: Array.from(existingUrls),
          existingHashes: chapters.map((c) => c.hash).filter(Boolean),
        },
      });
      setSyncMsg(
        `Queued ${Math.min(newOnes.length, 100)} new chapter(s) in the Archiver. Return to the homepage queue to save them when complete.`
      );
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : "Failed to check for updates.");
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async () => {
    if (!novel?.id) return;
    await deleteArchivedNovel(novel.id);
    router.push("/library");
  };

  if (loading) {
    return (
      <div className="container-archive py-14 text-sm text-text-muted">
        Loading archived novel…
      </div>
    );
  }

  if (!novel) {
    return (
      <div className="container-archive py-14">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="Archived novel not found"
          description="This novel may have been removed from your browser's IndexedDB archive."
          action={
            <Link href="/library">
              <Button variant="outline">Back to Library</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const startChapter = novel.lastReadChapter
    ? chapters.find((c) => c.number === novel.lastReadChapter) || chapters[0]
    : chapters[0];

  return (
    <div className="w-full">
      <section
        className="border-b border-border-glass archive-grid-bg"
        style={{ background: "var(--grad-hero)" }}
      >
        <div className="container-archive py-10 sm:py-14 space-y-6">
          <Link
            href="/library"
            className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan transition-colors"
          >
            <ArrowLeft size={13} /> Archive Library
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-8 items-start">
            <div className="mx-auto md:mx-0 w-44 md:w-full aspect-[3/4.15] rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-br from-arcane/35 to-cyan/25 grid place-items-center shadow-[var(--shadow-depth)]">
              {novel.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={novel.coverUrl} alt={novel.title} className="h-full w-full object-cover" />
              ) : (
                <BookOpen size={40} className="text-cyan" />
              )}
            </div>

            <div className="space-y-4 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="cyan">{novel.adapterName}</Badge>
                <Badge tone="success">Offline Ready</Badge>
                {novel.genres.slice(0, 4).map((g) => (
                  <Badge key={g} tone="arcane">{g}</Badge>
                ))}
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary leading-tight">
                {novel.title}
              </h1>
              <p className="text-sm text-text-secondary">
                by <strong className="text-text-primary">{novel.author}</strong> · {novel.chapterCount} chapters · {formatCompact(novel.wordCount)} words
              </p>
              {novel.description && (
                <p className="text-sm sm:text-base text-text-secondary max-w-3xl leading-relaxed">
                  {novel.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {startChapter && (
                  <Link href={`/archived/${novel.id}/chapter/${startChapter.number}`}>
                    <Button size="lg">
                      <Play size={16} />
                      {novel.lastReadChapter ? `Continue — Ch. ${startChapter.number}` : `Read — Ch. ${startChapter.number}`}
                    </Button>
                  </Link>
                )}
                <Button size="lg" variant="glass" disabled={syncing} onClick={handleSync}>
                  <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
                  {syncing ? "Checking…" : "Sync Updates"}
                </Button>
                <Link href={`/epub?novelId=${novel.id}`}>
                  <Button size="lg" variant="outline">
                    <FileDown size={15} /> Export EPUB 3
                  </Button>
                </Link>
                <Button size="lg" variant="danger" onClick={handleDelete}>
                  <Trash2 size={15} /> Delete
                </Button>
              </div>

              {syncMsg && (
                <p className="text-xs font-mono text-cyan pt-1">{syncMsg}</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="container-archive py-12 space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-text-primary">
            Archived Chapters ({chapters.length})
          </h2>
          <span className="text-xs font-mono text-text-muted">
            Updated {timeAgo(novel.updatedAt)}
          </span>
        </div>

        <div className="panel overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row gap-3 border-b border-border-glass bg-surface-2/50">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search archived chapters…"
                className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-9 pr-3 text-sm text-text-primary outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setDesc((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-bg border border-border-glass text-xs font-mono uppercase text-text-secondary hover:text-cyan cursor-pointer"
            >
              <ArrowUpDown size={13} /> {desc ? "Newest first" : "Oldest first"}
            </button>
          </div>
          <div className="divide-y divide-border-glass/60 max-h-[540px] overflow-y-auto">
            {filtered.map((ch) => (
              <Link
                key={ch.id}
                href={`/archived/${novel.id}/chapter/${ch.number}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-surface-2/70 transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary group-hover:text-cyan truncate">
                    <span className="font-mono text-text-muted mr-2">Ch. {ch.number}</span>
                    {ch.title}
                  </p>
                  <p className="text-xs font-mono text-text-muted mt-0.5">
                    {ch.wordCount.toLocaleString()} words · {timeAgo(ch.scrapedAt)}
                  </p>
                </div>
                {novel.lastReadChapter === ch.number && (
                  <Badge tone="cyan">Last Read</Badge>
                )}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
