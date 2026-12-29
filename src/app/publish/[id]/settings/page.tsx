"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { PublishShell } from "@/components/publish/PublishShell";
import type { PublishedWork } from "@/lib/publishing/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

export default function WorkSettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [work, setWork] = useState<PublishedWork | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/publish/works/${params.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { work: PublishedWork } | null) => {
        if (active && d) setWork(d.work);
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function remove() {
    const res = await fetch(`/api/publish/works/${params.id}`, { method: "DELETE" });
    if (res.ok) router.push("/publish");
  }

  return (
    <PublishShell title="Work Settings" description="Rights declaration and destructive controls.">
      {work && (
        <div className="space-y-5 max-w-2xl">
          <div className="panel p-6 space-y-3">
            <Badge tone={work.kind === "original" ? "arcane" : "cyan"}>{work.kind}</Badge>
            <p className="text-sm text-text-secondary">{work.rightsStatement}</p>
            {work.sourceAttribution && (
              <p className="text-xs font-mono text-text-muted">Attribution: {work.sourceAttribution}</p>
            )}
          </div>
          <div className="panel border-danger/30 p-6 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-danger">Delete Work</h3>
              <p className="text-xs text-text-secondary">Removes this work and all its chapters from NOVARA.</p>
            </div>
            <Button variant="danger" size="sm" onClick={remove}><Trash2 size={14} /> Delete</Button>
          </div>
        </div>
      )}
    </PublishShell>
  );
}
