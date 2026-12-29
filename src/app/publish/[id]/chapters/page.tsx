"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PlusCircle, Trash2, BarChart3, Settings, Edit3 } from "lucide-react";
import { PublishShell } from "@/components/publish/PublishShell";
import type { PublishedChapter, PublishedWork } from "@/lib/publishing/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

export default function WorkChaptersPage() {
  const params = useParams<{ id: string }>();
  const [work, setWork] = useState<PublishedWork | null>(null);
  const [chapters, setChapters] = useState<PublishedChapter[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/publish/works/${encodeURIComponent(params.id)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Unable to load work");
        return r.json();
      })
      .then((d: { work: PublishedWork; chapters: PublishedChapter[] }) => {
        if (!active) return;
        setWork(d.work);
        setChapters(d.chapters);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Error");
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function togglePublish(ch: PublishedChapter) {
    const next = ch.status === "published" ? "draft" : "published";
    const res = await fetch(`/api/publish/works/${params.id}/chapters/${ch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      const d = await res.json();
      setChapters((prev) => prev.map((c) => (c.id === ch.id ? d.chapter : c)));
    }
  }

  async function remove(chId: string) {
    const res = await fetch(`/api/publish/works/${params.id}/chapters/${chId}`, { method: "DELETE" });
    if (res.ok) setChapters((prev) => prev.filter((c) => c.id !== chId));
  }

  if (error) {
    return <PublishShell title="Chapters" description={error}><div /></PublishShell>;
  }

  return (
    <PublishShell
      title={work?.title || "Chapters"}
      description="Write, publish, unpublish, and manage chapters for this work."
      actions={
        <>
          <Link href={`/publish/${params.id}/chapters/new`}>
            <Button size="sm"><PlusCircle size={14} /> New Chapter</Button>
          </Link>
          <Link href={`/publish/${params.id}/edit`}>
            <Button size="sm" variant="glass"><Edit3 size={14} /> Edit</Button>
          </Link>
          <Link href={`/publish/${params.id}/analytics`}>
            <Button size="sm" variant="outline"><BarChart3 size={14} /> Analytics</Button>
          </Link>
          <Link href={`/publish/${params.id}/settings`}>
            <Button size="sm" variant="ghost"><Settings size={14} /> Settings</Button>
          </Link>
        </>
      }
    >
      {chapters.length === 0 ? (
        <EmptyState
          icon={PlusCircle}
          title="No chapters yet"
          description="Write your first chapter to make it readable on NOVARA."
          action={<Link href={`/publish/${params.id}/chapters/new`}><Button>Write Chapter 1</Button></Link>}
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {chapters.map((ch) => (
            <div key={ch.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-text-muted">Ch. {ch.number}</span>
                  <h3 className="font-medium text-sm text-text-primary truncate">{ch.title}</h3>
                  <Badge tone={ch.status === "published" ? "success" : "gold"}>{ch.status}</Badge>
                </div>
                <p className="text-xs font-mono text-text-muted">
                  {ch.wordCount.toLocaleString()} words · rev {ch.revisionCount}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="glass" onClick={() => togglePublish(ch)}>
                  {ch.status === "published" ? "Unpublish" : "Publish"}
                </Button>
                <button
                  type="button"
                  onClick={() => remove(ch.id)}
                  className="p-2 rounded-lg bg-danger/10 border border-danger/25 text-danger cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </PublishShell>
  );
}
