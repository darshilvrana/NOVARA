"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Sparkles, Loader2, X, ArrowRight } from "lucide-react";
import { NOVELS } from "@/lib/data/novels";
import { cn } from "@/lib/utils";

export function SearchBar({
  variant = "nav",
  initialQuery = "",
  className,
}: {
  variant?: "nav" | "hero";
  initialQuery?: string;
  className?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return NOVELS.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q) ||
        n.synopsis.toLowerCase().includes(q) ||
        n.genres.some((g) => g.toLowerCase().includes(q)) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    ).slice(0, 6);
  }, [query]);

  useEffect(() => {
    if (!query.trim()) return;
    const t = setTimeout(() => setLoading(false), 180);
    return () => clearTimeout(t);
  }, [query]);

  function handleChange(value: string) {
    setQuery(value);
    setOpen(true);
    setLoading(Boolean(value.trim()));
  }

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function submit() {
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
      setOpen(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative w-full",
        variant === "hero" ? "max-w-xl" : "max-w-sm",
        className
      )}
    >
      <div
        className={cn(
          "relative flex items-center gap-2.5 border transition-all duration-200",
          variant === "hero"
            ? "glass-strong rounded-2xl px-4 py-3.5 shadow-[var(--shadow-depth)]"
            : "bg-surface-2/80 rounded-xl px-3.5 py-2",
          open
            ? "border-cyan/60 ring-2 ring-cyan/15"
            : "border-border-glass hover:border-border-glass-strong"
        )}
      >
        {loading ? (
          <Loader2 size={16} className="animate-spin text-cyan shrink-0" />
        ) : (
          <Search
            size={variant === "hero" ? 18 : 15}
            className="text-text-muted shrink-0"
          />
        )}
        <input
          type="search"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") setOpen(false);
          }}
          aria-label="Search novels"
          placeholder={
            variant === "hero"
              ? "Search title, author, genre, or trope…"
              : "Search novels…"
          }
          className="flex-1 min-w-0 bg-transparent outline-none text-sm text-text-primary placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setOpen(false);
            }}
            aria-label="Clear search"
            className="p-0.5 rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
        {variant === "hero" && (
          <button
            type="button"
            onClick={submit}
            className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-cyan bg-cyan/10 hover:bg-cyan/20 border border-cyan/30 rounded-lg px-2.5 py-1.5 shrink-0 transition-colors cursor-pointer"
          >
            <Sparkles size={11} /> Search
          </button>
        )}
      </div>

      {open && query.trim() && (
        <div className="absolute z-50 left-0 right-0 mt-2 rounded-2xl glass-strong border border-border-glass-strong shadow-[var(--shadow-depth)] overflow-hidden">
          {results.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-text-muted">
              No matches for &ldquo;{query}&rdquo;. Try an author name, genre, or tag like &ldquo;regression&rdquo;.
            </div>
          ) : (
            <ul className="divide-y divide-border-glass/60">
              {results.map((n) => (
                <li key={n.id}>
                  <Link
                    href={`/novel/${n.slug}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2 transition-colors"
                  >
                    <span
                      className="h-11 w-8 rounded-md shrink-0 shadow-sm"
                      style={{
                        background: `linear-gradient(155deg, ${n.coverGradient[0]}, ${n.coverGradient[1]})`,
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-text-primary truncate">
                        {n.title}
                      </span>
                      <span className="block text-xs text-text-muted truncate mt-0.5">
                        {n.author} · {n.genres[0]} · {n.chapterCount} ch.
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={submit}
                  className="w-full flex items-center justify-between px-4 py-3 text-xs font-mono uppercase tracking-wider text-cyan hover:bg-surface-2 transition-colors cursor-pointer"
                >
                  <span>See all results for &ldquo;{query}&rdquo;</span>
                  <ArrowRight size={13} />
                </button>
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
