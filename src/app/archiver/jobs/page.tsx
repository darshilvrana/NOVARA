"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, ArrowUpRight, Play, Pause, RotateCcw, Trash2, ListChecks, Info } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { archiveAPI } from "@/lib/archive/api-client";
import type { ArchiveJobSummary } from "@/lib/scraper/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

export default function ArchiverJobsPage() {
  const [jobs, setJobs] = useState<ArchiveJobSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const r = await archiveAPI.listJobs();
      setJobs(r.jobs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    archiveAPI.listJobs().then((r) => {
      if (!active) return;
      setJobs(r.jobs);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function act(id: string, action: "pause" | "resume" | "cancel" | "retry" | "delete") {
    if (action === "delete") await archiveAPI.deleteJob(id);
    else await archiveAPI.jobAction(id, action);
    load();
  }

  return (
    <ArchiverShell
      title="Archive Jobs"
      description="Monitor active, paused, completed, and failed archive jobs. Open any job to inspect chapter coverage and retry failures."
      actions={
        <Button size="sm" variant="glass" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </Button>
      }
    >
      {jobs.some((j) => j.status === "pending") && (
        <div className="rounded-2xl bg-gold/10 border border-gold/30 px-5 py-3.5 text-xs text-text-secondary flex items-start gap-3">
          <Info size={16} className="text-gold shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-text-primary">Queued jobs require a running worker:</strong> On Vercel without a deployed background worker, PostgreSQL jobs stay <code className="font-mono text-gold">pending</code> until processed locally (<code className="font-mono">npm run dev:worker</code>) or by a future dedicated worker. You can also import EPUB/HTML/TXT files or paste chapters directly inside <Link href="/archiver/new?tab=file" className="text-cyan underline">Guided Import</Link>.
          </p>
        </div>
      )}
      {loading ? (
        <div className="text-sm text-text-muted">Loading jobs…</div>
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          tone="cyan"
          title="No archive jobs recorded"
          description="Start a new archive from the Universal Novel Archiver hub or guided import workflow."
          action={<Link href="/archiver/new"><Button>Start New Archive</Button></Link>}
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {jobs.map((job) => {
            const pct = job.progress.total
              ? Math.round(((job.progress.completed + job.progress.skipped) / job.progress.total) * 100)
              : 0;
            return (
              <div key={job.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/archiver/${job.id}`} className="font-display text-lg font-semibold text-text-primary hover:text-cyan truncate">
                      {job.novelInfo.title}
                    </Link>
                    <Badge
                      tone={
                        job.status === "completed"
                          ? "success"
                          : job.status === "failed" || job.status === "cancelled"
                          ? "danger"
                          : job.status === "paused"
                          ? "gold"
                          : "cyan"
                      }
                    >
                      {job.status}
                    </Badge>
                    <Badge>{job.adapterName}</Badge>
                  </div>
                  <p className="text-xs font-mono text-text-muted">
                    {job.progress.completed} saved · {job.progress.skipped} skipped · {job.progress.failed} failed / {job.progress.total} ({pct}%) · {timeAgo(job.updatedAt)}
                  </p>
                  <div className="w-full max-w-md h-1.5 rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        background: job.status === "completed" ? "var(--gr)" : job.status === "failed" ? "var(--re)" : "var(--grad-arcane)",
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {job.status === "running" && (
                    <Button size="sm" variant="glass" onClick={() => act(job.id, "pause")}><Pause size={13} /> Pause</Button>
                  )}
                  {job.status === "paused" && (
                    <Button size="sm" variant="glass" onClick={() => act(job.id, "resume")}><Play size={13} /> Resume</Button>
                  )}
                  {job.progress.failed > 0 && (
                    <Button size="sm" variant="outline" onClick={() => act(job.id, "retry")}><RotateCcw size={13} /> Retry</Button>
                  )}
                  <Link href={`/archiver/${job.id}`}>
                    <Button size="sm">Manage <ArrowUpRight size={13} /></Button>
                  </Link>
                  <button
                    type="button"
                    onClick={() => act(job.id, "delete")}
                    aria-label="Delete job"
                    className="p-2 rounded-lg bg-danger/10 border border-danger/25 text-danger cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ArchiverShell>
  );
}
