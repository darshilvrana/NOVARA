"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PublishShell } from "@/components/publish/PublishShell";
import type { PublishedWork } from "@/lib/publishing/types";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";

export default function EditWorkPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [publicationStatus, setPublicationStatus] = useState<"Ongoing" | "Completed" | "Hiatus">("Ongoing");
  const [workflowStatus, setWorkflowStatus] = useState<"draft" | "published" | "archived">("draft");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/publish/works/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { work: PublishedWork } | null) => {
        if (!active || !d) return;
        setTitle(d.work.title);
        setSynopsis(d.work.synopsis);
        setPublicationStatus(d.work.publicationStatus);
        setWorkflowStatus(d.work.workflowStatus === "published" ? "published" : d.work.workflowStatus === "archived" ? "archived" : "draft");
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/publish/works/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, synopsis, publicationStatus, workflowStatus }),
    });
    if (res.ok) router.push(`/publish/${params.id}/chapters`);
  }

  return (
    <PublishShell title="Edit Work" description="Update metadata and publication visibility.">
      {!loaded ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : (
        <form onSubmit={save} className="panel p-6 space-y-5 max-w-3xl">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-11 bg-bg border border-border-glass rounded-xl px-4 text-sm text-text-primary outline-none" />
          <textarea rows={4} value={synopsis} onChange={(e) => setSynopsis(e.target.value)} className="w-full bg-bg border border-border-glass rounded-xl p-4 text-sm text-text-primary outline-none" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select ariaLabel="Series status" value={publicationStatus} onChange={(v) => setPublicationStatus(v as "Ongoing" | "Completed" | "Hiatus")} options={[{ value: "Ongoing", label: "Ongoing" }, { value: "Completed", label: "Completed" }, { value: "Hiatus", label: "Hiatus" }]} />
            <Select ariaLabel="Visibility" value={workflowStatus} onChange={(v) => setWorkflowStatus(v as "draft" | "published" | "archived")} options={[{ value: "draft", label: "Draft (Private)" }, { value: "published", label: "Published (Public)" }, { value: "archived", label: "Archived" }]} />
          </div>
          <Button type="submit">Save Changes</Button>
        </form>
      )}
    </PublishShell>
  );
}
