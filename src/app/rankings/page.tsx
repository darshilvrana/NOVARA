import type { Metadata } from "next";
import { RankingsClient } from "@/components/rankings/RankingsClient";

export const metadata: Metadata = {
  title: "Rankings — Novara",
  description: "Explore the highest-ranked, most-viewed, and most-bookmarked novels in Novara.",
};

export default function RankingsPage() {
  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          Archive Standings
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          Novel Rankings
        </h1>
        <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
          Sorted by cumulative archive metrics — popularity rank, total reads, reader rating, and bookmarks.
        </p>
      </div>
      <RankingsClient />
    </div>
  );
}
