"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, RefreshCw, Database, Server, CheckCircle2 } from "lucide-react";
import { SettingsShell } from "@/components/account/SettingsShell";
import { archiveAPI } from "@/lib/archive/api-client";
import { getArchiveStats } from "@/lib/archive/db";
import type { AdapterInfo } from "@/lib/scraper/types";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { useAccountStore } from "@/store/account";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { formatCompact } from "@/lib/utils";

export default function SettingsPage() {
  const { user, setUser } = useAccountStore();
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [stats, setStats] = useState({ novels: 0, chapters: 0, exports: 0, history: 0, totalWords: 0 });
  const [saved, setSaved] = useState(false);

  const load = async () => {
    const [a, s] = await Promise.all([
      archiveAPI.getAdapters().catch(() => ({ adapters: [] })),
      getArchiveStats().catch(() => ({ novels: 0, chapters: 0, exports: 0, history: 0, totalWords: 0 })),
    ]);
    setAdapters(a.adapters);
    setStats(s);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      archiveAPI.getAdapters().catch(() => ({ adapters: [] })),
      getArchiveStats().catch(() => ({ novels: 0, chapters: 0, exports: 0, history: 0, totalWords: 0 })),
    ]).then(([a, s]) => {
      if (!active) return;
      setAdapters(a.adapters);
      setStats(s);
    });
    return () => {
      active = false;
    };
  }, []);

  async function patchAppearance(patch: Record<string, unknown>) {
    if (!user) return;
    const res = await fetch("/api/account/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appearance: patch }),
    });
    if (res.ok) {
      const d = await res.json();
      setUser(d.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  return (
    <SettingsShell
      title="General Settings"
      description="Manage appearance, accessibility, supported language, offline storage, and scraper source health."
    >
      {/* Appearance */}
      <section className="panel p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-text-primary">Appearance</h2>
            <p className="text-sm text-text-secondary mt-0.5">
              Toggle between midnight dark mode and light archival mode.
            </p>
          </div>
          <ThemeToggle />
        </div>

        {user && (
          <div className="pt-4 border-t border-border-glass space-y-4">
            <ToggleSwitch
              checked={user.preferences.appearance.reducedMotion}
              onChange={(v) => patchAppearance({ reducedMotion: v })}
              label="Reduce interface motion"
              description="Minimize page transitions and decorative motion effects."
            />
            <ToggleSwitch
              checked={user.preferences.appearance.highContrast}
              onChange={(v) => patchAppearance({ highContrast: v })}
              label="High-contrast surfaces"
              description="Increase separation between cards, borders, and body text."
            />
            <div className="flex items-center justify-between text-sm">
              <span className="text-text-secondary">Interface language</span>
              <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-surface-2 border border-border-glass text-text-primary">
                English (en)
              </span>
            </div>
            {saved && (
              <p className="text-xs font-mono text-success flex items-center gap-1.5">
                <CheckCircle2 size={13} /> Preferences saved
              </p>
            )}
          </div>
        )}
      </section>

      {/* Architecture */}
      <section className="panel p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold text-text-primary flex items-center gap-2">
          <Server size={18} className="text-cyan" /> Runtime Architecture
        </h2>
        <p className="text-sm text-text-secondary leading-relaxed">
          Scraping APIs run inside Next.js Node.js route handlers (<code className="font-mono text-xs text-cyan">/api/archive/*</code>) with SSRF protection, allowlist HTML sanitization, and a durable file-backed queue. Account data uses <code className="font-mono text-xs text-cyan">scrypt</code> password hashing and opaque SHA-256 session tokens stored in <code className="font-mono text-xs text-cyan">.novara-data/</code>.
        </p>
      </section>

      {/* Offline Storage */}
      <section className="panel p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-text-primary flex items-center gap-2">
          <Database size={18} className="text-cyan" /> Offline IndexedDB Storage
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div><p className="text-text-muted text-xs font-mono uppercase">Novels</p><p className="font-display text-2xl font-semibold mt-0.5">{stats.novels}</p></div>
          <div><p className="text-text-muted text-xs font-mono uppercase">Chapters</p><p className="font-display text-2xl font-semibold mt-0.5">{stats.chapters}</p></div>
          <div><p className="text-text-muted text-xs font-mono uppercase">Words</p><p className="font-display text-2xl font-semibold mt-0.5">{formatCompact(stats.totalWords)}</p></div>
          <div><p className="text-text-muted text-xs font-mono uppercase">EPUBs</p><p className="font-display text-2xl font-semibold mt-0.5">{stats.exports}</p></div>
        </div>
      </section>

      {/* Source Health */}
      <section className="panel p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-text-primary flex items-center gap-2">
            <ShieldCheck size={18} className="text-cyan" /> Source Adapter Health
          </h2>
          <Button size="sm" variant="glass" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </Button>
        </div>

        <div className="divide-y divide-border-glass">
          {adapters.map((a) => (
            <div key={a.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="font-medium text-sm text-text-primary">{a.name}</p>
                <p className="text-xs font-mono text-text-muted">{a.domains.join(", ")}</p>
                {a.health?.lastError && (
                  <p className="text-xs font-mono text-danger truncate max-w-xl">
                    Last error: {a.health.lastError}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono text-text-muted">
                  {a.health?.totalAttempts ?? 0} attempts
                </span>
                <Badge
                  tone={
                    a.health?.status === "healthy"
                      ? "success"
                      : a.health?.status === "blocked"
                      ? "danger"
                      : a.health?.status === "degraded"
                      ? "gold"
                      : "neutral"
                  }
                >
                  {a.health?.status ?? "untested"}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </section>
    </SettingsShell>
  );
}
