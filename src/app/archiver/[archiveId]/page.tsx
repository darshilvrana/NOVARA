"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookMarked,
  FileDown,
  RotateCcw,
  Trash2,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { archiveAPI } from "@/lib/archive/api-client";
import { saveArchivedChapters, upsertArchivedNovel } from "@/lib/archive/db";
import type { ArchiveJobRecord } from "@/lib/scraper/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { timeAgo } from "@/lib/utils";

type SafeJobDetail = Omit<ArchiveJobRecord, "chapters"> & {
  chapters: Omit<ArchiveJobRecord["chapters"][number], "content">[];
};

export default function ArchiveDetailPage() {
  const params = useParams<{ archiveId: string }>();
  const router = useRouter();
  const [job, setJob] = useState<SafeJobDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNovelId, setSavedNovelId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    archiveAPI
      .getJob(params.archiveId)
      .then((d) => {
        if (active) setJob(d.job);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Archive job not found");
      });
    return () => {
      active = false;
    };
  }, [params.archiveId]);

  async function handleSave() {
    if (!job) return;
    setSaving(true);
    try {
      const { chapters } = await archiveAPI.getJobChapters(job.id);
      const { id } = await upsertArchivedNovel({
        title: job.novelInfo.title,
        author: job.novelInfo.author,
        description: job.novelInfo.description || "",
        coverUrl: job.novelInfo.coverUrl || "",
        genres: job.novelInfo.genres || [],
        status: job.novelInfo.status || "Unknown",
        language: "en",
        sourceUrl: job.sourceUrl,
        adapterId: job.adapterId,
        adapterName: job.adapterName,
      });
      const res = await saveArchivedChapters(id, chapters);
      setSavedNovelId(id);
      setNotice(`Saved ${res.added} chapter(s) into your private IndexedDB archive (${res.skippedDuplicates} duplicates skipped).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to save chapters.");
    } finally {
      setSaving(false);
    }
  }

  if (error) {
    return (
      <ArchiverShell title="Archive Details" description="Manage an individual archive job.">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="Archive not accessible"
          description={error}
          action={<Link href="/archiver/jobs"><Button variant="outline">Back to Jobs</Button></Link>}
        />
      </ArchiverShell>
    );
  }

  if (!job) {
    return <ArchiverShell title="Archive Details" description="Loading archive…"><div className="text-sm text-text-muted">Loading…</div></ArchiverShell>;
  }

  const pct = job.progress.total
    ? Math.round(((job.progress.completed + job.progress.skipped) / job.progress.total) * 100)
    : 0;

  return (
    <ArchiverShell
      title={job.novelInfo.title}
      description={`Archived from ${job.adapterName} · ${job.progress.completed} saved, ${job.progress.skipped} skipped, ${job.progress.failed} failed out of ${job.progress.total} chapter(s).`}
      actions={
        <>
          <Link href="/archiver/jobs">
            <Button size="sm" variant="ghost"><ArrowLeft size={14} /> All Jobs</Button>
          </Link>
          <a href={job.sourceUrl} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline"><ExternalLink size={14} /> Source</Button>
          </a>
          {job.progress.failed > 0 && (
            <Button
              size="sm"
              variant="glass"
              onClick={async () => {
                await archiveAPI.jobAction(job.id, "retry");
                const r = await archiveAPI.getJob(job.id);
                setJob(r.job);
              }}
            >
              <RotateCcw size={14} /> Retry Failed
            </Button>
          )}
          <Button size="sm" disabled={saving || job.progress.completed === 0} onClick={handleSave}>
            <BookMarked size={14} /> {saving ? "Saving…" : "Save to Library"}
          </Button>
          {savedNovelId && (
            <Link href={`/epub?novelId=${savedNovelId}`}>
              <Button size="sm" variant="glass"><FileDown size={14} /> Build EPUB</Button>
            </Link>
          )}
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              await archiveAPI.deleteJob(job.id);
              router.push("/archiver/jobs");
            }}
          >
            <Trash2 size={14} /> Delete
          </Button>
        </>
      }
    >
      {notice && (
        <div className="rounded-xl bg-cyan/10 border border-cyan/30 px-4 py-3 text-sm text-text-primary">
          {notice}
        </div>
      )}

      {job.status === "pending" && (
        <div className="rounded-xl bg-gold/10 border border-gold/30 px-4 py-3 text-xs text-text-secondary leading-relaxed">
          <strong className="text-text-primary">Pending worker execution:</strong> This job is saved in the database queue and waits for a running worker (<code className="font-mono">npm run dev:worker</code> locally or a future dedicated worker). For immediate offline archiving on Vercel, use <Link href="/archiver/new?tab=file" className="text-cyan underline">EPUB/HTML/TXT Import</Link> or <Link href="/archiver/new?tab=paste" className="text-cyan underline">Paste Chapters</Link>.
        </div>
      )}

      {job.error && (
        <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-xs text-danger leading-relaxed">
          <strong>Job Error:</strong> {job.error}
        </div>
      )}

      {/* Summary bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Status</p><div className="mt-2"><Badge tone={job.status === "completed" ? "success" : job.status === "failed" ? "danger" : "cyan"}>{job.status}</Badge></div></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Coverage</p><p className="font-display text-2xl font-semibold mt-1">{pct}%</p></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Mode / Destination</p><p className="font-mono text-xs mt-2 capitalize">{job.archiveMode || "range"} → {job.destination || "library"}</p></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Last Updated</p><p className="font-mono text-xs mt-2">{timeAgo(job.updatedAt)}</p></div>
      </div>

      {/* Chapter status table */}
      <div className="panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-glass bg-surface-2/60 font-display text-sm font-semibold text-text-primary">
          Chapter Breakdown ({job.chapters.length})
        </div>
        <div className="max-h-[480px] overflow-y-auto divide-y divide-border-glass/60">
          {job.chapters.map((ch) => (
            <div key={ch.index} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-text-primary truncate">
                  <span className="font-mono text-text-muted mr-2">Ch. {ch.number}</span>
                  {ch.title}
                </p>
                {ch.error && <p className="text-xs font-mono text-danger truncate mt-0.5">{ch.error}</p>}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {ch.wordCount ? (
                  <span className="text-xs font-mono text-text-muted">{ch.wordCount.toLocaleString()} w</span>
                ) : null}
                <Badge
                  tone={
                    ch.status === "completed"
                      ? "success"
                      : ch.status === "failed"
                      ? "danger"
                      : ch.status === "skipped"
                      ? "gold"
                      : "cyan"
                  }
                >
                  {ch.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </div>
    </ArchiverShell>
  );
}
