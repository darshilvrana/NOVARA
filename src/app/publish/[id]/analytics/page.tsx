"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PublishShell } from "@/components/publish/PublishShell";
import type { PublishedChapter, PublishedWork } from "@/lib/publishing/types";

export default function WorkAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const [work, setWork] = useState<PublishedWork | null>(null);
  const [chapters, setChapters] = useState<PublishedChapter[]>([]);

  useEffect(() => {
    let active = true;
    fetch(`/api/publish/works/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { work: PublishedWork; chapters: PublishedChapter[] } | null) => {
        if (!active || !d) return;
        setWork(d.work);
        setChapters(d.chapters);
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  const totalWords = chapters.reduce((s, c) => s + c.wordCount, 0);

  return (
    <PublishShell title={`Analytics — ${work?.title || ""}`} description="Genuine metrics computed from persisted work and chapter data.">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Views</p><p className="font-display text-3xl font-semibold mt-1">{work?.views ?? 0}</p></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Chapters</p><p className="font-display text-3xl font-semibold mt-1">{chapters.length}</p></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Published</p><p className="font-display text-3xl font-semibold mt-1">{chapters.filter((c) => c.status === "published").length}</p></div>
        <div className="panel p-5"><p className="text-[10px] font-mono uppercase text-text-muted">Total Words</p><p className="font-display text-3xl font-semibold mt-1">{totalWords.toLocaleString()}</p></div>
      </div>
    </PublishShell>
  );
}
