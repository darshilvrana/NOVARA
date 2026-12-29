"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Archive,
  Download,
  FileText,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  Trash2,
  BookOpen,
  X,
  Link2,
  UploadCloud,
  Sparkles,
  Ban,
  Info,
  RefreshCw,
  RotateCcw,
  BookMarked,
  ShieldCheck,
  FileDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Checkbox } from "@/components/ui/Toggle";
import { archiveAPI, ArchiveAPIError } from "@/lib/archive/api-client";
import {
  archiveDB,
  importArchiveBackup,
  saveArchivedChapters,
  upsertArchivedNovel,
} from "@/lib/archive/db";
import type {
  AdapterInfo,
  ArchiveJobSummary,
  ChapterDiscoveryResult,
  ExtractedMetadata,
} from "@/lib/scraper/types";

type ImportTab = "direct" | "batch" | "file" | "sources";

const TABS: { id: ImportTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "direct", label: "Direct URL", icon: Link2 },
  { id: "batch", label: "Batch Import", icon: Layers },
  { id: "file", label: "From File", icon: FileText },
  { id: "sources", label: "Sources & Health", icon: ShieldCheck },
];

export function ArchiverWorkspace({ hideHeader = false }: { hideHeader?: boolean } = {}) {
  const [activeTab, setActiveTab] = useState<ImportTab>("direct");
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [jobs, setJobs] = useState<ArchiveJobSummary[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const [detectedAdapter, setDetectedAdapter] = useState<AdapterInfo | null>(null);
  const [metadata, setMetadata] = useState<ExtractedMetadata | null>(null);
  const [discovery, setDiscovery] = useState<ChapterDiscoveryResult | null>(null);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(20);
  const [incremental, setIncremental] = useState(true);
  const [loadingStep, setLoadingStep] = useState<"idle" | "detect" | "metadata" | "chapters" | "queue">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [batchInput, setBatchInput] = useState("");
  const [batchResults, setBatchResults] = useState<
    { url: string; valid: boolean; adapter?: string; error?: string }[]
  >([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [savingJobId, setSavingJobId] = useState<string | null>(null);
  const [savedNovelByJob, setSavedNovelByJob] = useState<Record<string, number>>({});
  const [toastMsg, setToastMsg] = useState<{ text: string; type: "ok" | "err" | "inf" } | null>(null);

  const showToast = useCallback((text: string, type: "ok" | "err" | "inf" = "inf") => {
    setToastMsg({ text, type });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const refreshAdapters = useCallback(async () => {
    try {
      const res = await archiveAPI.getAdapters();
      setAdapters(res.adapters);
    } catch {
      // Ignore initial load failure
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await archiveAPI.listJobs();
      setJobs(res.jobs);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    archiveAPI
      .getAdapters()
      .then((res) => {
        if (active) setAdapters(res.adapters);
      })
      .catch(() => {});
    archiveAPI
      .listJobs()
      .then((res) => {
        if (active) setJobs(res.jobs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Poll jobs while any job is active
  useEffect(() => {
    const hasActive = jobs.some((j) => j.status === "running" || j.status === "pending");
    if (!hasActive) return;
    const timer = setInterval(refreshJobs, 2000);
    return () => clearInterval(timer);
  }, [jobs, refreshJobs]);

  const handleInspectNovel = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setMetadata(null);
    setDiscovery(null);
    setLoadingStep("detect");

    try {
      const det = await archiveAPI.detect(trimmed);
      setDetectedAdapter(det.adapter);

      setLoadingStep("metadata");
      const metaRes = await archiveAPI.extractMetadata(det.url);
      setMetadata(metaRes.metadata);
      setDetectedAdapter(metaRes.adapter);

      setLoadingStep("chapters");
      const chRes = await archiveAPI.discoverChapters(metaRes.metadata.canonicalUrl || det.url);
      setDiscovery(chRes);
      setRangeStart(1);
      setRangeEnd(Math.min(chRes.total, 20) || 1);
      showToast(`Found ${chRes.total} chapter(s) via ${chRes.adapterName}`, "ok");
      refreshAdapters();
    } catch (err) {
      const msg =
        err instanceof ArchiveAPIError
          ? err.message
          : err instanceof Error
          ? err.message
          : "Failed to inspect URL";
      setErrorMsg(msg);
      showToast(msg, "err");
      refreshAdapters();
    } finally {
      setLoadingStep("idle");
    }
  };

  const handleQueueArchive = async () => {
    if (!metadata || !discovery) return;
    const startIdx = Math.max(0, rangeStart - 1);
    const endIdx = Math.min(discovery.chapters.length, Math.max(rangeStart, rangeEnd));
    const selected = discovery.chapters.slice(startIdx, endIdx);
    if (selected.length === 0) {
      showToast("Select at least one chapter to archive.", "err");
      return;
    }

    setLoadingStep("queue");
    try {
      // Load existing URLs/hashes for incremental archiving
      let existingUrls: string[] = [];
      let existingHashes: string[] = [];
      if (incremental) {
        const existingNovel = await archiveDB.novels
          .where("sourceUrl")
          .equals(metadata.canonicalUrl)
          .first();
        if (existingNovel?.id !== undefined) {
          const existingChs = await archiveDB.chapters
            .where("novelId")
            .equals(existingNovel.id)
            .toArray();
          existingUrls = existingChs.map((c) => c.url);
          existingHashes = existingChs.map((c) => c.hash).filter(Boolean);
        }
      }

      const res = await archiveAPI.createJob({
        sourceUrl: metadata.canonicalUrl,
        novelInfo: {
          title: metadata.title,
          author: metadata.author,
          coverUrl: metadata.coverUrl,
          description: metadata.description,
          genres: metadata.genres,
          status: metadata.status,
        },
        chapters: selected,
        options: {
          incremental,
          existingUrls,
          existingHashes,
          delayMinMs: 1200,
          delayMaxMs: 2400,
          maxRetries: 2,
          concurrency: 1,
        },
      });

      showToast(`Queued ${selected.length} chapter(s) for "${metadata.title}"`, "ok");
      await refreshJobs();
      if (res.job.progress.skipped > 0) {
        showToast(
          `Incremental mode skipped ${res.job.progress.skipped} already-archived chapter(s)`,
          "inf"
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create job", "err");
    } finally {
      setLoadingStep("idle");
    }
  };

  const handleSaveJobToLibrary = async (job: ArchiveJobSummary) => {
    setSavingJobId(job.id);
    try {
      const { chapters } = await archiveAPI.getJobChapters(job.id);
      if (chapters.length === 0) {
        showToast("No completed chapters available to save yet.", "inf");
        return;
      }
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
      setSavedNovelByJob((prev) => ({ ...prev, [job.id]: id }));
      showToast(
        `Saved ${res.added} chapter(s) to Library (${res.skippedDuplicates} duplicate(s) skipped)`,
        "ok"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save to library", "err");
    } finally {
      setSavingJobId(null);
    }
  };

  const handleJobAction = async (
    jobId: string,
    action: "pause" | "resume" | "cancel" | "retry" | "delete"
  ) => {
    try {
      if (action === "delete") {
        await archiveAPI.deleteJob(jobId);
      } else {
        await archiveAPI.jobAction(jobId, action);
      }
      await refreshJobs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Job action failed", "err");
    }
  };

  const handleBatchValidate = async () => {
    const lines = batchInput
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const results: typeof batchResults = [];
    for (const url of lines) {
      try {
        const res = await archiveAPI.detect(url);
        results.push({ url, valid: true, adapter: res.adapter.name });
      } catch (err) {
        results.push({
          url,
          valid: false,
          error: err instanceof Error ? err.message : "Invalid URL",
        });
      }
    }
    setBatchResults(results);
    const validCount = results.filter((r) => r.valid).length;
    showToast(`Validated ${lines.length} URL(s): ${validCount} safe & matched`, validCount ? "ok" : "err");
  };

  const processFile = (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (![".txt", ".csv", ".json"].includes(ext)) {
      setFileError(`Unsupported file type "${ext}". Upload .txt, .csv, or .json.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      if (!text?.trim()) {
        setFileError("Selected file is empty.");
        return;
      }
      if (ext === ".json") {
        try {
          const parsed = JSON.parse(text) as { format?: string };
          if (parsed.format === "novara-archive-backup") {
            const res = await importArchiveBackup(text);
            showToast(
              `Restored ${res.novels} novel(s) and ${res.chapters} chapter(s) from backup`,
              "ok"
            );
            return;
          }
        } catch (err) {
          setFileError(err instanceof Error ? err.message : "Invalid JSON file.");
          return;
        }
      }
      setBatchInput(text);
      setActiveTab("batch");
      showToast(`Imported ${file.name} — click Validate URLs`, "ok");
    };
    reader.readAsText(file);
  };

  const batchLines = batchInput
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const activeJobsCount = jobs.filter((j) => j.status === "running").length;

  return (
    <section id="archiver" className="scroll-mt-24 space-y-6">
      {toastMsg && (
        <div
          role="status"
          className={cn(
            "fixed bottom-6 right-6 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-[var(--shadow-depth)] glass-strong text-sm flex items-center gap-2.5",
            toastMsg.type === "ok"
              ? "border-success/40"
              : toastMsg.type === "err"
              ? "border-danger/40"
              : "border-cyan/40"
          )}
        >
          {toastMsg.type === "ok" ? (
            <CheckCircle2 size={16} className="text-success shrink-0" />
          ) : toastMsg.type === "err" ? (
            <AlertTriangle size={16} className="text-danger shrink-0" />
          ) : (
            <Info size={16} className="text-cyan shrink-0" />
          )}
          <span className="leading-snug text-text-primary">{toastMsg.text}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Dismiss notification"
            className="ml-1 text-text-muted hover:text-text-primary cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {!hideHeader && (
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="flex items-start gap-4 min-w-0">
          <div className="h-12 w-12 rounded-2xl bg-[image:var(--grad-arcane)] text-white grid place-items-center shrink-0 shadow-[var(--shadow-glow-arcane)]">
            <Archive size={22} />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-1">
              Archive Engine · SSRF-Protected
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-text-primary">
              Universal Novel Archiver
            </h2>
            <p className="text-sm text-text-secondary mt-1 max-w-xl">
              Extract metadata, discover chapters, clean &amp; sanitize prose, archive locally to IndexedDB for NOVARA&rsquo;s reader, and export valid EPUB 3 files.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <Link href="/library">
            <Button size="sm" variant="glass">
              <BookMarked size={14} /> Archive Library
            </Button>
          </Link>
          <Link href="/epub">
            <Button size="sm" variant="outline">
              <FileDown size={14} /> EPUB 3 Studio
            </Button>
          </Link>
        </div>
      </div>
      )}

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-6 items-start">
        {/* Import Controls */}
        <div className="panel shadow-[var(--shadow-depth)]">
          <div className="flex items-center gap-1 p-2 border-b border-border-glass bg-surface-2/60 overflow-x-auto scrollbar-none">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "relative flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                    isActive
                      ? "text-text-primary"
                      : "text-text-secondary hover:text-text-primary hover:bg-surface-3/40"
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="archiver-tab-bg"
                      className="absolute inset-0 rounded-xl bg-surface-1 border border-border-glass-strong shadow-sm"
                      transition={{ type: "spring", stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2">
                    <Icon size={15} />
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="p-5 sm:p-6">
            {/* TAB 1: DIRECT URL */}
            {activeTab === "direct" && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="archiver-url-input"
                    className="block text-xs font-mono uppercase tracking-[0.16em] text-text-secondary"
                  >
                    Novel URL (public http/https only)
                  </label>
                  <div className="relative">
                    <Link2
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    />
                    <input
                      id="archiver-url-input"
                      type="url"
                      placeholder="https://www.wuxiabox.com/novel/..."
                      value={urlInput}
                      onChange={(e) => {
                        setUrlInput(e.target.value);
                        if (!e.target.value.trim()) {
                          setDetectedAdapter(null);
                          setMetadata(null);
                          setDiscovery(null);
                          setErrorMsg(null);
                        }
                      }}
                      onKeyDown={(e) => e.key === "Enter" && handleInspectNovel()}
                      className="w-full h-12 bg-bg border border-border-glass focus:border-cyan/60 focus:ring-2 focus:ring-cyan/15 rounded-xl pl-10 pr-4 font-mono text-sm text-text-primary placeholder:text-text-muted outline-none transition-all"
                    />
                  </div>
                  <p className="text-[11px] font-mono text-text-muted">
                    Dedicated adapters: WuxiaBox (HTTP + paginated TOC), FanMTL, WTR-Lab · Fallback: Generic Heuristic.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    disabled={!urlInput.trim() || loadingStep !== "idle"}
                    onClick={handleInspectNovel}
                  >
                    <Sparkles size={15} />
                    {loadingStep === "detect"
                      ? "Validating URL…"
                      : loadingStep === "metadata"
                      ? "Extracting metadata…"
                      : loadingStep === "chapters"
                      ? "Discovering chapters…"
                      : "Inspect Novel"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!urlInput && !metadata && !errorMsg}
                    onClick={() => {
                      setUrlInput("");
                      setDetectedAdapter(null);
                      setMetadata(null);
                      setDiscovery(null);
                      setErrorMsg(null);
                    }}
                  >
                    Clear
                  </Button>
                </div>

                {detectedAdapter && (
                  <div className="det-badge found">
                    <CheckCircle2 size={14} />
                    Adapter: {detectedAdapter.name}
                    {detectedAdapter.isGeneric ? " (heuristic fallback)" : " (dedicated)"}
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-start gap-2.5">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {metadata && discovery && (
                  <div className="rounded-2xl bg-bg border border-border-glass-strong p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <div className="h-24 w-16 rounded-xl bg-gradient-to-br from-arcane/35 to-cyan/25 border border-white/10 grid place-items-center shrink-0 overflow-hidden">
                        {metadata.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={metadata.coverUrl}
                            alt={metadata.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <BookOpen size={22} className="text-cyan" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <h3 className="font-display font-semibold text-lg text-text-primary leading-snug">
                          {metadata.title}
                        </h3>
                        <p className="text-xs text-text-secondary font-mono">
                          by {metadata.author} · {metadata.status}
                        </p>
                        {metadata.description && (
                          <p className="text-xs text-text-muted line-clamp-2 leading-relaxed">
                            {metadata.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Badge tone="cyan">{discovery.total} chapters</Badge>
                          {discovery.duplicatesRemoved > 0 && (
                            <Badge tone="gold">{discovery.duplicatesRemoved} dupes removed</Badge>
                          )}
                          {discovery.missingNumbers.length > 0 && (
                            <Badge tone="ember">{discovery.missingNumbers.length} gap(s)</Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    {discovery.total > 0 ? (
                      <div className="pt-4 border-t border-border-glass space-y-4">
                        <div className="flex flex-wrap items-end justify-between gap-4">
                          <div className="flex flex-wrap items-end gap-3">
                            <NumberStepper
                              label="From ch"
                              ariaLabel="Start chapter"
                              min={1}
                              max={discovery.total}
                              value={rangeStart}
                              onChange={(v) => {
                                setRangeStart(v);
                                if (v > rangeEnd) setRangeEnd(v);
                              }}
                              className="w-[132px]"
                            />
                            <NumberStepper
                              label="To ch"
                              ariaLabel="End chapter"
                              min={rangeStart}
                              max={discovery.total}
                              value={rangeEnd}
                              onChange={setRangeEnd}
                              className="w-[132px]"
                            />
                            {/* Quick range presets */}
                            <div className="hidden sm:flex items-center gap-1.5 pb-0.5">
                              {[
                                { label: "First 20", start: 1, end: Math.min(20, discovery.total) },
                                { label: "First 100", start: 1, end: Math.min(100, discovery.total) },
                                { label: "All", start: 1, end: discovery.total },
                              ].map((preset) => {
                                const active = rangeStart === preset.start && rangeEnd === preset.end;
                                return (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => {
                                      setRangeStart(preset.start);
                                      setRangeEnd(preset.end);
                                    }}
                                    className={cn(
                                      "h-10 px-2.5 rounded-xl font-mono text-[11px] border transition-colors cursor-pointer whitespace-nowrap",
                                      active
                                        ? "bg-cyan/15 border-cyan/50 text-cyan"
                                        : "bg-surface-2/60 border-border-glass text-text-muted hover:text-text-primary hover:border-border-glass-strong"
                                    )}
                                  >
                                    {preset.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <Button
                            disabled={loadingStep === "queue"}
                            onClick={handleQueueArchive}
                            className="shrink-0"
                          >
                            <Download size={15} />
                            {loadingStep === "queue"
                              ? "Queuing…"
                              : `Archive ${Math.max(0, Math.min(discovery.total, rangeEnd) - rangeStart + 1)} ch.`}
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <Checkbox
                            checked={incremental}
                            onChange={setIncremental}
                            label="Skip already archived chapters"
                            description="Incremental sync compares URLs and SHA-256 content hashes against your local archive."
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs font-mono text-gold pt-2 border-t border-border-glass">
                        No chapter links found in server-rendered HTML — this site may load chapters via client-side JavaScript (requires a separate Playwright worker).
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: BATCH IMPORT */}
            {activeTab === "batch" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="archiver-batch-input"
                    className="block text-xs font-mono uppercase tracking-[0.16em] text-text-secondary"
                  >
                    Paste novel URLs (one per line)
                  </label>
                  <span className="text-xs font-mono text-text-muted">
                    {batchLines.length} line{batchLines.length === 1 ? "" : "s"}
                  </span>
                </div>
                <textarea
                  id="archiver-batch-input"
                  placeholder={"https://www.wuxiabox.com/novel/...\nhttps://fanmtl.com/novel/..."}
                  value={batchInput}
                  onChange={(e) => setBatchInput(e.target.value)}
                  rows={5}
                  className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-4 font-mono text-sm text-text-primary placeholder:text-text-muted outline-none leading-relaxed resize-y"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={batchLines.length === 0} onClick={handleBatchValidate}>
                    <ShieldCheck size={15} /> Validate URLs
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!batchInput && batchResults.length === 0}
                    onClick={() => {
                      setBatchInput("");
                      setBatchResults([]);
                    }}
                  >
                    Clear
                  </Button>
                </div>

                {batchResults.length > 0 && (
                  <div className="rounded-xl bg-bg border border-border-glass divide-y divide-border-glass/60 max-h-56 overflow-y-auto">
                    {batchResults.map((r, i) => (
                      <div
                        key={i}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs font-mono"
                      >
                        <span className="truncate text-text-secondary flex-1">{r.url}</span>
                        {r.valid ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge tone="success">{r.adapter}</Badge>
                            <button
                              type="button"
                              onClick={() => {
                                setUrlInput(r.url);
                                setActiveTab("direct");
                              }}
                              className="text-cyan hover:underline cursor-pointer"
                            >
                              Inspect →
                            </button>
                          </div>
                        ) : (
                          <Badge tone="danger">{r.error ? "Blocked" : "Invalid"}</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: FROM FILE */}
            {activeTab === "file" && (
              <div className="space-y-4">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => document.getElementById("fileInputDrop")?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      document.getElementById("fileInputDrop")?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    processFile(e.dataTransfer.files?.[0]);
                  }}
                  className={cn(
                    "border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all bg-bg/60",
                    dragActive
                      ? "border-cyan bg-cyan/5"
                      : "border-border-glass-strong hover:border-cyan/60 hover:bg-surface-2/40"
                  )}
                >
                  <input
                    type="file"
                    id="fileInputDrop"
                    accept=".txt,.csv,.json"
                    className="hidden"
                    onChange={(e) => processFile(e.target.files?.[0])}
                  />
                  <div className="h-14 w-14 mx-auto mb-4 rounded-2xl bg-cyan/10 border border-cyan/25 grid place-items-center text-cyan">
                    <UploadCloud size={26} />
                  </div>
                  <p className="font-display text-lg font-semibold text-text-primary">
                    Drop a URL list or Novara JSON backup
                  </p>
                  <p className="text-xs text-text-secondary mt-1.5 font-mono">
                    Accepts .txt / .csv URL lists and .json Novara archive backups
                  </p>
                </div>
                {fileError && (
                  <div className="det-badge none">
                    <AlertTriangle size={14} /> {fileError}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg border border-border-glass px-4 py-3 text-xs text-text-secondary">
                  <span>Have an authorized EPUB, HTML, Markdown, or chapter text file?</span>
                  <div className="flex flex-wrap gap-2">
                    <Link href="/archiver/new?tab=file">
                      <Button size="sm" variant="glass">Import EPUB / HTML / TXT</Button>
                    </Link>
                    <Link href="/archiver/new?tab=paste">
                      <Button size="sm" variant="outline">Paste Chapters</Button>
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: SOURCES & HEALTH */}
            {activeTab === "sources" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-mono uppercase tracking-[0.16em] text-text-secondary">
                    Registered Adapters &amp; Live Health
                  </p>
                  <button
                    type="button"
                    onClick={refreshAdapters}
                    className="inline-flex items-center gap-1 text-xs font-mono text-cyan hover:underline cursor-pointer"
                  >
                    <RefreshCw size={12} /> Refresh
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {adapters.map((a) => {
                    const status = a.health?.status ?? "untested";
                    const cState = a.compatibility?.state;
                    return (
                      <div
                        key={a.id}
                        className="rounded-xl bg-bg border border-border-glass p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="font-display text-base font-semibold text-text-primary">
                              {a.name}
                            </h4>
                            <p className="text-[11px] font-mono text-text-muted truncate">
                              {a.domains.join(", ")}
                            </p>
                          </div>
                          <Badge
                            tone={
                              cState === "supported_accessible" || status === "healthy"
                                ? "success"
                                : cState === "supported_login_restricted" ||
                                  cState === "temporarily_unavailable" ||
                                  status === "blocked"
                                ? "danger"
                                : cState === "partial_availability" ||
                                  cState === "layout_changed" ||
                                  status === "degraded"
                                ? "gold"
                                : "neutral"
                            }
                          >
                            {a.compatibility?.label ?? status}
                          </Badge>
                        </div>
                        <p className="text-xs text-text-secondary leading-relaxed">
                          {a.compatibility?.reason ?? a.description}
                        </p>
                        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-text-muted">
                          {a.capabilities.pagination && <Badge tone="arcane">Paginated TOC</Badge>}
                          {a.capabilities.requiresBrowserFallback && (
                            <Badge>JS may need worker</Badge>
                          )}
                        </div>
                        {a.health && a.health.totalAttempts > 0 && (
                          <p className="text-[11px] font-mono text-text-muted pt-1 border-t border-border-glass">
                            {a.health.totalAttempts - a.health.totalFailures}/{a.health.totalAttempts} succeeded
                            {a.health.lastError ? ` · Last: ${a.health.lastError.slice(0, 60)}` : ""}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Durable Job Queue Panel */}
        <div className="panel shadow-[var(--shadow-depth)] flex flex-col">
          <div className="px-5 py-4 border-b border-border-glass bg-surface-2/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen size={16} className="text-cyan shrink-0" />
              <h3 className="font-display font-semibold text-base text-text-primary truncate">
                Archive Jobs ({jobs.length})
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activeJobsCount > 0 && <Badge tone="cyan">{activeJobsCount} running</Badge>}
              <button
                type="button"
                onClick={refreshJobs}
                aria-label="Refresh jobs"
                className="p-1.5 rounded-lg hover:bg-surface-3 text-text-secondary hover:text-cyan cursor-pointer transition-colors"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          <div className="p-5">
            {jobs.length === 0 ? (
              <EmptyState
                icon={Download}
                tone="cyan"
                title="No archive jobs yet"
                description="Inspect a permitted public novel URL on the left, select a chapter range, and start archiving. Completed chapters save directly into your NOVARA Library & Reader."
              />
            ) : (
              <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                {jobs.map((job) => {
                  const pct =
                    job.progress.total > 0
                      ? Math.round(
                          ((job.progress.completed + job.progress.skipped) /
                            job.progress.total) *
                            100
                        )
                      : 0;
                  const savedId = savedNovelByJob[job.id];
                  return (
                    <div
                      key={job.id}
                      className="rounded-xl bg-bg border border-border-glass p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-text-primary truncate">
                            {job.novelInfo.title}
                          </p>
                          <p className="text-xs text-text-muted truncate font-mono">
                            {job.novelInfo.author} · {job.adapterName}
                          </p>
                        </div>
                        <Badge
                          tone={
                            job.status === "completed"
                              ? "success"
                              : job.status === "paused"
                              ? "gold"
                              : job.status === "failed" || job.status === "cancelled"
                              ? "danger"
                              : "cyan"
                          }
                        >
                          {job.status}
                        </Badge>
                      </div>

                      <div className="space-y-1.5">
                        <div className="w-full bg-surface-2 rounded-full h-2 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              background:
                                job.status === "completed"
                                  ? "var(--gr)"
                                  : job.status === "failed"
                                  ? "var(--re)"
                                  : "var(--grad-arcane)",
                            }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-text-muted">
                          <span>
                            {job.progress.completed} saved · {job.progress.skipped} skipped ·{" "}
                            {job.progress.failed} failed / {job.progress.total}
                          </span>
                          <span>{pct}%</span>
                        </div>
                      </div>

                      {job.error && (
                        <p className="text-[11px] font-mono text-danger leading-snug">
                          {job.error}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {job.status === "running" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleJobAction(job.id, "pause")}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-2 border border-border-glass hover:border-gold/50 text-xs text-text-secondary cursor-pointer"
                            >
                              <Pause size={12} /> Pause
                            </button>
                            <button
                              type="button"
                              onClick={() => handleJobAction(job.id, "cancel")}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-2 border border-border-glass hover:border-danger/50 text-xs text-danger cursor-pointer"
                            >
                              <Ban size={12} /> Cancel
                            </button>
                          </>
                        )}
                        {job.status === "paused" && (
                          <button
                            type="button"
                            onClick={() => handleJobAction(job.id, "resume")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-success/12 border border-success/30 text-xs text-success cursor-pointer"
                          >
                            <Play size={12} /> Resume
                          </button>
                        )}
                        {job.progress.failed > 0 && job.status !== "running" && (
                          <button
                            type="button"
                            onClick={() => handleJobAction(job.id, "retry")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gold/12 border border-gold/30 text-xs text-gold cursor-pointer"
                          >
                            <RotateCcw size={12} /> Retry Failed
                          </button>
                        )}
                        {job.progress.completed > 0 && !savedId && (
                          <Button
                            size="sm"
                            disabled={savingJobId === job.id}
                            onClick={() => handleSaveJobToLibrary(job)}
                          >
                            <BookMarked size={13} />
                            {savingJobId === job.id ? "Saving…" : "Save to Library"}
                          </Button>
                        )}
                        {savedId && (
                          <Link href={`/archived/${savedId}`}>
                            <Button size="sm" variant="glass">
                              <BookOpen size={13} /> Open in Reader
                            </Button>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => handleJobAction(job.id, "delete")}
                          aria-label={`Delete job ${job.novelInfo.title}`}
                          className="p-1.5 rounded-lg bg-danger/10 border border-danger/25 text-danger hover:bg-danger/20 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] font-mono text-text-muted mt-4 pt-3 border-t border-border-glass flex items-start gap-1.5 leading-relaxed">
              <ShieldCheck size={13} className="shrink-0 mt-0.5 text-cyan" />
              Jobs persist to `.novara-data/archive-jobs.json` on the server; saved novels store locally in IndexedDB. Respects 403/429 &amp; anti-bot blocks — no bypass or evasion.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
