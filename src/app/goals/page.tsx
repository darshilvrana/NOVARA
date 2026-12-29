"use client";

import { useEffect, useState } from "react";
import { Target, CheckCircle2 } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { Button } from "@/components/ui/Button";
import { NumberStepper } from "@/components/ui/NumberStepper";

interface GoalsResponse {
  goal: {
    dailyChapters: number;
    weeklyChapters: number;
    monthlyChapters: number;
    annualNovels: number;
  };
  progress: {
    daily: number;
    weekly: number;
    monthly: number;
    annualNovels: number;
  };
}

export default function GoalsPage() {
  const { user, hydrated } = useAccountStore();
  const [data, setData] = useState<GoalsResponse | null>(null);
  const [daily, setDaily] = useState(2);
  const [weekly, setWeekly] = useState(14);
  const [monthly, setMonthly] = useState(50);
  const [annual, setAnnual] = useState(12);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/account/goals")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: GoalsResponse | null) => {
        if (!active || !d) return;
        setData(d);
        setDaily(d.goal.dailyChapters);
        setWeekly(d.goal.weeklyChapters);
        setMonthly(d.goal.monthlyChapters);
        setAnnual(d.goal.annualNovels);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/account/goals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dailyChapters: daily,
        weeklyChapters: weekly,
        monthlyChapters: monthly,
        annualNovels: annual,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setData((prev) => (prev ? { ...prev, goal: d.goal } : prev));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  if (!hydrated) return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;
  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Reading Goals"
          description="Set daily, weekly, monthly, and annual reading goals backed by real chapter progress."
        />
      </div>
    );
  }

  const rows = [
    { label: "Daily Chapters", current: data?.progress.daily ?? 0, target: data?.goal.dailyChapters ?? daily },
    { label: "Weekly Chapters", current: data?.progress.weekly ?? 0, target: data?.goal.weeklyChapters ?? weekly },
    { label: "Monthly Chapters", current: data?.progress.monthly ?? 0, target: data?.goal.monthlyChapters ?? monthly },
    { label: "Annual Completed Novels", current: data?.progress.annualNovels ?? 0, target: data?.goal.annualNovels ?? annual },
  ];

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8 max-w-4xl">
      <div>
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <Target size={13} /> Personal Targets
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
          Reading Goals
        </h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {rows.map((r) => {
          const pct = Math.min(100, Math.round((r.current / Math.max(1, r.target)) * 100));
          return (
            <div key={r.label} className="panel p-5 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-text-primary">{r.label}</span>
                <span className="font-mono text-xs text-cyan">{r.current} / {r.target}</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, background: pct >= 100 ? "var(--gr)" : "var(--grad-arcane)" }}
                />
              </div>
              <p className="text-[11px] font-mono text-text-muted">{pct}% complete</p>
            </div>
          );
        })}
      </div>

      <form onSubmit={save} className="panel p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-text-primary">Configure Targets</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <NumberStepper label="Daily chapters" min={1} max={100} value={daily} onChange={setDaily} />
          <NumberStepper label="Weekly chapters" min={1} max={500} value={weekly} onChange={setWeekly} />
          <NumberStepper label="Monthly chapters" min={1} max={2000} value={monthly} onChange={setMonthly} />
          <NumberStepper label="Annual novels" min={1} max={500} value={annual} onChange={setAnnual} />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit">Update Goals</Button>
          {saved && (
            <span className="text-xs font-mono text-success flex items-center gap-1">
              <CheckCircle2 size={14} /> Goals saved
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
