"use client";

import { useState } from "react";
import Link from "next/link";
import { BookMarked, Heart, Share2, Eye, Flame, Play, Check } from "lucide-react";
import { Novel } from "@/types/novel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { RatingStars } from "@/components/ui/RatingStars";
import { formatCompact } from "@/lib/utils";

export function NovelHero({ novel }: { novel: Novel }) {
  const [following, setFollowing] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [from, to] = novel.coverGradient;
  const firstChapter = novel.chapters[novel.chapters.length - 1];
  const latestChapter = novel.chapters[0];

  function handleShare() {
    if (typeof window !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <section
      className="relative overflow-hidden border-b border-border-glass archive-grid-bg"
      style={{ background: "var(--grad-hero)" }}
    >
      <div
        aria-hidden
        className="absolute -top-36 left-1/3 h-[440px] w-[760px] opacity-25 blur-[110px] pointer-events-none"
        style={{ background: `radial-gradient(closest-side, ${from}, transparent 70%)` }}
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg to-transparent pointer-events-none"
      />

      <div className="relative container-archive py-12 sm:py-16 grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[270px_1fr] gap-8 lg:gap-12 items-start">
        {/* Editorial Cover */}
        <div className="mx-auto md:mx-0 w-52 sm:w-60 md:w-full">
          <div
            className="relative aspect-[3/4.15] rounded-2xl overflow-hidden border border-white/15 shadow-[var(--shadow-depth)]"
            style={{ background: `linear-gradient(155deg, ${from} 0%, ${to} 120%)` }}
          >
            <div className="absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/40 to-transparent" />
            <div className="absolute inset-0 opacity-65 mix-blend-overlay noise-overlay" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
            <span
              aria-hidden
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-serif italic text-[9rem] leading-none text-white/[0.16] select-none"
            >
              {novel.title.slice(0, 1)}
            </span>
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/75 mb-1">
                {novel.originLanguage} · {novel.year}
              </p>
              <p className="font-display text-lg font-semibold leading-tight text-white">
                {novel.title}
              </p>
            </div>
          </div>
        </div>

        {/* Metadata Column */}
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {novel.status === "ongoing" && <Badge tone="success">Ongoing</Badge>}
            {novel.status === "completed" && <Badge tone="cyan">Completed</Badge>}
            {novel.status === "hiatus" && <Badge tone="gold">Hiatus</Badge>}
            {novel.status === "dropped" && <Badge tone="danger">Dropped</Badge>}
            {novel.genres.map((g) => (
              <Link key={g} href={`/genres/${encodeURIComponent(g.toLowerCase())}`}>
                <Badge tone="arcane" className="hover:brightness-125 transition-all">
                  {g}
                </Badge>
              </Link>
            ))}
          </div>

          <div>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.08] text-text-primary">
              {novel.title}
            </h1>
            {novel.originalTitle && (
              <p className="text-text-muted mt-1.5 text-sm font-mono">
                {novel.originalTitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-text-secondary">
            <span>
              by <span className="text-text-primary font-medium">{novel.author}</span>
            </span>
            {novel.translator && (
              <span>
                translated by{" "}
                <span className="text-text-primary font-medium">{novel.translator}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 border-y border-border-glass/80">
            <div className="flex items-center gap-2">
              <RatingStars rating={novel.rating} size={15} />
              <span className="font-mono text-sm font-semibold text-text-primary">
                {novel.rating.toFixed(1)}
              </span>
              <span className="text-text-muted text-xs font-mono">
                ({formatCompact(novel.ratingCount)})
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm text-text-secondary">
              <Eye size={14} className="text-cyan" /> {formatCompact(novel.views)} views
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm text-text-secondary">
              <Flame size={14} className="text-ember" /> {formatCompact(novel.bookmarks)} bookmarks
            </span>
            <span className="text-sm text-text-muted font-mono">
              #{novel.popularityRank} popularity
            </span>
          </div>

          <p className="text-base text-text-secondary leading-relaxed max-w-3xl">
            {novel.synopsis}
          </p>

          <div className="flex flex-wrap gap-2">
            {novel.tags.map((t) => (
              <Link key={t} href={`/search?q=${encodeURIComponent(t)}`}>
                <Badge className="hover:border-cyan/40 hover:text-cyan transition-colors">
                  {t}
                </Badge>
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {firstChapter && (
              <Link href={`/novel/${novel.slug}/chapter/${firstChapter.number}`}>
                <Button size="lg">
                  <Play size={16} /> Start Reading — Ch. {firstChapter.number}
                </Button>
              </Link>
            )}
            {latestChapter && latestChapter.number !== firstChapter?.number && (
              <Link href={`/novel/${novel.slug}/chapter/${latestChapter.number}`}>
                <Button size="lg" variant="outline">
                  Latest — Ch. {latestChapter.number}
                </Button>
              </Link>
            )}
            <Button
              size="lg"
              variant={bookmarked ? "primary" : "glass"}
              onClick={() => setBookmarked((v) => !v)}
            >
              <BookMarked size={16} /> {bookmarked ? "In Library" : "Bookmark"}
            </Button>
            <Button size="lg" variant="glass" onClick={() => setFollowing((v) => !v)}>
              <Heart
                size={16}
                className={following ? "fill-ember text-ember" : ""}
              />{" "}
              {following ? "Following" : "Follow"}
            </Button>
            <Button
              size="lg"
              variant="ghost"
              onClick={handleShare}
              aria-label="Copy link"
              title="Copy link"
            >
              {copied ? <Check size={16} className="text-success" /> : <Share2 size={16} />}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
