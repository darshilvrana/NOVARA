"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  FileDown,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Upload,
  AlertTriangle,
  FileUp,
  ClipboardPaste,
  Save,
} from "lucide-react";
import {
  archiveDB,
  saveArchivedChapters,
  upsertArchivedNovel,
  type ArchivedChapter,
  type ArchivedNovel,
  type ArchiveEPUBExport,
} from "@/lib/archive/db";
import {
  downloadEPUB,
  type EPUBPaperTheme,
  type EPUBTextAlign,
  type EPUBValidationResult,
  type TypographyPreset,
} from "@/lib/archive/epub-generator";
import { parseNovelFile, parsePastedContent } from "@/lib/archive/file-importer";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Checkbox, ToggleSwitch } from "@/components/ui/Toggle";
import { formatCompact, timeAgo } from "@/lib/utils";

const PRESETS: { id: TypographyPreset; label: string; desc: string }[] = [
  { id: "editorial", label: "Editorial Serif", desc: "Classic book serif, generous leading, indented paragraphs" },
  { id: "modern-sans", label: "Modern Sans", desc: "Clean sans-serif, crisp block spacing" },
  { id: "compact", label: "Compact (E-Ink)", desc: "Tighter spacing ideal for Kindle/Kobo" },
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
  const [customFilename, setCustomFilename] = useState("");
  const [preset, setPreset] = useState<TypographyPreset>("editorial");
  const [volumeSize, setVolumeSize] = useState(0);
  const [paperTheme, setPaperTheme] = useState<EPUBPaperTheme>("light");
  const [textAlign, setTextAlign] = useState<EPUBTextAlign>("left");
  const [indentParagraphs, setIndentParagraphs] = useState(true);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverDataUrl, setCoverDataUrl] = useState<string>("");

  const [rangeFrom, setRangeFrom] = useState(1);
  const [rangeTo, setRangeTo] = useState(1);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteBody, setPasteBody] = useState("");

  const [building, setBuilding] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [savedMetaMsg, setSavedMetaMsg] = useState(false);
  const [progress, setProgress] = useState({ pct: 0, stage: "" });
  const [lastValidation, setLastValidation] = useState<{
    filename: string;
    size: number;
    validation: EPUBValidationResult;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reloadNovels = async (pickId?: number) => {
    const [list, exp] = await Promise.all([
      archiveDB.novels.orderBy("updatedAt").reverse().toArray(),
      archiveDB.epubExports.orderBy("createdAt").reverse().limit(12).toArray(),
    ]);
    setNovels(list);
    setExportsList(exp);
    if (pickId) setSelectedId(pickId);
    else if (!selectedId && list[0]?.id !== undefined) setSelectedId(list[0].id);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      archiveDB.novels.orderBy("updatedAt").reverse().toArray(),
      archiveDB.epubExports.orderBy("createdAt").reverse().limit(12).toArray(),
    ]).then(([list, exp]) => {
      if (!active) return;
      setNovels(list);
      setExportsList(exp);
      setSelectedId((prev) => prev || list[0]?.id || 0);
    });
    return () => {
      active = false;
    };
  }, []);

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
        setCustomFilename(novel.title);
        setCoverDataUrl(novel.coverUrl || "");
        setCoverBlob(null);
      }
      setChapters(chs.map((c) => ({ ...c, included: true })));
      setRangeFrom(1);
      setRangeTo(Math.max(1, chs.length));
    });
  }, [selectedId]);

  const includedChapters = useMemo(() => chapters.filter((c) => c.included), [chapters]);

  const duplicateHashCount = useMemo(() => {
    const seen = new Set<string>();
    let dup = 0;
    for (const ch of chapters) {
      if (ch.hash && seen.has(ch.hash)) dup++;
      else if (ch.hash) seen.add(ch.hash);
    }
    return dup;
  }, [chapters]);

  const moveChapter = (idx: number, dir: -1 | 1) => {
    setChapters((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const applyRangeSelection = () => {
    const lo = Math.max(1, rangeFrom);
    const hi = Math.max(lo, rangeTo);
    setChapters((prev) =>
      prev.map((c, idx) => ({ ...c, included: idx + 1 >= lo && idx + 1 <= hi }))
    );
  };

  const handleSaveMetadata = async () => {
    if (!selectedId) return;
    await archiveDB.novels.update(selectedId, {
      title: title.trim() || "Untitled Novel",
      author: author.trim() || "Unknown Author",
      description,
      language: language.trim() || "en",
      updatedAt: new Date().toISOString(),
    });
    setSavedMetaMsg(true);
    setTimeout(() => setSavedMetaMsg(false), 2000);
    await reloadNovels(selectedId);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setBusyImport(true);
    try {
      const payload = await parseNovelFile(file, { autoSplit: true });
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
        adapterName: `${payload.sourceFormat.toUpperCase()} Import`,
      });
      await saveArchivedChapters(id, payload.chapters);
      await reloadNovels(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "File import failed.");
    } finally {
      setBusyImport(false);
    }
  };

  const handlePasteImport = async () => {
    if (!pasteTitle.trim() || !pasteBody.trim()) return;
    setErrorMsg(null);
    setBusyImport(true);
    try {
      const payload = await parsePastedContent({
        title: pasteTitle,
        content: pasteBody,
        autoSplit: true,
      });
      const { id } = await upsertArchivedNovel({
        title: payload.title,
        author: payload.author,
        description: "",
        coverUrl: "",
        genres: [],
        status: "Imported",
        language: "en",
        sourceUrl: payload.sourceUrl,
        adapterId: "import-paste",
        adapterName: "Pasted Content",
      });
      await saveArchivedChapters(id, payload.chapters);
      setPasteTitle("");
      setPasteBody("");
      setShowPasteModal(false);
      await reloadNovels(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to parse pasted content.");
    } finally {
      setBusyImport(false);
    }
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
        customFilename: customFilename.trim() || title.trim(),
        preset,
        volumeSize,
        paperTheme,
        textAlign,
        indentParagraphs,
        coverBlob,
        coverDataUrl: coverBlob ? null : coverDataUrl,
        chapters: includedChapters.map((c) => ({
          title: c.title,
          content: c.content,
          number: c.number,
        })),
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
        detail: `Exported ${res.filename} (${includedChapters.length} chapters${volumeSize > 0 ? `, grouped by ${volumeSize}` : ""})`,
        timestamp: new Date().toISOString(),
      });
      setExportsList(await archiveDB.epubExports.orderBy("createdAt").reverse().limit(12).toArray());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate EPUB 3");
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
            Professional OCF-Compliant EPUB 3 Engine
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
            EPUB 3 Studio
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
            Build validated EPUB 3 books from NOVARA archives, imported EPUB/HTML/TXT/MD files, or pasted authorized chapter text — 100% locally in your browser.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <label className="cursor-pointer">
            <span className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl bg-surface-2 border border-border-glass hover:border-cyan/50 text-xs font-medium text-text-primary transition-colors">
              <FileUp size={14} className="text-cyan" /> {busyImport ? "Importing…" : "Import EPUB / HTML / TXT"}
            </span>
            <input
              type="file"
              accept=".epub,.html,.htm,.txt,.md,.markdown"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
          </label>
          <Button size="sm" variant="outline" onClick={() => setShowPasteModal((v) => !v)}>
            <ClipboardPaste size={14} /> Paste Chapter Text
          </Button>
        </div>
      </div>

      {showPasteModal && (
        <div className="panel p-6 space-y-4 border-cyan/35">
          <h2 className="font-display text-lg font-semibold text-text-primary">Quick Add Authorized Chapters</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Novel title"
              className="h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
            />
          </div>
          <textarea
            rows={6}
            value={pasteBody}
            onChange={(e) => setPasteBody(e.target.value)}
            placeholder="Paste one or more chapters (auto-splits on Chapter N / Prologue / 第N章)…"
            className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-3.5 text-sm text-text-primary outline-none resize-y"
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busyImport || !pasteTitle.trim() || !pasteBody.trim()} onClick={handlePasteImport}>
              Save & Load in Studio
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowPasteModal(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {novels.length === 0 ? (
        <div className="panel p-10 text-center space-y-4">
          <p className="font-display text-xl font-semibold text-text-primary">Ready to create your first EPUB 3</p>
          <p className="text-sm text-text-secondary max-w-lg mx-auto">
            Import an existing EPUB, HTML, TXT, or Markdown file above — or paste authorized chapter text — to customize typography, cover artwork, volumes, and export a validated EPUB 3 book.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1.05fr_0.95fr] gap-6 items-start">
          {/* Metadata & EPUB 3 Options */}
          <div className="panel p-6 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-mono uppercase tracking-[0.16em] text-text-secondary">
                Select Private Archive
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
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Book Title</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none" />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Author</span>
                <input value={author} onChange={(e) => setAuthor(e.target.value)} className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none" />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Publisher</span>
                <input value={publisher} onChange={(e) => setPublisher(e.target.value)} className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none" />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Language (ISO)</span>
                <input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="en, zh, ja, ko, ar" className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none" />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Output Filename</span>
                <input value={customFilename} onChange={(e) => setCustomFilename(e.target.value)} placeholder="My_Novel.epub" className="w-full h-10 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none" />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Description / Synopsis</span>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-bg border border-border-glass focus:border-cyan/60 rounded-xl p-3.5 text-sm text-text-primary outline-none resize-y" />
            </label>

            <div className="flex items-center gap-3">
              <Button size="sm" variant="glass" onClick={handleSaveMetadata}>
                <Save size={13} /> Save Metadata to Archive
              </Button>
              {savedMetaMsg && <span className="text-xs font-mono text-success">Metadata saved</span>}
            </div>

            <div className="space-y-2 pt-2 border-t border-border-glass">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Typography Preset</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreset(p.id)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                      preset === p.id ? "border-cyan/60 bg-cyan/10" : "border-border-glass bg-bg hover:bg-surface-2"
                    }`}
                  >
                    <p className="text-sm font-medium text-text-primary">{p.label}</p>
                    <p className="text-[11px] text-text-muted mt-0.5">{p.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase text-text-muted">Volume Grouping</span>
                <Select
                  ariaLabel="Volume grouping"
                  value={String(volumeSize)}
                  onChange={(v) => setVolumeSize(Number(v))}
                  options={[
                    { value: "0", label: "Flat (None)" },
                    { value: "25", label: "25 ch / vol" },
                    { value: "50", label: "50 ch / vol" },
                    { value: "100", label: "100 ch / vol" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase text-text-muted">Paper Theme</span>
                <Select
                  ariaLabel="Paper theme"
                  value={paperTheme}
                  onChange={(v) => setPaperTheme(v as EPUBPaperTheme)}
                  options={[
                    { value: "light", label: "Classic Light" },
                    { value: "sepia", label: "Warm Sepia" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase text-text-muted">Text Align</span>
                <Select
                  ariaLabel="Text alignment"
                  value={textAlign}
                  onChange={(v) => setTextAlign(v as EPUBTextAlign)}
                  options={[
                    { value: "left", label: "Left (Ragged)" },
                    { value: "justify", label: "Justified" },
                  ]}
                />
              </div>
            </div>

            <ToggleSwitch
              checked={indentParagraphs}
              onChange={setIndentParagraphs}
              label="Indent first line of paragraphs"
              description="Classic printed-book style indentation (off = spaced block paragraphs)."
            />

            <div className="space-y-2">
              <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                Cover Artwork (max 5 MB JPG/PNG/WebP)
              </span>
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-border-glass-strong hover:border-cyan/60 bg-bg cursor-pointer text-sm text-text-secondary transition-colors">
                <Upload size={15} className="text-cyan" />
                <span>
                  {coverBlob
                    ? `Custom cover selected (${Math.round(coverBlob.size / 1024)} KB)`
                    : coverDataUrl.startsWith("data:image/")
                    ? "Using imported embedded cover (click to replace)"
                    : "Upload JPG, PNG, or WebP cover"}
                </span>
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
                <AlertTriangle size={15} className="shrink-0" /> {errorMsg}
              </div>
            )}

            {building && (
              <div className="space-y-1.5">
                <div className="w-full h-2 rounded-full bg-surface-2 overflow-hidden">
                  <div className="h-full bg-[image:var(--grad-arcane)] transition-all" style={{ width: `${progress.pct}%` }} />
                </div>
                <p className="text-xs font-mono text-text-muted">{progress.stage} ({progress.pct}%)</p>
              </div>
            )}

            <Button size="lg" className="w-full" disabled={building || includedChapters.length === 0} onClick={handleBuild}>
              <FileDown size={16} />
              {building ? "Generating EPUB 3…" : `Generate & Download EPUB 3 (${includedChapters.length} ch.)`}
            </Button>

            {lastValidation && (
              <div className="rounded-xl bg-bg border border-success/30 p-4 space-y-2 text-xs font-mono">
                <p className="text-success font-medium flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  {lastValidation.validation.valid ? "Valid EPUB 3 XML & spine verified" : "Validation errors found"}
                </p>
                <p className="text-text-secondary">
                  {lastValidation.filename} · {formatCompact(lastValidation.size)} bytes ·{" "}
                  {lastValidation.validation.chapterCount} ch
                  {lastValidation.validation.volumeCount > 0 ? ` · ${lastValidation.validation.volumeCount} vol` : ""} ·{" "}
                  {lastValidation.validation.entryCount} entries
                </p>
                {lastValidation.validation.warnings.map((w, i) => (
                  <p key={i} className="text-gold">Note: {w}</p>
                ))}
                {lastValidation.validation.errors.map((e, i) => (
                  <p key={i} className="text-danger">Error: {e}</p>
                ))}
              </div>
            )}
          </div>

          {/* Chapter Selection & Range + Export History */}
          <div className="space-y-6">
            <div className="panel overflow-hidden">
              <div className="px-5 py-4 border-b border-border-glass bg-surface-2/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display font-semibold text-base text-text-primary">
                    Chapters ({includedChapters.length}/{chapters.length})
                  </h2>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <button type="button" onClick={() => setChapters((prev) => prev.map((c) => ({ ...c, included: true })))} className="text-cyan hover:underline cursor-pointer">All</button>
                    <span className="text-text-muted">·</span>
                    <button type="button" onClick={() => setChapters((prev) => prev.map((c) => ({ ...c, included: false })))} className="text-text-secondary hover:underline cursor-pointer">None</button>
                    <span className="text-text-muted">·</span>
                    <button type="button" onClick={() => setChapters((prev) => prev.map((c) => ({ ...c, included: !c.included })))} className="text-text-secondary hover:underline cursor-pointer">Invert</button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="text-text-muted">Range:</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, chapters.length)}
                    value={rangeFrom}
                    onChange={(e) => setRangeFrom(Number(e.target.value))}
                    className="w-16 h-7 rounded-lg bg-bg border border-border-glass px-2 text-text-primary"
                  />
                  <span className="text-text-muted">to</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, chapters.length)}
                    value={rangeTo}
                    onChange={(e) => setRangeTo(Number(e.target.value))}
                    className="w-16 h-7 rounded-lg bg-bg border border-border-glass px-2 text-text-primary"
                  />
                  <Button size="sm" variant="glass" onClick={applyRangeSelection}>Apply</Button>
                </div>
                {duplicateHashCount > 0 && (
                  <p className="text-[11px] font-mono text-gold">
                    ⚠ {duplicateHashCount} chapter(s) share identical content hashes.
                  </p>
                )}
              </div>

              <div className="max-h-[440px] overflow-y-auto divide-y divide-border-glass/60">
                {chapters.map((ch, idx) => (
                  <div key={ch.id ?? idx} className="px-4 py-3 flex items-center gap-3 hover:bg-surface-2/50 transition-colors">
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
                        #{ch.number || idx + 1} · {ch.wordCount.toLocaleString()} words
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
                <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan">Recent EPUB 3 Exports</h3>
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
