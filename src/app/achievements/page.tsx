"use client";

import { useEffect, useState } from "react";
import { BookOpen, Compass, Flame, Layers, MessageSquare, Star, Trophy } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

interface AchievementView {
  id: string;
  title: string;
  description: string;
  category: string;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
  icon: "book" | "trophy" | "flame" | "compass" | "message" | "layers" | "star";
}

const ICONS = {
  book: BookOpen,
  trophy: Trophy,
  flame: Flame,
  compass: Compass,
  message: MessageSquare,
  layers: Layers,
  star: Star,
};

export default function AchievementsPage() {
  const { user, hydrated } = useAccountStore();
  const [items, setItems] = useState<AchievementView[]>([]);
  const [unlockedCount, setUnlockedCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/account/achievements")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { achievements: AchievementView[]; unlockedCount: number } | null) => {
        if (!active || !d) return;
        setItems(d.achievements);
        setUnlockedCount(d.unlockedCount);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!hydrated) return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;
  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Reading Achievements"
          description="Sign in to unlock milestones automatically as you read chapters, finish series, build collections, and write reviews."
        />
      </div>
    );
  }

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div>
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2">
          {unlockedCount} of {items.length} Unlocked
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
          Achievements
        </h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {items.map((a) => {
          const Icon = ICONS[a.icon] ?? Trophy;
          const pct = Math.min(100, Math.round((a.progress / Math.max(1, a.target)) * 100));
          return (
            <div
              key={a.id}
              className={cn(
                "panel p-5 space-y-4 transition-all",
                a.unlocked ? "border-cyan/45 shadow-[var(--shadow-glow-cyan)]" : "opacity-80"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={cn(
                    "h-11 w-11 rounded-2xl grid place-items-center",
                    a.unlocked
                      ? "bg-[image:var(--grad-arcane)] text-white"
                      : "bg-surface-2 text-text-muted border border-border-glass"
                  )}
                >
                  <Icon size={20} />
                </div>
                <Badge tone={a.unlocked ? "success" : "neutral"}>
                  {a.unlocked ? "Unlocked" : `${a.progress}/${a.target}`}
                </Badge>
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-text-primary">{a.title}</h2>
                <p className="text-xs text-text-secondary leading-relaxed">{a.description}</p>
              </div>
              <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: a.unlocked ? "var(--gr)" : "var(--grad-arcane)" }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
