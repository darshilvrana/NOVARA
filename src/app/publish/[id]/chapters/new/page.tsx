"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Eye, Save, Send } from "lucide-react";
import { PublishShell } from "@/components/publish/PublishShell";
import { Button } from "@/components/ui/Button";

export default function NewChapterEditorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [rawContent, setRawContent] = useState("");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wordCount = rawContent.trim() ? rawContent.trim().split(/\s+/).length : 0;

  async function submit(status: "draft" | "published") {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/publish/works/${params.id}/chapters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, rawContent, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save chapter.");
        return;
      }
      router.push(`/publish/${params.id}/chapters`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PublishShell
      title="Chapter Editor"
      description="Write plain text paragraphs separated by blank lines. Drafts remain private until published."
      actions={
        <Button size="sm" variant="glass" onClick={() => setPreview((v) => !v)}>
          <Eye size={14} /> {preview ? "Back to Editor" : "Preview"}
        </Button>
      }
    >
      <div className="panel p-6 space-y-5 max-w-4xl">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Chapter title"
            className="flex-1 h-12 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-4 text-base font-medium text-text-primary outline-none"
          />
          <span className="font-mono text-xs text-text-muted shrink-0">
            {wordCount.toLocaleString()} words
          </span>
        </div>

        {preview ? (
          <div className="rounded-xl bg-bg border border-border-glass p-6 sm:p-8 font-serif text-lg leading-relaxed space-y-5 min-h-[360px]">
            <h2 className="font-display text-2xl font-semibold text-center">{title || "Untitled Chapter"}</h2>
            {rawContent
              .split(/\n{2,}/)
              .filter((p) => p.trim())
              .map((p, i) => (
                <p key={i}>{p}</p>
              ))}
          </div>
        ) : (
          <textarea
            rows={16}
            value={rawContent}
            onChange={(e) => setRawContent(e.target.value)}
            placeholder="Start writing your chapter here…&#10;&#10;Separate paragraphs with a blank line."
            className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-5 font-serif text-base leading-relaxed text-text-primary outline-none resize-y"
          />
        )}

        {error && <p className="text-xs text-danger font-mono">{error}</p>}

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" disabled={saving} onClick={() => submit("draft")}>
            <Save size={15} /> Save Draft
          </Button>
          <Button disabled={saving} onClick={() => submit("published")}>
            <Send size={15} /> {saving ? "Publishing…" : "Publish Chapter"}
          </Button>
        </div>
      </div>
    </PublishShell>
  );
}
