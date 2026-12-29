"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Heart,
  Archive,
  ShieldCheck,
  AlertTriangle,
  Play,
} from "lucide-react";
import type { PublicSharedNovelView } from "@/lib/catalog/types";
import { useAccountStore } from "@/store/account";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

interface DetailResponse {
  novel: PublicSharedNovelView;
  rightsStatus: string;
  rightsStatement: string;
  following: boolean;
  chapterIndex: {
    number: number;
    index: number;
    title: string;
    sourceUrl: string;
    wordCount: number | null;
    available: boolean;
    hasAuthorizedContent: boolean;
    lastVerifiedAt: string;
  }[];
  readableChapters: {
    number: number;
    title: string;
    wordCount: number;
    publishedAt: string | null;
  }[];
}

export default function CatalogDetailPage() {
  const params = useParams<{ slug: string }>();
  const { user, openAuthModal } = useAccountStore();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/catalog/${encodeURIComponent(params.slug)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Catalog listing not found");
        return r.json();
      })
      .then((d: DetailResponse) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Error");
      });
    return () => {
      active = false;
    };
  }, [params.slug]);

  async function toggleFollow() {
    if (!user) {
      openAuthModal("login");
      return;
    }
    const res = await fetch(`/api/catalog/${encodeURIComponent(params.slug)}/follow`, {
      method: "POST",
    });
    if (res.ok && data) {
      const d = (await res.json()) as { following: boolean; followCount: number };
      setData({
        ...data,
        following: d.following,
        novel: { ...data.novel, followCount: d.followCount },
      });
    }
  }

  if (error) {
    return (
      <div className="container-archive py-14">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="Listing not found"
          description={error}
          action={<Link href="/browse"><Button variant="outline">Browse Archive</Button></Link>}
        />
      </div>
    );
  }

  if (!data) {
    return <div className="container-archive py-14 text-sm text-text-muted">Loading novel listing…</div>;
  }

  const { novel, chapterIndex, readableChapters, following, rightsStatement } = data;

  return (
    <div className="w-full">
      <section className="border-b border-border-glass archive-grid-bg" style={{ background: "var(--grad-hero)" }}>
        <div className="container-archive py-10 sm:py-14 space-y-6">
          <Link href="/browse" className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-text-secondary hover:text-cyan">
            <ArrowLeft size={13} /> Back to Browse
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8 items-start">
            <div className="mx-auto md:mx-0 w-48 md:w-full aspect-[3/4.15] rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-br from-arcane/35 to-cyan/25 grid place-items-center shadow-[var(--shadow-depth)]">
              {novel.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={novel.coverUrl} alt={novel.title} className="h-full w-full object-cover" />
              ) : (
                <BookOpen size={44} className="text-cyan" />
              )}
            </div>

            <div className="space-y-4 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={novel.kind === "original" ? "arcane" : novel.kind === "authorized_import" ? "success" : "cyan"}>
                  {novel.badge}
                </Badge>
                <Badge tone={novel.readableOnNovara ? "success" : "neutral"}>
                  {novel.readableOnNovara ? "Read on NOVARA" : "Metadata Only"}
                </Badge>
                <Badge>{novel.status}</Badge>
                {novel.genres.map((g) => (
                  <Badge key={g} tone="arcane">{g}</Badge>
                ))}
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary leading-tight">
                {novel.title}
              </h1>
              <p className="text-sm text-text-secondary">
                by <strong className="text-text-primary">{novel.author}</strong> · {novel.totalIndexedChapters} indexed chapter(s) · {novel.followCount} follower(s)
              </p>

              {novel.description && (
                <p className="text-sm sm:text-base text-text-secondary max-w-3xl leading-relaxed">
                  {novel.description}
                </p>
              )}

              <div className="rounded-xl bg-surface-1/80 border border-border-glass px-4 py-3 text-xs text-text-secondary flex items-start gap-2.5 max-w-2xl">
                <ShieldCheck size={15} className="text-cyan shrink-0 mt-0.5" />
                <span>{rightsStatement}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {novel.readableOnNovara && readableChapters[0] ? (
                  <Link href={`/catalog/${novel.slug}/chapter/${readableChapters[0].number}`}>
                    <Button size="lg">
                      <Play size={16} /> Read on NOVARA — Ch. {readableChapters[0].number}
                    </Button>
                  </Link>
                ) : novel.primarySourceUrl ? (
                  <a href={novel.primarySourceUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="lg">
                      <ExternalLink size={16} /> Read at Original Source
                    </Button>
                  </a>
                ) : null}

                {!novel.readableOnNovara && novel.primarySourceUrl && (
                  <Link href={`/archiver/new?url=${encodeURIComponent(novel.primarySourceUrl)}`}>
                    <Button size="lg" variant="glass">
                      <Archive size={16} /> Archive Private Copy
                    </Button>
                  </Link>
                )}

                <Button size="lg" variant="outline" onClick={toggleFollow}>
                  <Heart size={16} className={following ? "fill-ember text-ember" : ""} />
                  {following ? "Following" : "Follow"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container-archive py-12 space-y-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-text-primary">
            {novel.readableOnNovara ? `Chapters (${readableChapters.length})` : `Shared Chapter Index (${chapterIndex.length})`}
          </h2>
          <span className="text-xs font-mono text-text-muted">
            Last verified {timeAgo(novel.lastVerifiedAt)}
          </span>
        </div>

        <div className="panel divide-y divide-border-glass/60 max-h-[540px] overflow-y-auto">
          {novel.readableOnNovara ? (
            readableChapters.length === 0 ? (
              <p className="p-8 text-center text-sm text-text-muted">No published chapters yet.</p>
            ) : (
              readableChapters.map((c) => (
                <Link
                  key={c.number}
                  href={`/catalog/${novel.slug}/chapter/${c.number}`}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-2/70 transition-colors"
                >
                  <p className="text-sm font-medium text-text-primary truncate">
                    <span className="font-mono text-text-muted mr-2">Ch. {c.number}</span>
                    {c.title}
                  </p>
                  <span className="text-xs font-mono text-cyan shrink-0">{c.wordCount.toLocaleString()} w</span>
                </Link>
              ))
            )
          ) : chapterIndex.length === 0 ? (
            <p className="p-8 text-center text-sm text-text-muted">No chapters indexed yet.</p>
          ) : (
            chapterIndex.map((c) => (
              <a
                key={`${c.number}-${c.sourceUrl}`}
                href={c.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-2/70 transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary group-hover:text-cyan truncate">
                    <span className="font-mono text-text-muted mr-2">Ch. {c.number}</span>
                    {c.title}
                  </p>
                  <p className="text-[11px] font-mono text-text-muted">
                    External source link · indexed {timeAgo(c.lastVerifiedAt)}
                  </p>
                </div>
                <ExternalLink size={14} className="text-text-muted group-hover:text-cyan shrink-0" />
              </a>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
