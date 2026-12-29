import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { NOVELS } from "@/lib/data/novels";
import { NovelCard } from "@/components/home/NovelCard";
import { SearchBar } from "@/components/layout/SearchBar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = {
  title: "Search — Novara",
  description: "Search novels by title, author, genre, synopsis, or tags.",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const ql = query.toLowerCase();

  const matches = query
    ? NOVELS.filter(
        (n) =>
          n.title.toLowerCase().includes(ql) ||
          n.author.toLowerCase().includes(ql) ||
          n.synopsis.toLowerCase().includes(ql) ||
          n.genres.some((g) => g.toLowerCase().includes(ql)) ||
          n.tags.some((t) => t.toLowerCase().includes(ql))
      )
    : NOVELS;

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="space-y-4 max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          Archive Search
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          {query ? `Results for “${query}”` : "Search the Archive"}
        </h1>
        <SearchBar variant="hero" initialQuery={query} />
        <p className="text-sm text-text-secondary">
          {matches.length} {matches.length === 1 ? "novel" : "novels"} found
        </p>
      </div>

      {matches.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matches found"
          description={`Nothing in the catalog matched "${query}". Try searching a genre like "Fantasy" or a tag like "Regression".`}
          action={
            <Link href="/browse">
              <Button variant="outline">Browse all novels</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {matches.map((n) => (
            <NovelCard key={n.id} novel={n} />
          ))}
        </div>
      )}
    </div>
  );
}
