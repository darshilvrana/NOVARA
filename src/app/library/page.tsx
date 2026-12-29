"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  BookMarked,
  BookOpen,
  Download,
  FileDown,
  Grid2X2,
  Heart,
  List,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { NOVELS, getNovelBySlug } from "@/lib/data/novels";
import {
  archiveDB,
  deleteArchivedNovel,
  exportArchiveBackup,
  getArchiveStats,
  importArchiveBackup,
  type ArchivedNovel,
} from "@/lib/archive/db";
import type { LibraryCategory, LibraryEntry } from "@/lib/account/types";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { cn, formatCompact, timeAgo } from "@/lib/utils";

const CATEGORIES: { id: "all" | "favorites" | LibraryCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "reading", label: "Reading" },
  { id: "plan_to_read", label: "Plan to Read" },
  { id: "completed", label: "Completed" },
  { id: "on_hold", label: "On Hold" },
  { id: "dropped", label: "Dropped" },
  { id: "favorites", label: "Favorites" },
];

export default function LibraryPage() {
  const { user, hydrated } = useAccountStore();
  const [mode, setMode] = useState<"personal" | "offline">("personal");
  const [category, setCategory] = useState<"all" | "favorites" | LibraryCategory>("all");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [offlineNovels, setOfflineNovels] = useState<ArchivedNovel[]>([]);
  const [offlineStats, setOfflineStats] = useState({ novels: 0, chapters: 0, exports: 0, history: 0, totalWords: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const [quickAddSlug, setQuickAddSlug] = useState(NOVELS[0]?.slug || "");

  useEffect(() => {
    let active = true;
    Promise.all([
      archiveDB.novels.orderBy("updatedAt").reverse().toArray(),
      getArchiveStats(),
    ]).then(([list, st]) => {
      if (!active) return;
      setOfflineNovels(list);
      setOfflineStats(st);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/account/library")
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((d: { entries: LibraryEntry[] }) => {
        if (active) setEntries(d.entries);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function upsertEntry(payload: {
    novelSlug: string;
    category?: LibraryCategory;
    favorite?: boolean;
    notes?: string;
    priority?: "low" | "normal" | "high";
  }) {
    const res = await fetch("/api/account/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const d = (await res.json()) as { entry: LibraryEntry };
      setEntries((prev) => {
        const exists = prev.some((e) => e.id === d.entry.id);
        return exists
          ? prev.map((e) => (e.id === d.entry.id ? d.entry : e))
          : [d.entry, ...prev];
      });
      setNotice("Library updated.");
    }
  }

  async function removeEntry(slug: string) {
    const res = await fetch(`/api/account/library?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
    if (res.ok) {
      setEntries((prev) => prev.filter((e) => e.novelSlug !== slug));
    }
  }

  const filteredEntries = entries.filter((e) => {
    if (category === "favorites" && !e.favorite) return false;
    if (category !== "all" && category !== "favorites" && e.category !== category) return false;
    const novel = getNovelBySlug(e.novelSlug);
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.novelSlug.includes(q) ||
      (novel?.title.toLowerCase().includes(q) ?? false) ||
      (novel?.author.toLowerCase().includes(q) ?? false)
    );
  });

  const handleBackup = async () => {
    const json = await exportArchiveBackup();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `novara-archive-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setNotice("Offline archive backup JSON exported.");
  };

  const handleRestore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importArchiveBackup(text);
      setNotice(`Restored ${res.novels} novel(s) and ${res.chapters} chapter(s).`);
      const [list, st] = await Promise.all([
        archiveDB.novels.orderBy("updatedAt").reverse().toArray(),
        getArchiveStats(),
      ]);
      setOfflineNovels(list);
      setOfflineStats(st);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to restore backup.");
    }
  };

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
            Reading &amp; Archive Hub
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
            My Library
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mt-2">
            Manage your reading lists, favorites, personal notes, and offline archived novels in one place.
          </p>
        </div>

        <div className="inline-flex gap-1 p-1 rounded-2xl panel">
          <button
            type="button"
            onClick={() => setMode("personal")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium cursor-pointer transition-colors",
              mode === "personal" ? "bg-surface-2 text-cyan" : "text-text-secondary hover:text-text-primary"
            )}
          >
            <BookMarked size={15} /> Reading Lists
          </button>
          <button
            type="button"
            onClick={() => setMode("offline")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium cursor-pointer transition-colors",
              mode === "offline" ? "bg-surface-2 text-cyan" : "text-text-secondary hover:text-text-primary"
            )}
          >
            <Archive size={15} /> Offline Archive ({offlineNovels.length})
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-cyan/10 border border-cyan/30 px-4 py-3 text-sm flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-mono text-cyan cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {mode === "personal" ? (
        !hydrated ? (
          <div className="text-sm text-text-muted">Loading…</div>
        ) : !user ? (
          <AuthRequiredCard
            title="Your Personal Reading Lists"
            description="Sign in to track Currently Reading, Plan to Read, Completed, Favorites, personal notes, and priority."
          />
        ) : (
          <div className="space-y-6">
            {/* Quick Add */}
            <div className="panel p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <Select
                ariaLabel="Select novel to add"
                searchable
                value={quickAddSlug}
                onChange={setQuickAddSlug}
                options={NOVELS.map((n) => ({ value: n.slug, label: n.title, description: n.author }))}
                className="flex-1"
              />
              <Button size="sm" onClick={() => upsertEntry({ novelSlug: quickAddSlug, category: "reading" })}>
                + Add to Reading
              </Button>
            </div>

            {/* Category Tabs + View Switch */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors",
                      category === c.id
                        ? "bg-cyan/15 border-cyan/50 text-cyan"
                        : "bg-surface-1 border-border-glass text-text-secondary hover:text-text-primary"
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 md:w-56">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter…"
                    className="w-full h-9 bg-surface-1 border border-border-glass rounded-xl pl-8 pr-3 text-xs text-text-primary outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setView(view === "grid" ? "list" : "grid")}
                  aria-label="Toggle layout view"
                  className="h-9 w-9 rounded-xl glass grid place-items-center text-text-secondary hover:text-cyan cursor-pointer"
                >
                  {view === "grid" ? <List size={15} /> : <Grid2X2 size={15} />}
                </button>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <EmptyState
                icon={BookMarked}
                tone="cyan"
                title="No novels in this list yet"
                description="Add a novel above or bookmark one from any novel detail page."
              />
            ) : (
              <div className={view === "grid" ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" : "panel divide-y divide-border-glass"}>
                {filteredEntries.map((entry) => {
                  const novel = getNovelBySlug(entry.novelSlug);
                  const [from, to] = novel?.coverGradient ?? ["#7c3aed", "#22d3ee"];
                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        view === "grid" ? "panel p-5 space-y-4" : "p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                      )}
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <Link
                          href={`/novel/${entry.novelSlug}`}
                          className="h-20 w-14 rounded-xl shrink-0 border border-white/10"
                          style={{ background: `linear-gradient(155deg, ${from}, ${to})` }}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <Link
                            href={`/novel/${entry.novelSlug}`}
                            className="font-display text-base font-semibold text-text-primary hover:text-cyan truncate block"
                          >
                            {novel?.title ?? entry.novelSlug}
                          </Link>
                          <p className="text-xs text-text-muted truncate">
                            {novel?.author ?? "Archived"} · Ch. {entry.progressChapter}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Select
                              size="sm"
                              ariaLabel="Reading status"
                              value={entry.category}
                              onChange={(val) =>
                                upsertEntry({
                                  novelSlug: entry.novelSlug,
                                  category: val as LibraryCategory,
                                })
                              }
                              options={[
                                { value: "reading", label: "Reading" },
                                { value: "plan_to_read", label: "Plan to Read" },
                                { value: "completed", label: "Completed" },
                                { value: "on_hold", label: "On Hold" },
                                { value: "dropped", label: "Dropped" },
                                { value: "archived", label: "Archived" },
                              ]}
                              className="w-[132px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                upsertEntry({ novelSlug: entry.novelSlug, favorite: !entry.favorite })
                              }
                              aria-label="Toggle favorite"
                              className="p-1.5 rounded-lg bg-bg border border-border-glass cursor-pointer"
                            >
                              <Heart
                                size={12}
                                className={entry.favorite ? "fill-ember text-ember" : "text-text-muted"}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeEntry(entry.novelSlug)}
                              aria-label="Remove from library"
                              className="p-1.5 rounded-lg bg-danger/10 border border-danger/25 text-danger cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : (
        /* OFFLINE INDEXEDDB ARCHIVE TAB */
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Archived Novels", value: offlineStats.novels },
              { label: "Stored Chapters", value: offlineStats.chapters },
              { label: "Total Words", value: formatCompact(offlineStats.totalWords) },
              { label: "EPUB Exports", value: offlineStats.exports },
            ].map((s) => (
              <div key={s.label} className="panel p-5">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted">{s.label}</p>
                <p className="font-display text-3xl font-semibold text-text-primary mt-1 tabular-nums">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button size="sm" variant="outline" onClick={handleBackup} disabled={offlineNovels.length === 0}>
              <Download size={14} /> Backup JSON
            </Button>
            <label className="cursor-pointer">
              <input type="file" accept=".json" className="hidden" onChange={(e) => handleRestore(e.target.files?.[0])} />
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg glass">
                <Upload size={14} /> Restore Backup
              </span>
            </label>
            <Link href="/epub">
              <Button size="sm"><FileDown size={14} /> EPUB 3 Studio</Button>
            </Link>
          </div>

          {offlineNovels.length === 0 ? (
            <EmptyState
              icon={Archive}
              tone="cyan"
              title="No offline archived novels yet"
              description="Use the Universal Novel Archiver on the homepage to store chapters offline for reading and EPUB 3 export."
              action={<Link href="/#archiver"><Button>Open Archiver</Button></Link>}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {offlineNovels.map((n) => (
                <div key={n.id} className="panel p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Badge tone="cyan">{n.adapterName}</Badge>
                      <h3 className="font-display text-lg font-semibold text-text-primary truncate">{n.title}</h3>
                      <p className="text-xs text-text-secondary truncate">{n.author}</p>
                      <p className="text-[11px] font-mono text-text-muted">
                        {n.chapterCount} ch · {formatCompact(n.wordCount)} words · {timeAgo(n.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link href={`/archived/${n.id}`} className="flex-1">
                      <Button size="sm" className="w-full"><BookOpen size={13} /> Open &amp; Read</Button>
                    </Link>
                    <Link href={`/epub?novelId=${n.id}`}>
                      <Button size="sm" variant="glass"><FileDown size={13} /> EPUB</Button>
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        if (n.id === undefined) return;
                        await deleteArchivedNovel(n.id);
                        setOfflineNovels((prev) => prev.filter((x) => x.id !== n.id));
                      }}
                      className="p-2 rounded-lg bg-danger/10 border border-danger/25 text-danger cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
