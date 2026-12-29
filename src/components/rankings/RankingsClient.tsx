"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Star, Flame, BookMarked, BookOpen, Trophy } from "lucide-react";
import { NOVELS } from "@/lib/data/novels";
import { cn, formatCompact } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";

type RankTab = "popular" | "views" | "rating" | "bookmarks";

const TABS: { id: RankTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "popular", label: "Most Popular", icon: Trophy },
  { id: "views", label: "Most Viewed", icon: Flame },
  { id: "rating", label: "Top Rated", icon: Star },
  { id: "bookmarks", label: "Most Bookmarked", icon: BookMarked },
];

export function RankingsClient() {
  const [tab, setTab] = useState<RankTab>("popular");

  const ranked = useMemo(() => {
    const list = [...NOVELS];
    switch (tab) {
      case "views":
        return list.sort((a, b) => b.views - a.views);
      case "rating":
        return list.sort((a, b) => b.rating - a.rating);
      case "bookmarks":
        return list.sort((a, b) => b.bookmarks - a.bookmarks);
      default:
        return list.sort((a, b) => a.popularityRank - b.popularityRank);
    }
  }, [tab]);

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl panel">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "relative flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                active ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
              )}
            >
              {active && (
                <motion.span
                  layoutId="rankings-tab-bg"
                  className="absolute inset-0 rounded-xl bg-surface-2 border border-border-glass-strong"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative z-10 flex items-center gap-2">
                <Icon size={14} />
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Ranking List */}
      <div className="panel divide-y divide-border-glass">
        {ranked.map((novel, idx) => {
          const rank = idx + 1;
          const [from, to] = novel.coverGradient;
          return (
            <Link
              key={novel.id}
              href={`/novel/${novel.slug}`}
              className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 sm:p-5 hover:bg-surface-2/60 transition-colors group"
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {/* Rank number */}
                <span
                  className={cn(
                    "font-display italic text-2xl sm:text-3xl font-bold w-10 text-center shrink-0 tabular-nums",
                    rank === 1
                      ? "text-gold"
                      : rank === 2
                      ? "text-slate-300"
                      : rank === 3
                      ? "text-amber-500"
                      : "text-text-muted"
                  )}
                >
                  {String(rank).padStart(2, "0")}
                </span>

                {/* Cover */}
                <div
                  className="h-20 w-14 rounded-xl shrink-0 border border-white/10 shadow-md relative overflow-hidden"
                  style={{ background: `linear-gradient(155deg, ${from}, ${to})` }}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  <span className="absolute inset-0 grid place-items-center font-serif italic text-2xl text-white/40">
                    {novel.title.slice(0, 1)}
                  </span>
                </div>

                {/* Metadata */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-semibold text-text-primary group-hover:text-cyan transition-colors truncate">
                      {novel.title}
                    </h2>
                    <Badge
                      tone={
                        novel.status === "ongoing"
                          ? "success"
                          : novel.status === "completed"
                          ? "cyan"
                          : "gold"
                      }
                    >
                      {novel.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-text-secondary">
                    {novel.author} · {novel.originLanguage} · {novel.genres.join(", ")}
                  </p>
                  <p className="text-xs text-text-muted line-clamp-1 max-w-2xl hidden md:block">
                    {novel.synopsis}
                  </p>
                </div>
              </div>

              {/* Metrics */}
              <div className="flex items-center justify-between sm:justify-end gap-5 pl-14 sm:pl-0 shrink-0 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 text-text-primary">
                  <Star size={13} className="text-gold" fill="currentColor" />
                  {novel.rating.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1.5 text-text-secondary">
                  <BookOpen size={13} className="text-cyan" />
                  {novel.chapterCount} ch
                </span>
                <span className="inline-flex items-center gap-1.5 text-text-secondary min-w-[68px] justify-end">
                  <Flame size={13} className="text-ember" />
                  {formatCompact(novel.views)}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
