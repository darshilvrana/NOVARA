"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlusCircle, BookText, ArrowUpRight } from "lucide-react";
import { PublishShell } from "@/components/publish/PublishShell";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";

interface WorkRow {
  id: string;
  slug: string;
  title: string;
  kind: "original" | "authorized_import";
  workflowStatus: string;
  publicationStatus: string;
  views: number;
  chapterCount: number;
  publishedChapterCount: number;
}

export default function PublishDashboardPage() {
  const { user, hydrated } = useAccountStore();
  const [works, setWorks] = useState<WorkRow[]>([]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/publish/works?scope=mine")
      .then((r) => (r.ok ? r.json() : { works: [] }))
      .then((d: { works: WorkRow[] }) => {
        if (active) setWorks(d.works);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <PublishShell
      title="Community Publishing"
      description="Publish your own original fiction or authorized imported works directly to NOVARA's public catalog and reader."
      actions={
        <Link href="/publish/new">
          <Button size="sm"><PlusCircle size={14} /> New Work</Button>
        </Link>
      }
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard
          title="Creator Studio"
          description="Sign in to publish original stories, manage chapters, declare rights, and view genuine reader activity."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Total Works</p><p className="font-display text-3xl font-semibold mt-1">{works.length}</p></div>
            <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Published Works</p><p className="font-display text-3xl font-semibold mt-1">{works.filter((w) => w.workflowStatus === "published").length}</p></div>
            <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Total Chapters</p><p className="font-display text-3xl font-semibold mt-1">{works.reduce((s, w) => s + w.chapterCount, 0)}</p></div>
            <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Total Reads</p><p className="font-display text-3xl font-semibold mt-1">{works.reduce((s, w) => s + w.views, 0)}</p></div>
          </div>

          {works.length === 0 ? (
            <EmptyState
              icon={BookText}
              title="No works created yet"
              description="Start your first original novel or authorized import. Drafts stay private until you publish."
              action={<Link href="/publish/new"><Button><PlusCircle size={15} /> Create First Work</Button></Link>}
            />
          ) : (
            <div className="panel divide-y divide-border-glass">
              {works.map((w) => (
                <div key={w.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-text-primary truncate">{w.title}</h2>
                      <Badge tone={w.kind === "original" ? "arcane" : "cyan"}>
                        {w.kind === "original" ? "Original Work" : "Authorized Import"}
                      </Badge>
                      <Badge tone={w.workflowStatus === "published" ? "success" : "gold"}>
                        {w.workflowStatus}
                      </Badge>
                    </div>
                    <p className="text-xs font-mono text-text-muted">
                      {w.publishedChapterCount}/{w.chapterCount} published ch · {w.views} reads
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Link href={`/publish/${w.id}/chapters`}><Button size="sm" variant="glass">Chapters</Button></Link>
                    <Link href={`/publish/${w.id}/edit`}><Button size="sm" variant="outline">Edit</Button></Link>
                    {w.workflowStatus === "published" && (
                      <Link href={`/catalog/${w.slug}`}><Button size="sm">View <ArrowUpRight size={13} /></Button></Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </PublishShell>
  );
}
