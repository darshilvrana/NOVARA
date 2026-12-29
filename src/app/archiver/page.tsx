"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlusCircle, BookMarked, FileDown, ShieldCheck, ArrowUpRight } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { ArchiverWorkspace } from "@/components/home/ArchiverWorkspace";
import { archiveAPI } from "@/lib/archive/api-client";
import { getArchiveStats } from "@/lib/archive/db";
import type { ArchiveJobSummary, AdapterInfo } from "@/lib/scraper/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { formatCompact } from "@/lib/utils";

export default function ArchiverHubPage() {
  const [jobs, setJobs] = useState<ArchiveJobSummary[]>([]);
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [offlineStats, setOfflineStats] = useState({ novels: 0, chapters: 0, exports: 0, totalWords: 0 });
  const [catalogCount, setCatalogCount] = useState({ totalNovels: 0, totalIndexedChapters: 0 });

  useEffect(() => {
    let active = true;
    Promise.all([
      archiveAPI.listJobs().catch(() => ({ jobs: [] })),
      archiveAPI.getAdapters().catch(() => ({ adapters: [] })),
      getArchiveStats().catch(() => ({ novels: 0, chapters: 0, exports: 0, totalWords: 0 })),
      fetch("/api/catalog/scans").then((r) => (r.ok ? r.json() : { totalNovels: 0, totalIndexedChapters: 0 })).catch(() => ({ totalNovels: 0, totalIndexedChapters: 0 })),
    ]).then(([j, a, s, c]) => {
      if (!active) return;
      setJobs(j.jobs);
      setAdapters(a.adapters);
      setOfflineStats(s);
      setCatalogCount(c);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeCount = jobs.filter((j) => j.status === "running" || j.status === "pending").length;
  const failedCount = jobs.filter((j) => j.status === "failed").length;

  return (
    <ArchiverShell
      title="Universal Novel Archiver"
      description="Inspect external URLs, match against NOVARA's Shared Archive Intelligence, manage private offline archives, and export valid EPUB 3 editions."
      actions={
        <>
          <Link href="/archiver/new">
            <Button size="sm"><PlusCircle size={14} /> Guided Import</Button>
          </Link>
          <Link href="/library">
            <Button size="sm" variant="glass"><BookMarked size={14} /> My Library</Button>
          </Link>
          <Link href="/epub">
            <Button size="sm" variant="outline"><FileDown size={14} /> EPUB 3 Studio</Button>
          </Link>
        </>
      }
    >
      {/* Coverage KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-muted">Active / Failed Jobs</p>
          <p className="font-display text-3xl font-semibold text-text-primary mt-1 tabular-nums">
            {activeCount} <span className="text-base text-danger font-mono">/ {failedCount}</span>
          </p>
        </div>
        <div className="panel p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-muted">Personal Offline Archive</p>
          <p className="font-display text-3xl font-semibold text-text-primary mt-1 tabular-nums">
            {offlineStats.novels} <span className="text-sm text-text-muted font-mono">{offlineStats.chapters} ch</span>
          </p>
        </div>
        <div className="panel p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-muted">Offline Words Saved</p>
          <p className="font-display text-3xl font-semibold text-text-primary mt-1 tabular-nums">
            {formatCompact(offlineStats.totalWords)}
          </p>
        </div>
        <div className="panel p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-muted">Shared Index Coverage</p>
          <p className="font-display text-3xl font-semibold text-text-primary mt-1 tabular-nums">
            {catalogCount.totalNovels} <span className="text-sm text-cyan font-mono">{catalogCount.totalIndexedChapters} ch</span>
          </p>
        </div>
      </div>

      {/* Full Live Archiver Workspace */}
      <ArchiverWorkspace hideHeader />

      {/* Quick Adapter Status Row */}
      <div className="panel p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-text-primary flex items-center gap-2">
            <ShieldCheck size={17} className="text-cyan" /> Verified Source Adapters
          </h2>
          <Link href="/archiver/detect" className="text-xs font-mono text-cyan inline-flex items-center gap-1 hover:underline">
            Test URL <ArrowUpRight size={13} />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {adapters.map((a) => (
            <div key={a.id} className="rounded-xl bg-bg border border-border-glass p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm text-text-primary">{a.name}</span>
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
              <p className="text-[11px] font-mono text-text-muted truncate">{a.domains.join(", ")}</p>
              {a.health && a.health.totalAttempts > 0 && (
                <p className="text-[10px] font-mono text-text-secondary">
                  {a.health.totalAttempts - a.health.totalFailures}/{a.health.totalAttempts} ok
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </ArchiverShell>
  );
}
