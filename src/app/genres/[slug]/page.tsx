import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ALL_GENRES, NOVELS } from "@/lib/data/novels";
import { NovelCard } from "@/components/home/NovelCard";

export function generateStaticParams() {
  return ALL_GENRES.map((g) => ({ slug: g.toLowerCase() }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug).toLowerCase();
  const genre = ALL_GENRES.find((g) => g.toLowerCase() === decoded);
  if (!genre) return {};
  return { title: `${genre} novels — Novara` };
}

export default async function GenreDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug).toLowerCase();
  const genre = ALL_GENRES.find((g) => g.toLowerCase() === decoded);
  if (!genre) notFound();

  const matching = NOVELS.filter((n) => n.genres.includes(genre));

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div>
        <Link
          href="/genres"
          className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan mb-4 transition-colors"
        >
          <ArrowLeft size={13} /> All genres
        </Link>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          {genre}
        </h1>
        <p className="text-sm text-text-secondary mt-2">
          {matching.length} {matching.length === 1 ? "novel" : "novels"} in the archive.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
        {matching.map((n) => (
          <NovelCard key={n.id} novel={n} />
        ))}
      </div>
    </div>
  );
}
