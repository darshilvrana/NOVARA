"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlusCircle, FileDown, ShieldCheck, ArrowUpRight, FileUp, ClipboardPaste, Info } from "lucide-react";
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
          <Link href="/archiver/new?tab=file">
            <Button size="sm" variant="glass"><FileUp size={14} /> Import File</Button>
          </Link>
          <Link href="/archiver/new?tab=paste">
            <Button size="sm" variant="glass"><ClipboardPaste size={14} /> Paste Chapters</Button>
          </Link>
          <Link href="/epub">
            <Button size="sm" variant="outline"><FileDown size={14} /> EPUB 3 Studio</Button>
          </Link>
        </>
      }
    >
      {/* Architecture & Privacy Disclosure */}
      <div className="rounded-2xl bg-cyan/6 border border-cyan/25 px-5 py-3.5 text-xs text-text-secondary flex items-start gap-3">
        <Info size={16} className="text-cyan shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-text-primary">Private Offline-First Mode:</strong> Personal chapters, EPUB/HTML/TXT imports, and generated EPUB 3 files live privately in your browser&apos;s IndexedDB (cloud object storage is disabled). No separate cloud background worker is deployed on Vercel yet — server-queued URL jobs remain <code className="font-mono text-cyan">pending</code> until processed by a worker.
        </p>
      </div>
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
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-sm text-text-primary truncate">{a.name}</span>
                  <span className="text-[10px] font-mono text-text-muted">v{a.version}</span>
                </div>
                <Badge
                  tone={
                    a.compatibility?.state === "supported_accessible"
                      ? "success"
                      : a.compatibility?.state === "supported_login_restricted" ||
                        a.compatibility?.state === "temporarily_unavailable"
                      ? "danger"
                      : a.compatibility?.state === "partial_availability" ||
                        a.compatibility?.state === "layout_changed"
                      ? "gold"
                      : "neutral"
                  }
                >
                  {a.compatibility?.label ?? a.health?.status ?? "untested"}
                </Badge>
              </div>
              <p className="text-[11px] text-text-muted leading-snug line-clamp-2">
                {a.compatibility?.reason ?? a.description}
              </p>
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
