"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Download,
  Link2,
  FileUp,
  ClipboardPaste,
  ShieldAlert,
  BookOpen,
  FileDown,
} from "lucide-react";
import { ArchiverShell } from "@/components/archiver/ArchiverShell";
import { archiveAPI, ArchiveAPIError } from "@/lib/archive/api-client";
import {
  archiveDB,
  importArchiveBackup,
  saveArchivedChapters,
  upsertArchivedNovel,
} from "@/lib/archive/db";
import {
  parseNovelFile,
  parsePastedContent,
  type ImportedNovelPayload,
} from "@/lib/archive/file-importer";
import type { AdapterInfo, ChapterDiscoveryResult, ExtractedMetadata } from "@/lib/scraper/types";
import type { PublicSharedNovelView } from "@/lib/catalog/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";

type Mode = "full" | "range" | "latest" | "missing" | "update" | "metadata_only";
type ImportTab = "url" | "file" | "paste";

function NewArchiveInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialTab = params.get("tab");
  const [tab, setTab] = useState<ImportTab>(
    initialTab === "file" ? "file" : initialTab === "paste" ? "paste" : "url"
  );

  // URL import state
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
  const [restrictedAdapter, setRestrictedAdapter] = useState<AdapterInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  // File & Paste import state
  const [dragActive, setDragActive] = useState(false);
  const [autoSplit, setAutoSplit] = useState(true);
  const [importedPreview, setImportedPreview] = useState<ImportedNovelPayload | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [savedInfo, setSavedInfo] = useState<{ novelId: number; added: number; skipped: number } | null>(null);

  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteAuthor, setPasteAuthor] = useState("");
  const [pasteChapterTitle, setPasteChapterTitle] = useState("");
  const [pasteLanguage, setPasteLanguage] = useState("en");
  const [pasteBody, setPasteBody] = useState("");

  async function inspect() {
    if (!url.trim()) return;
    setError(null);
    setMeta(null);
    setDiscovery(null);
    setSharedMatch(null);
    setRestrictedAdapter(null);
    setStep("inspecting");
    try {
      const det = await archiveAPI.detect(url.trim());
      if (det.adapter.compatibility.state === "supported_login_restricted") {
        setRestrictedAdapter(det.adapter);
      }

      const mRes = (await fetch("/api/catalog/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: det.url }),
      })
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))) as {
        matched?: boolean;
        novel?: PublicSharedNovelView;
        matchedBy?: string;
      };
      if (mRes.matched && mRes.novel) {
        setSharedMatch({ novel: mRes.novel, matchedBy: mRes.matchedBy || "url" });
      }

      const metaRes = await fetch("/api/archive/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: det.url, registerDiscovery: registerPublic }),
      });
      const metaJson = await metaRes.json();
      if (!metaRes.ok) {
        if (metaJson.adapter) setRestrictedAdapter(metaJson.adapter);
        throw new Error(metaJson.error || "Failed to extract metadata");
      }
      setMeta(metaJson.metadata);

      const chRes = await archiveAPI.discoverChapters(metaJson.metadata.canonicalUrl || det.url);
      setDiscovery(chRes);
      setRangeStart(1);
      setRangeEnd(Math.min(chRes.total, 20) || 1);
    } catch (err) {
      if (err instanceof ArchiveAPIError && err.adapter) {
        setRestrictedAdapter(err.adapter);
      }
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

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setImportedPreview(null);
    setSavedInfo(null);
    setImportBusy(true);
    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text();
        const res = await importArchiveBackup(text);
        setSavedInfo({ novelId: 0, added: res.chapters, skipped: 0 });
        return;
      }
      const parsed = await parseNovelFile(file, { autoSplit });
      setImportedPreview(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file.");
    } finally {
      setImportBusy(false);
    }
  }

  async function handleSaveImported(payload: ImportedNovelPayload) {
    setImportBusy(true);
    setError(null);
    try {
      const { id } = await upsertArchivedNovel({
        title: payload.title,
        author: payload.author,
        description: payload.description,
        coverUrl: payload.coverUrl,
        genres: payload.genres,
        status: "Imported",
        language: payload.language || "en",
        sourceUrl: payload.sourceUrl,
        adapterId: `import-${payload.sourceFormat}`,
        adapterName: payload.sourceFormat.toUpperCase() + " Import",
      });
      const res = await saveArchivedChapters(id, payload.chapters);
      setSavedInfo({ novelId: id, added: res.added, skipped: res.skippedDuplicates });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save to IndexedDB.");
    } finally {
      setImportBusy(false);
    }
  }

  async function handlePreviewPaste() {
    if (!pasteTitle.trim() || !pasteBody.trim()) {
      setError("Enter both a novel title and chapter content.");
      return;
    }
    setError(null);
    setSavedInfo(null);
    setImportBusy(true);
    try {
      const parsed = await parsePastedContent({
        title: pasteTitle,
        author: pasteAuthor,
        chapterTitle: pasteChapterTitle,
        language: pasteLanguage,
        content: pasteBody,
        autoSplit,
      });
      setImportedPreview(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse pasted text.");
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <ArchiverShell
      title="New Archive Workflow"
      description="Import from a supported public URL, upload EPUB / HTML / TXT / MD / JSON files, or paste authorized chapter text privately into IndexedDB."
    >
      <div className="panel p-6 space-y-6 max-w-4xl">
        {/* Import Method Tabs */}
        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-bg border border-border-glass w-fit">
          {[
            { id: "url" as const, label: "From URL", icon: Link2 },
            { id: "file" as const, label: "From File (EPUB/HTML/TXT)", icon: FileUp },
            { id: "paste" as const, label: "Paste Chapters", icon: ClipboardPaste },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                  setSavedInfo(null);
                }}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer",
                  tab === t.id
                    ? "bg-cyan/15 text-cyan border border-cyan/35"
                    : "text-text-secondary hover:text-text-primary border border-transparent"
                )}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === "url" && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && inspect()}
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
              label="Register public metadata discovery listing"
              description="Creates a metadata-only listing in Browse. Private chapter text is NEVER shared publicly."
            />

            {restrictedAdapter && (
              <div className="rounded-xl bg-danger/10 border border-danger/35 p-5 space-y-3">
                <div className="flex items-center gap-2 text-danger font-medium text-sm">
                  <ShieldAlert size={17} /> {restrictedAdapter.name} — {restrictedAdapter.compatibility.label}
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">{restrictedAdapter.compatibility.reason}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="glass" onClick={() => setTab("file")}>
                    <FileUp size={13} /> Import EPUB / HTML / TXT
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setTab("paste")}>
                    <ClipboardPaste size={13} /> Paste Authorized Text
                  </Button>
                </div>
              </div>
            )}

            {sharedMatch && (
              <div className="rounded-xl bg-cyan/8 border border-cyan/30 px-4 py-3 text-xs text-text-secondary">
                Matched existing public discovery listing:{" "}
                <Link href={`/catalog/${sharedMatch.novel.slug}`} className="text-cyan font-medium hover:underline">
                  {sharedMatch.novel.title}
                </Link>{" "}
                ({sharedMatch.novel.totalIndexedChapters} indexed chapter(s), matched by {sharedMatch.matchedBy}).
              </div>
            )}

            {meta && discovery && (
              <div className="space-y-5 pt-4 border-t border-border-glass">
                <div className="rounded-xl bg-bg border border-border-glass p-5 flex flex-col sm:flex-row gap-4">
                  {meta.coverUrl && (
                    <div className="w-20 h-28 rounded-xl overflow-hidden border border-border-glass bg-surface-2 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={meta.coverUrl} alt={meta.title} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 size={16} className="text-success" />
                      <h3 className="font-display text-xl font-semibold text-text-primary">{meta.title}</h3>
                      <Badge tone="cyan">{meta.adapterName}</Badge>
                      <Badge tone="success">{discovery.total} chapters</Badge>
                      {discovery.extractionLayer && (
                        <Badge tone="neutral">{discovery.extractionLayer.replace("_", " ")}</Badge>
                      )}
                      {discovery.confidence && (
                        <Badge
                          tone={
                            discovery.confidence.level === "high"
                              ? "success"
                              : discovery.confidence.level === "medium"
                              ? "gold"
                              : "danger"
                          }
                        >
                          Confidence {discovery.confidence.score}%
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary">
                      {meta.author}
                      {discovery.volumes && discovery.volumes.length > 0
                        ? ` · ${discovery.volumes.length} volume(s) detected`
                        : ""}
                    </p>
                    {discovery.confidence && discovery.confidence.warnings.length > 0 && (
                      <ul className="text-[11px] font-mono text-gold space-y-0.5">
                        {discovery.confidence.warnings.map((w, i) => (
                          <li key={i}>⚠ {w}</li>
                        ))}
                      </ul>
                    )}
                    {discovery.duplicatesRemoved > 0 && (
                      <p className="text-xs font-mono text-gold">
                        {discovery.duplicatesRemoved} duplicate chapter URL(s) filtered automatically.
                      </p>
                    )}
                    {discovery.missingNumbers.length > 0 && (
                      <p className="text-xs font-mono text-gold">
                        Missing chapter numbers detected: {discovery.missingNumbers.slice(0, 12).join(", ")}
                        {discovery.missingNumbers.length > 12 ? ` (+${discovery.missingNumbers.length - 12} more)` : ""}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-mono uppercase tracking-wider text-text-muted">Archive Mode</label>
                    <Select
                      ariaLabel="Archive mode"
                      value={mode}
                      onChange={(v) => setMode(v as Mode)}
                      options={[
                        { value: "range", label: "Chapter Range" },
                        { value: "full", label: "Full Archive (up to 500 ch/job)" },
                        { value: "latest", label: "Latest 20 Chapters" },
                        { value: "missing", label: "Missing Chapters Only" },
                        { value: "update", label: "Update Existing Archive" },
                        { value: "metadata_only", label: "Metadata Only (No Chapter Text)" },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-mono uppercase tracking-wider text-text-muted">Destination</label>
                    <Select
                      ariaLabel="Destination"
                      value={destination}
                      onChange={(v) => setDestination(v as "library" | "local" | "epub")}
                      options={[
                        { value: "library", label: "Private Library & IndexedDB" },
                        { value: "local", label: "Local Offline Archive" },
                        { value: "epub", label: "Save & Build EPUB 3" },
                      ]}
                    />
                  </div>
                </div>

                {mode === "range" && (
                  <div className="grid grid-cols-2 gap-4 max-w-md">
                    <NumberStepper label="From Chapter" min={1} max={Math.max(1, discovery.total)} value={rangeStart} onChange={setRangeStart} />
                    <NumberStepper label="To Chapter" min={rangeStart} max={Math.max(rangeStart, discovery.total)} value={rangeEnd} onChange={setRangeEnd} />
                  </div>
                )}

                <Button size="lg" disabled={step !== "idle"} onClick={launch}>
                  <Download size={16} /> {step === "queuing" ? "Creating Archive Job…" : "Start Archive Job"}
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "file" && (
          <div className="space-y-5">
            <ToggleSwitch
              checked={autoSplit}
              onChange={setAutoSplit}
              label="Auto-detect chapter headings in TXT / Markdown"
              description="Splits chapters automatically on headings like Chapter 1, Prologue, Epilogue, or 第1章."
            />

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileSelected(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-3 p-10 rounded-2xl border-2 border-dashed transition-colors cursor-pointer text-center",
                dragActive ? "border-cyan bg-cyan/10" : "border-border-glass-strong bg-bg hover:border-cyan/50"
              )}
            >
              <FileUp size={28} className="text-cyan" />
              <div className="space-y-1">
                <p className="font-medium text-sm text-text-primary">
                  {importBusy ? "Parsing & sanitizing safely…" : "Drop an EPUB, HTML, TXT, MD, or NOVARA JSON backup file"}
                </p>
                <p className="text-xs text-text-muted">
                  ZIP-bomb & XSS protected · Parsed 100% in your browser · Saved privately to IndexedDB
                </p>
              </div>
              <input
                type="file"
                accept=".epub,.html,.htm,.txt,.md,.markdown,.json"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />
            </label>
          </div>
        )}

        {tab === "paste" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Novel Title *</span>
                <input
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="e.g. My Authorized Novel"
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Author</span>
                <input
                  value={pasteAuthor}
                  onChange={(e) => setPasteAuthor(e.target.value)}
                  placeholder="Author name"
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Chapter Title (if single chapter)</span>
                <input
                  value={pasteChapterTitle}
                  onChange={(e) => setPasteChapterTitle(e.target.value)}
                  placeholder="Chapter 1: Prologue"
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Language</span>
                <input
                  value={pasteLanguage}
                  onChange={(e) => setPasteLanguage(e.target.value)}
                  placeholder="en"
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none"
                />
              </label>
            </div>

            <ToggleSwitch
              checked={autoSplit}
              onChange={setAutoSplit}
              label="Auto-split pasted chapters"
              description="Detects Chapter N / Prologue / 第N章 headings automatically inside pasted text."
            />

            <label className="block space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Chapter Content *</span>
              <textarea
                rows={10}
                value={pasteBody}
                onChange={(e) => setPasteBody(e.target.value)}
                placeholder="Paste authorized chapter text here (Unicode, multilingual dialogue, and line breaks preserved)…"
                className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-3.5 text-sm text-text-primary outline-none resize-y leading-relaxed"
              />
            </label>

            <Button size="lg" disabled={importBusy || !pasteTitle.trim() || !pasteBody.trim()} onClick={handlePreviewPaste}>
              <Sparkles size={16} /> Preview Chapters
            </Button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" /> {error}
          </div>
        )}

        {/* Parsed File / Paste Preview */}
        {importedPreview && !savedInfo && (
          <div className="rounded-2xl bg-bg border border-cyan/35 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="cyan">{importedPreview.sourceFormat.toUpperCase()}</Badge>
                  <Badge tone="success">{importedPreview.chapters.length} chapter(s)</Badge>
                </div>
                <h3 className="font-display text-xl font-semibold text-text-primary mt-1.5">
                  {importedPreview.title}
                </h3>
                <p className="text-xs text-text-secondary">
                  {importedPreview.author} · {importedPreview.language} ·{" "}
                  {importedPreview.chapters.reduce((s, c) => s + c.wordCount, 0).toLocaleString()} words
                </p>
              </div>
              <Button disabled={importBusy} onClick={() => handleSaveImported(importedPreview)}>
                <BookOpen size={15} /> {importBusy ? "Saving…" : "Save to Private Archive"}
              </Button>
            </div>

            {importedPreview.warnings.length > 0 && (
              <div className="rounded-xl bg-gold/10 border border-gold/30 p-3 text-xs text-gold space-y-1">
                {importedPreview.warnings.map((w, i) => (
                  <p key={i}>⚠ {w}</p>
                ))}
              </div>
            )}

            <div className="max-h-52 overflow-y-auto divide-y divide-border-glass/60 rounded-xl border border-border-glass bg-surface-1/40">
              {importedPreview.chapters.slice(0, 60).map((ch) => (
                <div key={ch.index} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-text-primary">
                    #{ch.number} · {ch.title}
                  </span>
                  <span className="font-mono text-text-muted shrink-0">{ch.wordCount.toLocaleString()} w</span>
                </div>
              ))}
              {importedPreview.chapters.length > 60 && (
                <p className="px-3.5 py-2 text-xs font-mono text-text-muted">
                  + {importedPreview.chapters.length - 60} more chapter(s)
                </p>
              )}
            </div>
          </div>
        )}

        {savedInfo && (
          <div className="rounded-2xl bg-success/10 border border-success/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-success flex items-center gap-2">
                <CheckCircle2 size={16} /> Saved privately to browser IndexedDB
              </p>
              <p className="text-xs text-text-secondary">
                Added {savedInfo.added} chapter(s)
                {savedInfo.skipped > 0 ? ` (${savedInfo.skipped} duplicate(s) skipped)` : ""}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {savedInfo.novelId > 0 && (
                <Link href={`/archived/${savedInfo.novelId}`}>
                  <Button size="sm" variant="glass"><BookOpen size={14} /> Open & Read</Button>
                </Link>
              )}
              <Link href={savedInfo.novelId > 0 ? `/epub?novelId=${savedInfo.novelId}` : "/epub"}>
                <Button size="sm"><FileDown size={14} /> Open in EPUB 3 Studio</Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </ArchiverShell>
  );
}

export default function NewArchivePage() {
  return (
    <Suspense fallback={<div className="container-archive py-14 text-sm text-text-muted">Loading Guided Import…</div>}>
      <NewArchiveInner />
    </Suspense>
  );
}
