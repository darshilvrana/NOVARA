"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import type { SourceScanRecord } from "@/lib/catalog/types";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

export default function ArchiverHistoryPage() {
  const [scans, setScans] = useState<SourceScanRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/catalog/scans")
      .then((r) => (r.ok ? r.json() : { scans: [] }))
      .then((d: { scans: SourceScanRecord[] }) => {
        if (!active) return;
        setScans(d.scans);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <ArchiverShell
      title="Scan & Archive History"
      description="Review previous source inspections, chapter index updates, and newly discovered chapters across NOVARA."
    >
      {loading ? (
        <div className="text-sm text-text-muted">Loading history…</div>
      ) : scans.length === 0 ? (
        <EmptyState
          icon={History}
          tone="cyan"
          title="No source scans logged yet"
          description="Inspect or archive a novel URL to record scan history."
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {scans.map((s) => (
            <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
      )}
    </ArchiverShell>
  );
}
