"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { History, Play, Trash2 } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import type { ReadingHistoryEntry } from "@/lib/account/types";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { timeAgo } from "@/lib/utils";

export default function HistoryPage() {
  const { user, hydrated } = useAccountStore();
  const [range, setRange] = useState<"all" | "7d" | "30d">("all");
  const [entries, setEntries] = useState<ReadingHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(`/api/account/history?range=${range}`)
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((d: { entries: ReadingHistoryEntry[] }) => {
        if (!active) return;
        setEntries(d.entries);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, range]);

  async function removeOne(id: string) {
    const res = await fetch(`/api/account/history?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  async function clearAll() {
    const res = await fetch("/api/account/history?all=true", { method: "DELETE" });
    if (res.ok) setEntries([]);
  }

  if (!hydrated) return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;
  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Reading History"
          description="Sign in to track recently opened chapters and resume exactly where you left off."
        />
      </div>
    );
  }

  return (
    <div className="container-archive py-10 sm:py-14 space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2">
            Real Reading Sessions
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-text-primary">
            Reading History
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Select
            ariaLabel="Filter history range"
            value={range}
            onChange={(val) => setRange(val as "all" | "7d" | "30d")}
            options={[
              { value: "all", label: "All time" },
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
            ]}
            menuAlign="right"
            className="w-[150px]"
          />
          <Button size="sm" variant="danger" disabled={entries.length === 0} onClick={clearAll}>
            Clear History
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-text-muted">Loading history…</div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={History}
          tone="cyan"
          title="No reading history yet"
          description="Open any chapter in Novara's reader to start tracking your progress and reading duration automatically."
          action={<Link href="/browse"><Button>Browse Novels</Button></Link>}
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {entries.map((h) => (
            <div key={h.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <Link href={`/novel/${h.novelSlug}`} className="font-display text-lg font-semibold text-text-primary hover:text-cyan">
                  {h.novelTitle}
                </Link>
                <p className="text-xs font-mono text-text-secondary">
                  Ch. {h.chapterNumber} — {h.chapterTitle} · {timeAgo(h.readAt)}
                  {h.durationSec > 0 ? ` · ${Math.max(1, Math.round(h.durationSec / 60))}m read` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link href={`/novel/${h.novelSlug}/chapter/${h.chapterNumber}`}>
                  <Button size="sm"><Play size={13} /> Continue</Button>
                </Link>
                <button
                  type="button"
                  onClick={() => removeOne(h.id)}
                  aria-label="Remove entry"
                  className="p-2 rounded-lg bg-danger/10 border border-danger/25 text-danger cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
