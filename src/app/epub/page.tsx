"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  FileDown,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Upload,
  BookOpen,
  AlertTriangle,
} from "lucide-react";
import {
  archiveDB,
  type ArchivedChapter,
  type ArchivedNovel,
  type ArchiveEPUBExport,
} from "@/lib/archive/db";
import {
  downloadEPUB,
  type EPUBValidationResult,
  type TypographyPreset,
} from "@/lib/archive/epub-generator";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Toggle";
import { formatCompact, timeAgo } from "@/lib/utils";

const PRESETS: { id: TypographyPreset; label: string; desc: string }[] = [
  { id: "editorial", label: "Editorial Serif", desc: "Classic book serif, generous leading, indented paragraphs" },
  { id: "modern-sans", label: "Modern Sans", desc: "Clean sans-serif, block paragraphs" },
  { id: "compact", label: "Compact", desc: "Tighter spacing for e-ink screens" },
  { id: "wide", label: "Wide Airy", desc: "Extra line spacing for long sessions" },
];

function EPUBStudioInner() {
  const searchParams = useSearchParams();
  const initialId = Number(searchParams.get("novelId") || 0);

  const [novels, setNovels] = useState<ArchivedNovel[]>([]);
  const [exportsList, setExportsList] = useState<ArchiveEPUBExport[]>([]);
  const [selectedId, setSelectedId] = useState<number>(initialId);
  const [chapters, setChapters] = useState<(ArchivedChapter & { included: boolean })[]>([]);

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [publisher, setPublisher] = useState("Novara Archive");
  const [language, setLanguage] = useState("en");
  const [description, setDescription] = useState("");
  const [preset, setPreset] = useState<TypographyPreset>("editorial");
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);

  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState({ pct: 0, stage: "" });
  const [lastValidation, setLastValidation] = useState<{
    filename: string;
    size: number;
    validation: EPUBValidationResult;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      archiveDB.novels.orderBy("updatedAt").reverse().toArray(),
      archiveDB.epubExports.orderBy("createdAt").reverse().limit(10).toArray(),
    ]).then(([list, exp]) => {
      setNovels(list);
      setExportsList(exp);
      if (!selectedId && list[0]?.id !== undefined) {
        setSelectedId(list[0].id);
      }
    });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    Promise.all([
      archiveDB.novels.get(selectedId),
      archiveDB.chapters.where("novelId").equals(selectedId).sortBy("index"),
    ]).then(([novel, chs]) => {
      if (novel) {
        setTitle(novel.title);
        setAuthor(novel.author);
        setDescription(novel.description || "");
        setLanguage(novel.language || "en");
      }
      setChapters(chs.map((c) => ({ ...c, included: true })));
    });
  }, [selectedId]);

  const includedChapters = useMemo(
    () => chapters.filter((c) => c.included),
    [chapters]
  );

  const moveChapter = (idx: number, dir: -1 | 1) => {
    setChapters((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleBuild = async () => {
    if (includedChapters.length === 0) {
      setErrorMsg("Select at least one chapter to include.");
      return;
    }
    setErrorMsg(null);
    setBuilding(true);
    setProgress({ pct: 0, stage: "Starting…" });
    try {
      const res = await downloadEPUB({
        title: title.trim() || "Untitled Novel",
        author: author.trim() || "Unknown Author",
        publisher: publisher.trim() || "Novara Archive",
        language: language.trim() || "en",
        description,
        preset,
        coverBlob,
        chapters: includedChapters.map((c) => ({ title: c.title, content: c.content })),
        onProgress: (pct, stage) => setProgress({ pct, stage }),
      });

      setLastValidation(res);
      await archiveDB.epubExports.add({
        novelId: selectedId,
        novelTitle: title,
        filename: res.filename,
        chapterCount: includedChapters.length,
        sizeBytes: res.size,
        createdAt: new Date().toISOString(),
      });
      await archiveDB.history.add({
        novelId: selectedId,
        novelTitle: title,
        action: "exported",
        detail: `Exported ${res.filename} (${includedChapters.length} chapters)`,
        timestamp: new Date().toISOString(),
      });
      setExportsList(await archiveDB.epubExports.orderBy("createdAt").reverse().limit(10).toArray());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate EPUB");
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          OCF-Compliant Exporter
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          EPUB 3 Studio
        </h1>
        <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
          Customize metadata, cover artwork, typography presets, and chapter order — then generate and verify a valid EPUB 3 file directly in your browser.
        </p>
      </div>

      {novels.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          tone="cyan"
          title="No archived novels to export"
          description="Archive a novel from the Universal Novel Archiver first, save it to your Library, and return here to package an EPUB 3 edition."
          action={
            <Link href="/#archiver">
              <Button>Open Archiver</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] gap-6 items-start">
          {/* Metadata & Options */}
          <div className="panel p-6 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-mono uppercase tracking-[0.16em] text-text-secondary">
                Select Archived Novel
              </label>
              <Select
                ariaLabel="Select archived novel"
                searchable
                value={String(selectedId)}
                onChange={(val) => setSelectedId(Number(val))}
                options={novels.map((n) => ({
                  value: String(n.id),
                  label: n.title,
                  badge: `${n.chapterCount} ch`,
                  description: n.author,
                }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Title</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Author</span>
                <input
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Publisher</span>
                <input
                  value={publisher}
                  onChange={(e) => setPublisher(e.target.value)}
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Language Code</span>
                <input
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Description</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-3.5 text-sm text-text-primary outline-none resize-y"
              />
            </label>

            <div className="space-y-2">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                Typography Preset
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreset(p.id)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                      preset === p.id
                        ? "border-cyan/60 bg-cyan/10"
                        : "border-border-glass bg-bg hover:bg-surface-2"
                    }`}
                  >
                    <p className="text-sm font-medium text-text-primary">{p.label}</p>
                    <p className="text-[11px] text-text-muted mt-0.5">{p.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                Custom Cover Image (optional)
              </span>
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-border-glass-strong hover:border-cyan/60 bg-bg cursor-pointer text-sm text-text-secondary transition-colors">
                <Upload size={15} className="text-cyan" />
                <span>{coverBlob ? `Cover selected (${Math.round(coverBlob.size / 1024)} KB)` : "Upload JPG, PNG, or WebP cover"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => setCoverBlob(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-danger/10 border border-danger/30 px-4 py-3 text-sm text-danger flex items-center gap-2">
                <AlertTriangle size={15} /> {errorMsg}
              </div>
            )}

            {building && (
              <div className="space-y-1.5">
                <div className="w-full h-2 rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-[image:var(--grad-arcane)] transition-all"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
                <p className="text-xs font-mono text-text-muted">
                  {progress.stage} ({progress.pct}%)
                </p>
              </div>
            )}

            <Button size="lg" className="w-full" disabled={building || includedChapters.length === 0} onClick={handleBuild}>
              <FileDown size={16} />
              {building ? "Generating EPUB 3…" : `Generate & Download EPUB 3 (${includedChapters.length} ch.)`}
            </Button>

            {lastValidation && (
              <div className="rounded-xl bg-bg border border-success/30 p-4 space-y-1.5 text-xs font-mono">
                <p className="text-success font-medium flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  {lastValidation.validation.valid ? "Valid EPUB 3 structure verified" : "Validation warnings"}
                </p>
                <p className="text-text-secondary">
                  {lastValidation.filename} · {formatCompact(lastValidation.size)} bytes ·{" "}
                  {lastValidation.validation.chapterCount} XHTML chapters · {lastValidation.validation.entryCount} zip entries
                </p>
              </div>
            )}
          </div>

          {/* Chapter Selection & Reordering */}
          <div className="space-y-6">
            <div className="panel overflow-hidden">
              <div className="px-5 py-4 border-b border-border-glass bg-surface-2/60 flex items-center justify-between gap-3">
                <h2 className="font-display font-semibold text-base text-text-primary">
                  Chapters ({includedChapters.length}/{chapters.length})
                </h2>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setChapters((prev) => prev.map((c) => ({ ...c, included: true })))}
                    className="text-cyan hover:underline cursor-pointer"
                  >
                    All
                  </button>
                  <span className="text-text-muted">·</span>
                  <button
                    type="button"
                    onClick={() => setChapters((prev) => prev.map((c) => ({ ...c, included: false })))}
                    className="text-text-secondary hover:underline cursor-pointer"
                  >
                    None
                  </button>
                </div>
              </div>
              <div className="max-h-[440px] overflow-y-auto divide-y divide-border-glass/60">
                {chapters.map((ch, idx) => (
                  <div
                    key={ch.id ?? idx}
                    className="px-4 py-3 flex items-center gap-3 hover:bg-surface-2/50 transition-colors"
                  >
                    <Checkbox
                      checked={ch.included}
                      onChange={() =>
                        setChapters((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, included: !c.included } : c))
                        )
                      }
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-text-primary truncate">{ch.title}</p>
                      <p className="text-[11px] font-mono text-text-muted">
                        #{idx + 1} · {ch.wordCount.toLocaleString()} words
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveChapter(idx, -1)}
                        aria-label="Move up"
                        className="p-1.5 rounded-lg bg-surface-2 border border-border-glass disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === chapters.length - 1}
                        onClick={() => moveChapter(idx, 1)}
                        aria-label="Move down"
                        className="p-1.5 rounded-lg bg-surface-2 border border-border-glass disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {exportsList.length > 0 && (
              <div className="panel p-5 space-y-3">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan">
                  Recent Exports
                </h3>
                <ul className="divide-y divide-border-glass/60 text-xs">
                  {exportsList.map((e) => (
                    <li key={e.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">{e.filename}</p>
                        <p className="text-text-muted font-mono">
                          {e.chapterCount} ch · {Math.round(e.sizeBytes / 1024)} KB · {timeAgo(e.createdAt)}
                        </p>
                      </div>
                      <Badge tone="success">EPUB 3</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EPUBStudioPage() {
  return (
    <Suspense fallback={<div className="container-archive py-14 text-sm text-text-muted">Loading EPUB 3 Studio…</div>}>
      <EPUBStudioInner />
    </Suspense>
  );
}
