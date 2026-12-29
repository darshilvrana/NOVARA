"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Sparkles, AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { archiveAPI } from "@/lib/archive/api-client";
import { archiveDB } from "@/lib/archive/db";
import type { ChapterDiscoveryResult, ExtractedMetadata } from "@/lib/scraper/types";
import type { PublicSharedNovelView } from "@/lib/catalog/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { ToggleSwitch } from "@/components/ui/Toggle";

type Mode = "full" | "range" | "latest" | "missing" | "update" | "metadata_only";

function NewArchiveInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [url, setUrl] = useState(params.get("url") || "");
  const [mode, setMode] = useState<Mode>("range");
  const [destination, setDestination] = useState<"library" | "local" | "epub">("library");
  const [registerPublic, setRegisterPublic] = useState(true);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(20);
  const [step, setStep] = useState<"idle" | "inspecting" | "queuing">("idle");
  const [meta, setMeta] = useState<ExtractedMetadata | null>(null);
  const [discovery, setDiscovery] = useState<ChapterDiscoveryResult | null>(null);
  const [sharedMatch, setSharedMatch] = useState<{ novel: PublicSharedNovelView; matchedBy: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function inspect() {
    if (!url.trim()) return;
    setError(null);
    setMeta(null);
    setDiscovery(null);
    setSharedMatch(null);
    setStep("inspecting");
    try {
      const det = await archiveAPI.detect(url.trim());
      const mRes = await fetch("/api/catalog/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: det.url }),
      }).then((r) => r.json());
      if (mRes.matched) setSharedMatch({ novel: mRes.novel, matchedBy: mRes.matchedBy });

      const metaRes = await fetch("/api/archive/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: det.url, registerDiscovery: registerPublic }),
      });
      const metaJson = await metaRes.json();
      if (!metaRes.ok) throw new Error(metaJson.error || "Failed to extract metadata");
      setMeta(metaJson.metadata);

      const chRes = await archiveAPI.discoverChapters(metaJson.metadata.canonicalUrl || det.url);
      setDiscovery(chRes);
      setRangeStart(1);
      setRangeEnd(Math.min(chRes.total, 20) || 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inspection failed.");
    } finally {
      setStep("idle");
    }
  }

  async function launch() {
    if (!meta || !discovery) return;
    setStep("queuing");
    setError(null);
    try {
      let existingUrls: string[] = [];
      let existingHashes: string[] = [];
      const existingNovel = await archiveDB.novels.where("sourceUrl").equals(meta.canonicalUrl).first();
      if (existingNovel?.id !== undefined) {
        const chs = await archiveDB.chapters.where("novelId").equals(existingNovel.id).toArray();
        existingUrls = chs.map((c) => c.url);
        existingHashes = chs.map((c) => c.hash).filter(Boolean);
      }

      let selected = discovery.chapters;
      if (mode === "range") {
        selected = discovery.chapters.slice(Math.max(0, rangeStart - 1), Math.min(discovery.total, rangeEnd));
      } else if (mode === "latest") {
        selected = discovery.chapters.slice(-Math.min(20, discovery.total));
      } else if (mode === "missing" || mode === "update") {
        const urlSet = new Set(existingUrls);
        selected = discovery.chapters.filter((c) => !urlSet.has(c.url));
      }

      if (mode === "metadata_only") {
        setStep("idle");
        router.push("/browse?kind=external_discovery");
        return;
      }

      if (selected.length === 0) {
        setError("No missing or selected chapters remain to archive.");
        setStep("idle");
        return;
      }

      const res = await fetch("/api/archive/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: meta.canonicalUrl,
          archiveMode: mode,
          destination,
          registerPublicDiscovery: registerPublic,
          novelInfo: {
            title: meta.title,
            author: meta.author,
            coverUrl: meta.coverUrl,
            description: meta.description,
            genres: meta.genres,
            status: meta.status,
          },
          chapters: selected.slice(0, 500),
          options: {
            incremental: true,
            existingUrls,
            existingHashes,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to start archive job");
      router.push(`/archiver/${json.jobId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start job");
      setStep("idle");
    }
  }

  return (
    <ArchiverShell
      title="New Archive Workflow"
      description="Inspect a source URL, compare with Shared Archive Intelligence, select your archive mode and private destination, and launch."
    >
      <div className="panel p-6 space-y-6 max-w-4xl">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.wuxiabox.com/novel/..."
            className="flex-1 h-12 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-4 font-mono text-sm text-text-primary outline-none"
          />
          <Button size="lg" disabled={!url.trim() || step !== "idle"} onClick={inspect}>
            <Sparkles size={16} /> {step === "inspecting" ? "Inspecting…" : "Inspect"}
          </Button>
        </div>

        <ToggleSwitch
          checked={registerPublic}
          onChange={setRegisterPublic}
          label="Register public discovery listing (metadata only)"
          description="Adds or updates an External Source card in Browse so others can discover the novel. Your private chapter text is NEVER shared."
        />

        {error && (
          <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-center gap-2">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {sharedMatch && (
          <div className="rounded-xl bg-cyan/8 border border-cyan/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-cyan flex items-center gap-1.5">
                <CheckCircle2 size={13} /> NOVARA has already indexed this novel ({sharedMatch.matchedBy})
              </p>
              <p className="text-sm font-medium text-text-primary mt-0.5">
                {sharedMatch.novel.title} — {sharedMatch.novel.totalIndexedChapters} indexed chapters
              </p>
            </div>
            <Link href={`/catalog/${sharedMatch.novel.slug}`}>
              <Button size="sm" variant="glass">View Listing</Button>
            </Link>
          </div>
        )}

        {meta && discovery && (
          <div className="space-y-5 pt-4 border-t border-border-glass">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-semibold text-text-primary">{meta.title}</h2>
                <Badge tone="cyan">{discovery.adapterName}</Badge>
                <Badge tone="arcane">{discovery.total} chapters</Badge>
              </div>
              <p className="text-xs font-mono text-text-muted">by {meta.author} · {meta.status}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-text-muted">Archive Mode</span>
                <Select
                  ariaLabel="Archive mode"
                  value={mode}
                  onChange={(v) => setMode(v as Mode)}
                  options={[
                    { value: "range", label: "Chapter Range", description: "Choose start and end chapter" },
                    { value: "full", label: "Full Archive", description: "Up to 500 chapters per job" },
                    { value: "latest", label: "Latest Chapters", description: "Most recent 20 chapters" },
                    { value: "missing", label: "Missing Chapters", description: "Only chapters not in your offline archive" },
                    { value: "update", label: "Update Existing Archive", description: "Fetch newly discovered chapters" },
                    { value: "metadata_only", label: "Metadata Only", description: "Register discovery listing only" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-text-muted">Destination</span>
                <Select
                  ariaLabel="Archive destination"
                  value={destination}
                  onChange={(v) => setDestination(v as "library" | "local" | "epub")}
                  options={[
                    { value: "library", label: "Private NOVARA Library", description: "Offline IndexedDB + Reader" },
                    { value: "local", label: "Local Archive Only", description: "Store privately in browser" },
                    { value: "epub", label: "Prepare for EPUB Export", description: "Save then open in EPUB Studio" },
                  ]}
                />
              </div>
            </div>

            {mode === "range" && discovery.total > 0 && (
              <div className="flex flex-wrap items-end gap-4">
                <NumberStepper label="From ch" min={1} max={discovery.total} value={rangeStart} onChange={setRangeStart} className="w-[140px]" />
                <NumberStepper label="To ch" min={rangeStart} max={discovery.total} value={rangeEnd} onChange={setRangeEnd} className="w-[140px]" />
              </div>
            )}

            <Button size="lg" disabled={step === "queuing"} onClick={launch}>
              <Download size={16} /> {step === "queuing" ? "Launching…" : mode === "metadata_only" ? "View Public Listing" : "Start Archive Job"}
            </Button>
          </div>
        )}
      </div>
    </ArchiverShell>
  );
}

export default function NewArchivePage() {
  return (
    <Suspense fallback={<div className="container-archive py-14 text-sm text-text-muted">Loading…</div>}>
      <NewArchiveInner />
    </Suspense>
  );
}
