"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Lock, ArrowUpDown } from "lucide-react";
import { Chapter } from "@/types/novel";
import { timeAgo } from "@/lib/utils";

export function ChapterList({
  slug,
  chapters,
}: {
  slug: string;
  chapters: Chapter[];
}) {
  const [query, setQuery] = useState("");
  const [desc, setDesc] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chapters.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        String(c.number).includes(q)
    );
    return [...list].sort((a, b) => (desc ? b.number - a.number : a.number - b.number));
  }, [chapters, query, desc]);

  return (
    <div className="panel">
      <div className="p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-border-glass bg-surface-2/50">
        <div className="relative flex-1 min-w-0">
          <Search
            size={14}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter chapters by number or title…"
            className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted outline-none transition-colors"
          />
        </div>
        <button
          type="button"
          onClick={() => setDesc((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 h-10 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan px-3.5 rounded-xl bg-bg border border-border-glass hover:border-cyan/40 shrink-0 cursor-pointer transition-colors"
        >
          <ArrowUpDown size={13} /> {desc ? "Newest first" : "Oldest first"}
        </button>
      </div>

      <div className="max-h-[460px] overflow-y-auto divide-y divide-border-glass/70">
        {filtered.map((c) => (
          <Link
            key={c.id}
            href={`/novel/${slug}/chapter/${c.number}`}
            className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-surface-2/70 transition-colors group"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text-primary truncate group-hover:text-cyan transition-colors">
                <span className="font-mono text-text-muted mr-2">Ch. {c.number}</span>
                {c.title}
              </p>
              <p className="text-xs text-text-muted mt-0.5 font-mono">
                {timeAgo(c.releasedAt)} · {c.words.toLocaleString()} words
              </p>
            </div>
            {c.isPremium && (
              <span
                title="Premium chapter"
                className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-gold bg-gold/10 border border-gold/25 rounded-full px-2 py-0.5 shrink-0"
              >
                <Lock size={10} /> Early
              </span>
            )}
          </Link>
        ))}
        {filtered.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-text-muted">
            No chapters match &ldquo;{query}&rdquo;.
          </p>
        )}
      </div>
    </div>
  );
}
