"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, SlidersHorizontal, Search, BookX, X } from "lucide-react";
import { NOVELS } from "@/lib/data/novels";
import { Novel } from "@/types/novel";
import { NovelCard } from "@/components/home/NovelCard";
import { FilterPanel, FilterState, DEFAULT_FILTERS } from "./FilterPanel";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";

const SORTS = [
  { value: "popularity", label: "Popularity" },
  { value: "rating", label: "Highest Rated" },
  { value: "new", label: "Newest" },
  { value: "chapters", label: "Most Chapters" },
  { value: "updated", label: "Recently Updated" },
];

const PAGE_SIZE = 12;

function applyFilters(novels: Novel[], f: FilterState): Novel[] {
  const q = f.query.trim().toLowerCase();
  let result = novels.filter((n) => {
    if (
      q &&
      !(
        n.title.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q) ||
        n.synopsis.toLowerCase().includes(q) ||
        n.genres.some((g) => g.toLowerCase().includes(q)) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      )
    ) {
      return false;
    }
    if (f.genres.length && !f.genres.some((g) => n.genres.includes(g))) return false;
    if (f.tags.length && !f.tags.some((t) => n.tags.includes(t))) return false;
    if (f.status.length && !f.status.includes(n.status)) return false;
    if (f.language.length && !f.language.includes(n.originLanguage)) return false;
    if (n.rating < f.minRating) return false;
    return true;
  });

  switch (f.sort) {
    case "rating":
      result = [...result].sort((a, b) => b.rating - a.rating);
      break;
    case "new":
      result = [...result].sort((a, b) => b.year - a.year);
      break;
    case "chapters":
      result = [...result].sort((a, b) => b.chapterCount - a.chapterCount);
      break;
    case "updated":
      result = [...result].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      break;
    default:
      result = [...result].sort((a, b) => a.popularityRank - b.popularityRank);
  }
  return result;
}

export function BrowseClient() {
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => applyFilters(NOVELS, filters), [filters]);

  function updateFilters(next: FilterState) {
    setFilters(next);
    setVisible(PAGE_SIZE);
  }

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisible((v) => Math.min(v + PAGE_SIZE, filtered.length));
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [filtered.length]);

  const shown = filtered.slice(0, visible);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-8 items-start">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block">
        <FilterPanel filters={filters} onChange={updateFilters} />
      </aside>

      {/* Main Results Column */}
      <div className="min-w-0 space-y-6">
        {/* Search + Sort Toolbar */}
        <div className="panel p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              type="search"
              value={filters.query}
              onChange={(e) => updateFilters({ ...filters, query: e.target.value })}
              placeholder="Search title, author, genre, or tag…"
              className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-10 pr-8 text-sm text-text-primary placeholder:text-text-muted outline-none transition-colors [&::-webkit-search-cancel-button]:hidden"
            />
            {filters.query && (
              <button
                type="button"
                onClick={() => updateFilters({ ...filters, query: "" })}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              variant="glass"
              size="sm"
              className="lg:hidden h-10"
              onClick={() => setMobileFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={14} /> Filters
            </Button>

            <Select
              ariaLabel="Sort novels"
              labelPrefix="Sort"
              value={filters.sort}
              onChange={(val) => updateFilters({ ...filters, sort: val })}
              options={SORTS}
              menuAlign="right"
              className="w-full sm:w-[220px]"
            />
          </div>
        </div>

        {/* Mobile Filters Accordion */}
        <AnimatePresence>
          {mobileFiltersOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="lg:hidden overflow-hidden"
            >
              <FilterPanel filters={filters} onChange={updateFilters} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Results Count */}
        <div className="flex items-center justify-between text-sm text-text-secondary">
          <p>
            Showing <strong className="text-text-primary">{shown.length}</strong> of{" "}
            <strong className="text-text-primary">{filtered.length}</strong> novels
          </p>
        </div>

        {/* Grid / Empty */}
        {shown.length === 0 ? (
          <EmptyState
            icon={BookX}
            title="No novels match your filters"
            description="Try removing one or more filters or broadening your search query."
            action={
              <Button variant="outline" onClick={() => updateFilters(DEFAULT_FILTERS)}>
                Reset all filters
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {shown.map((n) => (
              <NovelCard key={n.id} novel={n} />
            ))}
          </div>
        )}

        {visible < filtered.length && (
          <div
            ref={sentinel}
            className="flex items-center justify-center py-8 text-text-muted gap-2 text-sm"
          >
            <Loader2 size={16} className="animate-spin text-cyan" /> Loading more novels…
          </div>
        )}
      </div>
    </div>
  );
}
