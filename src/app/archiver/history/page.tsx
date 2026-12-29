"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { History, FileDown, Archive } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { archiveDB, type ArchiveEPUBExport, type ArchiveHistoryEntry } from "@/lib/archive/db";
import type { SourceScanRecord } from "@/lib/catalog/types";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn, timeAgo } from "@/lib/utils";

type HistoryTab = "all" | "scans" | "local" | "exports";

export default function ArchiverHistoryPage() {
  const [tab, setTab] = useState<HistoryTab>("all");
  const [scans, setScans] = useState<SourceScanRecord[]>([]);
  const [localHistory, setLocalHistory] = useState<ArchiveHistoryEntry[]>([]);
  const [exportsList, setExportsList] = useState<ArchiveEPUBExport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/catalog/scans")
        .then((r) => (r.ok ? r.json() : { scans: [] }))
        .catch(() => ({ scans: [] })),
      archiveDB.history.orderBy("timestamp").reverse().limit(100).toArray().catch(() => []),
      archiveDB.epubExports.orderBy("createdAt").reverse().limit(50).toArray().catch(() => []),
    ]).then(([scanRes, hist, exp]) => {
      if (!active) return;
      setScans(scanRes.scans || []);
      setLocalHistory(hist);
      setExportsList(exp);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const hasAny = scans.length > 0 || localHistory.length > 0 || exportsList.length > 0;

  return (
    <ArchiverShell
      title="Archive & Export History"
      description="Inspect previous source URL scans, private IndexedDB archive actions, and generated EPUB 3 exports."
    >
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-surface-1 border border-border-glass w-fit">
        {[
          { id: "all" as const, label: `All (${scans.length + localHistory.length + exportsList.length})` },
          { id: "scans" as const, label: `Source Scans (${scans.length})` },
          { id: "local" as const, label: `Local Archive (${localHistory.length})` },
          { id: "exports" as const, label: `EPUB Exports (${exportsList.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "px-4 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer",
              tab === t.id
                ? "bg-cyan/15 text-cyan border border-cyan/35"
                : "text-text-secondary hover:text-text-primary border border-transparent"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-sm text-text-muted">Loading history…</div>
      ) : !hasAny ? (
        <EmptyState
          icon={History}
          tone="cyan"
          title="No history recorded yet"
          description="Inspect a novel URL, import an EPUB/HTML/TXT file, or export an EPUB 3 book to see activity here."
        />
      ) : (
        <div className="space-y-6">
          {(tab === "all" || tab === "exports") && exportsList.length > 0 && (
            <section className="panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-border-glass bg-surface-2/60 flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan">
                <FileDown size={14} /> EPUB 3 Exports
              </div>
              <div className="divide-y divide-border-glass">
                {exportsList.map((e) => (
                  <div key={e.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">{e.filename}</p>
                      <p className="text-xs font-mono text-text-muted">
                        {e.novelTitle} · {e.chapterCount} ch · {Math.round(e.sizeBytes / 1024)} KB · {timeAgo(e.createdAt)}
                      </p>
                    </div>
                    <Badge tone="success">EPUB 3</Badge>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(tab === "all" || tab === "local") && localHistory.length > 0 && (
            <section className="panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-border-glass bg-surface-2/60 flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-text-secondary">
                <Archive size={14} /> Private Local Archive Log (IndexedDB)
              </div>
              <div className="divide-y divide-border-glass">
                {localHistory.map((h) => (
                  <div key={h.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={h.action === "deleted" ? "danger" : h.action === "exported" ? "success" : "cyan"}>
                          {h.action}
                        </Badge>
                        {h.novelTitle && <span className="text-sm font-medium text-text-primary truncate">{h.novelTitle}</span>}
                      </div>
                      <p className="text-xs text-text-secondary">{h.detail}</p>
                    </div>
                    <span className="text-xs font-mono text-text-muted shrink-0">{timeAgo(h.timestamp)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(tab === "all" || tab === "scans") && scans.length > 0 && (
            <section className="panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-border-glass bg-surface-2/60 flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-text-secondary">
                <History size={14} /> Source URL Scans
              </div>
              <div className="divide-y divide-border-glass">
                {scans.map((s) => (
                  <div key={s.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="cyan">{s.adapterName}</Badge>
                        <Badge tone={s.status === "ok" ? "success" : "danger"}>{s.status}</Badge>
                        <span className="text-xs font-mono text-text-muted">{timeAgo(s.scannedAt)}</span>
                      </div>
                      <p className="text-xs font-mono text-text-secondary truncate">{s.sourceUrl}</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                      <span className="text-text-primary">{s.chaptersFound} found</span>
                      <span className="text-success">+{s.newChapters} new</span>
                      <Link href="/archiver/jobs" className="text-cyan hover:underline">Jobs →</Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </ArchiverShell>
  );
}
