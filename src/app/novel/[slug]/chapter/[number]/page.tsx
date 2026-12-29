import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NOVELS, getNovelBySlug } from "@/lib/data/novels";
import { chapterParagraphs } from "@/lib/data/chapter-content";
import { ReaderView } from "@/components/reader/ReaderView";

export function generateStaticParams() {
  return NOVELS.flatMap((n) =>
    n.chapters.slice(0, 20).map((c) => ({ slug: n.slug, number: String(c.number) }))
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; number: string }>;
}): Promise<Metadata> {
  const { slug, number } = await params;
  const novel = getNovelBySlug(slug);
  if (!novel) return {};
  return { title: `${novel.title} — Chapter ${number} — Novara` };
}

export default async function ChapterPage({
  params,
}: {
  params: Promise<{ slug: string; number: string }>;
}) {
  const { slug, number } = await params;
  const novel = getNovelBySlug(slug);
  if (!novel) notFound();

  const chapterNumber = Number(number);
  const chapter = novel.chapters.find((c) => c.number === chapterNumber);
  if (!chapter) notFound();

  const novelSeed = novel.slug.length + novel.title.length;
  const paragraphs = chapterParagraphs(novelSeed, chapterNumber);

  return <ReaderView novel={novel} chapterNumber={chapterNumber} paragraphs={paragraphs} />;
}
