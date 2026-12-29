import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ExternalLink, ShieldCheck, ArrowLeft } from "lucide-react";
import {
  novels,
  novelSources,
  publishedChapters,
  sharedChapterIndex,
} from "@novara/database/serverless";
import { readCatalogDB } from "@/lib/catalog/store";
import { readPublishingDB } from "@/lib/publishing/store";
import { Button } from "@/components/ui/Button";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

export default async function CatalogChapterPage({
  params,
}: {
  params: Promise<{ slug: string; number: string }>;
}) {
  const { slug, number } = await params;
  const chNum = Number(number);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.slug, slug)).limit(1);
    if (!novel) notFound();

    if (novel.kind === "external_discovery") {
      const [ch] = await db
        .select()
        .from(sharedChapterIndex)
        .where(and(eq(sharedChapterIndex.novelId, novel.id), eq(sharedChapterIndex.chapterNumber, chNum)))
        .limit(1);
      const [src] = await db.select().from(novelSources).where(eq(novelSources.novelId, novel.id)).limit(1);
      const targetUrl = ch?.sourceUrl || src?.sourceUrl || "#";

      return (
        <div className="min-h-screen bg-bg text-text-primary grid place-items-center p-6">
          <div className="panel p-8 max-w-lg text-center space-y-4">
            <ShieldCheck size={32} className="text-cyan mx-auto" />
            <h1 className="font-display text-2xl font-semibold">Read at Original Source</h1>
            <p className="text-sm text-text-secondary leading-relaxed">
              <strong>{novel.title}</strong> is indexed as an external discovery listing. NOVARA does not redistribute unlicensed chapter text.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <a href={targetUrl} target="_blank" rel="noopener noreferrer">
                <Button><ExternalLink size={15} /> Open Original Source</Button>
              </a>
              <Link href={`/catalog/${novel.slug}`}>
                <Button variant="outline"><ArrowLeft size={15} /> Back to Listing</Button>
              </Link>
            </div>
          </div>
        </div>
      );
    }

    const ordered = await db
      .select()
      .from(publishedChapters)
      .where(and(eq(publishedChapters.novelId, novel.id), eq(publishedChapters.status, "published")))
      .orderBy(asc(publishedChapters.number));
    const idx = ordered.findIndex((c) => c.number === chNum);
    const chapter = idx >= 0 ? ordered[idx] : null;
    if (!chapter) notFound();
    const prev = idx > 0 ? ordered[idx - 1] : null;
    const next = idx < ordered.length - 1 ? ordered[idx + 1] : null;

    return (
      <div className="min-h-screen bg-bg text-text-primary">
        <header className="sticky top-0 z-40 h-14 px-4 sm:px-6 border-b border-border-glass glass-strong flex items-center justify-between gap-3">
          <Link href={`/catalog/${novel.slug}`} className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-cyan">
            <ArrowLeft size={15} /> Back
          </Link>
          <div className="min-w-0 text-center">
            <p className="text-sm font-medium truncate">{novel.title}</p>
            <p className="text-[11px] font-mono text-text-muted">Ch. {chapter.number} · {chapter.title}</p>
          </div>
          <span className="text-[11px] font-mono text-cyan">{chapter.wordCount} w</span>
        </header>

        <article className="mx-auto max-w-[680px] px-5 sm:px-8 py-14 font-serif text-[19px] leading-[1.85] space-y-6">
          <div className="text-center pb-8 border-b border-border-glass space-y-2">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-text-muted">
              Chapter {chapter.number} · {novel.kind === "original" ? "NOVARA Original" : "Authorized Import"}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold">{chapter.title}</h1>
          </div>
          <div className="space-y-5" dangerouslySetInnerHTML={{ __html: chapter.contentHtml }} />
        </article>

        <nav className="mx-auto max-w-[680px] px-5 sm:px-8 pb-20 pt-8 border-t border-border-glass flex items-center justify-between gap-4">
          {prev ? (
            <Link href={`/catalog/${novel.slug}/chapter/${prev.number}`}>
              <Button variant="outline">← Previous</Button>
            </Link>
          ) : <span />}
          {next ? (
            <Link href={`/catalog/${novel.slug}/chapter/${next.number}`}>
              <Button>Next →</Button>
            </Link>
          ) : <span />}
        </nav>
      </div>
    );
  }

  const catalog = readCatalogDB();
  const novel = catalog.novels.find((n) => n.slug === slug);
  if (!novel) notFound();

  if (novel.kind === "external_discovery") {
    const ch = novel.chapterIndex.find((c) => c.number === chNum);
    const targetUrl = ch?.sourceUrl || novel.sources[0]?.sourceUrl || "#";
    return (
      <div className="min-h-screen bg-bg text-text-primary grid place-items-center p-6">
        <div className="panel p-8 max-w-lg text-center space-y-4">
          <ShieldCheck size={32} className="text-cyan mx-auto" />
          <h1 className="font-display text-2xl font-semibold">Read at Original Source</h1>
          <p className="text-sm text-text-secondary leading-relaxed">
            <strong>{novel.title}</strong> is indexed as an external discovery listing. NOVARA does not redistribute unlicensed chapter text.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <a href={targetUrl} target="_blank" rel="noopener noreferrer">
              <Button><ExternalLink size={15} /> Open Original Source</Button>
            </a>
            <Link href={`/catalog/${novel.slug}`}>
              <Button variant="outline"><ArrowLeft size={15} /> Back to Listing</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pubDB = readPublishingDB();
  const chapter = pubDB.chapters.find(
    (c) => c.workId === novel.id && c.number === chNum && c.status === "published"
  );
  if (!chapter) notFound();

  const ordered = pubDB.chapters
    .filter((c) => c.workId === novel.id && c.status === "published")
    .sort((a, b) => a.number - b.number);
  const idx = ordered.findIndex((c) => c.number === chNum);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <header className="sticky top-0 z-40 h-14 px-4 sm:px-6 border-b border-border-glass glass-strong flex items-center justify-between gap-3">
        <Link href={`/catalog/${novel.slug}`} className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-cyan">
          <ArrowLeft size={15} /> Back
        </Link>
        <div className="min-w-0 text-center">
          <p className="text-sm font-medium truncate">{novel.title}</p>
          <p className="text-[11px] font-mono text-text-muted">Ch. {chapter.number} · {chapter.title}</p>
        </div>
        <span className="text-[11px] font-mono text-cyan">{chapter.wordCount} w</span>
      </header>

      <article className="mx-auto max-w-[680px] px-5 sm:px-8 py-14 font-serif text-[19px] leading-[1.85] space-y-6">
        <div className="text-center pb-8 border-b border-border-glass space-y-2">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-text-muted">
            Chapter {chapter.number} · {novel.kind === "original" ? "NOVARA Original" : "Authorized Import"}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">{chapter.title}</h1>
        </div>
        <div
          className="space-y-5"
          dangerouslySetInnerHTML={{ __html: chapter.contentHtml }}
        />
      </article>

      <nav className="mx-auto max-w-[680px] px-5 sm:px-8 pb-20 pt-8 border-t border-border-glass flex items-center justify-between gap-4">
        {prev ? (
          <Link href={`/catalog/${novel.slug}/chapter/${prev.number}`}>
            <Button variant="outline">← Previous</Button>
          </Link>
        ) : <span />}
        {next ? (
          <Link href={`/catalog/${novel.slug}/chapter/${next.number}`}>
            <Button>Next →</Button>
          </Link>
        ) : <span />}
      </nav>
    </div>
  );
}
