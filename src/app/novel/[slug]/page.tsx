import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NOVELS, getNovelBySlug, recommendedFor } from "@/lib/data/novels";
import { NovelHero } from "@/components/novel/NovelHero";
import { ChapterList } from "@/components/novel/ChapterList";
import { ReviewSection } from "@/components/novel/ReviewSection";
import { Shelf } from "@/components/home/Shelf";
import { timeAgo } from "@/lib/utils";

export function generateStaticParams() {
  return NOVELS.map((n) => ({ slug: n.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const novel = getNovelBySlug(slug);
  if (!novel) return {};
  return {
    title: `${novel.title} — Novara`,
    description: novel.synopsis,
  };
}

export default async function NovelPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const novel = getNovelBySlug(slug);
  if (!novel) notFound();

  const recommended = recommendedFor(novel);

  return (
    <div className="w-full">
      <NovelHero novel={novel} />

      <div className="container-archive py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-8 lg:gap-10 items-start">
        <div className="space-y-10 min-w-0">
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-text-primary">
                Chapters{" "}
                <span className="text-text-muted font-mono text-base font-normal">
                  ({novel.chapterCount})
                </span>
              </h2>
              <span className="text-xs font-mono text-text-muted">
                Updated {timeAgo(novel.updatedAt)}
              </span>
            </div>
            <ChapterList slug={novel.slug} chapters={novel.chapters} />
          </section>

          <ReviewSection novel={novel} />
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24">
          <div className="panel p-6 space-y-5">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan border-b border-border-glass pb-3">
              Archive Details
            </h3>
            <dl className="space-y-3.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Status</dt>
                <dd className="capitalize font-medium text-text-primary">{novel.status}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Origin language</dt>
                <dd className="font-medium text-text-primary">{novel.originLanguage}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Language</dt>
                <dd className="font-medium text-text-primary">{novel.language}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">First release</dt>
                <dd className="font-medium text-text-primary font-mono">{novel.year}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Total chapters</dt>
                <dd className="font-medium text-text-primary font-mono">{novel.chapterCount}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Latest update</dt>
                <dd className="font-medium text-text-primary">{timeAgo(novel.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-text-muted">Popularity rank</dt>
                <dd className="font-medium text-cyan font-mono">#{novel.popularityRank}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      {recommended.length > 0 && (
        <div className="container-archive pb-16">
          <Shelf
            eyebrow="Because you're reading this"
            title="Similar Novels"
            novels={recommended}
            href="/browse"
            hrefLabel="Browse all"
          />
        </div>
      )}
    </div>
  );
}
