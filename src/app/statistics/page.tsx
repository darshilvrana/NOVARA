"use client";

import { useEffect, useState } from "react";
import { BarChart3, Flame, BookOpen, Clock, CheckCircle2 } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { cn } from "@/lib/utils";

interface StatsResponse {
  range: string;
  totals: {
    novelsRead: number;
    completedNovels: number;
    libraryCount: number;
    chaptersCompleted: number;
    readingMinutes: number;
    readingStreak: number;
  };
  genreDistribution: { genre: string; count: number }[];
  dailyActivity: { date: string; chapters: number }[];
}

export default function StatisticsPage() {
  const { user, hydrated } = useAccountStore();
  const [range, setRange] = useState<"7d" | "30d" | "90d" | "1y" | "all">("30d");
  const [stats, setStats] = useState<StatsResponse | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(`/api/account/stats?range=${range}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: StatsResponse | null) => {
        if (active && d) setStats(d);
      });
    return () => {
      active = false;
    };
  }, [user, range]);

  if (!hydrated) return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;
  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Reading Statistics"
          description="Sign in to track real reading streaks, daily chapter completions, genre distribution, and time spent reading."
        />
      </div>
    );
  }

  const maxDaily = Math.max(1, ...(stats?.dailyActivity.map((d) => d.chapters) ?? [1]));
  const maxGenre = Math.max(1, ...(stats?.genreDistribution.map((g) => g.count) ?? [1]));

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2">
            Real Persisted Events
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
            Reading Statistics
          </h1>
        </div>
        <div className="inline-flex flex-wrap p-1 rounded-xl panel gap-1">
          {(["7d", "30d", "90d", "1y", "all"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-mono uppercase cursor-pointer",
                range === r ? "bg-surface-2 text-cyan" : "text-text-secondary hover:text-text-primary"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Chapters Read", value: stats?.totals.chaptersCompleted ?? 0, icon: BookOpen },
          { label: "Novels Read", value: stats?.totals.novelsRead ?? 0, icon: BarChart3 },
          { label: "Completed", value: stats?.totals.completedNovels ?? 0, icon: CheckCircle2 },
          { label: "Streak (days)", value: stats?.totals.readingStreak ?? 0, icon: Flame },
          { label: "Minutes Tracked", value: stats?.totals.readingMinutes ?? 0, icon: Clock },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="panel p-5 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-wider text-text-muted">{k.label}</p>
                <Icon size={14} className="text-cyan" />
              </div>
              <p className="font-display text-3xl font-semibold text-text-primary tabular-nums">
                {k.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Daily Bar Chart + Genre Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="panel p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-text-primary">
            Daily Activity (Last 14 Days)
          </h2>
          <div className="h-44 flex items-end gap-1.5 pt-4">
            {(stats?.dailyActivity ?? []).map((d) => {
              const pct = Math.max(4, Math.round((d.chapters / maxDaily) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 group">
                  <div
                    title={`${d.date}: ${d.chapters} chapter(s)`}
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${d.chapters > 0 ? pct : 6}%`,
                      background: d.chapters > 0 ? "var(--grad-arcane)" : "var(--s2)",
                    }}
                  />
                  <span className="text-[9px] font-mono text-text-muted">
                    {d.date.slice(8)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-text-primary">
            Genre Distribution
          </h2>
          {(stats?.genreDistribution.length ?? 0) === 0 ? (
            <p className="text-sm text-text-muted py-10 text-center">
              Read chapters across genres to populate your distribution chart.
            </p>
          ) : (
            <div className="space-y-3">
              {stats?.genreDistribution.map((g) => (
                <div key={g.genre} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-text-primary font-medium">{g.genre}</span>
                    <span className="font-mono text-text-muted">{g.count} events</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[image:var(--grad-arcane)]"
                      style={{ width: `${Math.round((g.count / maxGenre) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
