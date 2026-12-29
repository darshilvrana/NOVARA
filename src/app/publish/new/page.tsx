"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, PlusCircle } from "lucide-react";
import { PublishShell } from "@/components/publish/PublishShell";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { ALL_GENRES } from "@/lib/data/novels";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";

export default function NewWorkPage() {
  const { user, hydrated } = useAccountStore();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"original" | "authorized_import">("original");
  const [synopsis, setSynopsis] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [language, setLanguage] = useState("English");
  const [publicationStatus, setPublicationStatus] = useState<"Ongoing" | "Completed" | "Hiatus">("Ongoing");
  const [rightsStatement, setRightsStatement] = useState("");
  const [sourceAttribution, setSourceAttribution] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [publishNow, setPublishNow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!rightsConfirmed) {
      setError("Please confirm you own or hold valid rights to publish this work.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/publish/works", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          kind,
          synopsis,
          genres,
          language,
          publicationStatus,
          rightsConfirmed,
          rightsStatement,
          sourceAttribution,
          publishNow,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to create work.");
        return;
      }
      router.push(`/publish/${json.work.id}/chapters`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublishShell
      title="Create New Work"
      description="Declare ownership or redistribution rights before creating an Original Work or Authorized Import."
    >
      {!hydrated ? (
        <div className="text-sm text-text-muted">Loading…</div>
      ) : !user ? (
        <AuthRequiredCard />
      ) : (
        <form onSubmit={submit} className="panel p-6 space-y-6 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Title</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Your novel title"
                className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-4 text-sm text-text-primary outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Work Type</span>
              <Select
                ariaLabel="Work type"
                value={kind}
                onChange={(v) => setKind(v as "original" | "authorized_import")}
                options={[
                  { value: "original", label: "Original Work", description: "Created by you" },
                  { value: "authorized_import", label: "Authorized Import", description: "Licensed / permission granted" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Status</span>
              <Select
                ariaLabel="Publication status"
                value={publicationStatus}
                onChange={(v) => setPublicationStatus(v as "Ongoing" | "Completed" | "Hiatus")}
                options={[
                  { value: "Ongoing", label: "Ongoing" },
                  { value: "Completed", label: "Completed" },
                  { value: "Hiatus", label: "Hiatus" },
                ]}
              />
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Synopsis</span>
            <textarea
              rows={4}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="Write a compelling synopsis for readers…"
              className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-4 text-sm text-text-primary outline-none resize-y"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-mono uppercase tracking-wider text-text-muted block">Genres ({genres.length}/6)</span>
            <div className="flex flex-wrap gap-2">
              {ALL_GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() =>
                    setGenres((prev) =>
                      prev.includes(g) ? prev.filter((x) => x !== g) : prev.length < 6 ? [...prev, g] : prev
                    )
                  }
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs border cursor-pointer transition-colors",
                    genres.includes(g) ? "bg-arcane/18 border-arcane-soft text-arcane-soft" : "bg-bg border-border-glass text-text-secondary"
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Language</span>
              <input value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full h-10 bg-bg border border-border-glass rounded-xl px-3.5 text-sm text-text-primary outline-none" />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Source Attribution (optional)</span>
              <input value={sourceAttribution} onChange={(e) => setSourceAttribution(e.target.value)} placeholder="Original publisher or link" className="w-full h-10 bg-bg border border-border-glass rounded-xl px-3.5 text-sm text-text-primary outline-none" />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Rights Declaration / License Note</span>
            <textarea
              rows={2}
              value={rightsStatement}
              onChange={(e) => setRightsStatement(e.target.value)}
              placeholder="Explain ownership, Creative Commons license, or permission to publish…"
              className="w-full bg-bg border border-border-glass rounded-xl p-3.5 text-sm text-text-primary outline-none"
            />
          </label>

          <div className="rounded-xl bg-bg border border-border-glass p-4 space-y-3">
            <Checkbox
              checked={rightsConfirmed}
              onChange={setRightsConfirmed}
              label="I confirm I own or am legally authorized to publish this work."
              description="Possessing a privately archived copy does NOT grant publication rights."
            />
            <Checkbox
              checked={publishNow}
              onChange={setPublishNow}
              label="Publish to NOVARA public catalog immediately"
              description="Otherwise saved privately as a Draft."
            />
          </div>

          {error && (
            <p className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-2.5 text-xs text-danger flex items-center gap-2">
              <AlertTriangle size={14} /> {error}
            </p>
          )}

          <Button type="submit" size="lg" disabled={submitting}>
            <PlusCircle size={16} /> {submitting ? "Creating…" : "Create Work & Add Chapters"}
          </Button>
        </form>
      )}
    </PublishShell>
  );
}
