"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Settings2,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Play,
  Pause,
  List,
  ArrowLeft,
  X,
} from "lucide-react";
import {
  archiveDB,
  type ArchivedChapter,
  type ArchivedNovel,
} from "@/lib/archive/db";
import { useReaderSettings } from "@/store/reader-settings";
import { ReaderSettingsPanel } from "@/components/reader/ReaderSettingsPanel";
import { cn } from "@/lib/utils";

const BG_MAP: Record<string, { bg: string; fg: string; muted: string; border: string }> = {
  void: { bg: "#080c14", fg: "#e6edf5", muted: "#7c8ca1", border: "rgba(148,163,184,0.16)" },
  midnight: { bg: "#0d1626", fg: "#dce8f5", muted: "#7b93b0", border: "rgba(148,163,184,0.18)" },
  sepia: { bg: "#f4ead5", fg: "#332819", muted: "#7a664b", border: "rgba(60,47,30,0.16)" },
  paper: { bg: "#fbfaf7", fg: "#1e1c18", muted: "#6b655c", border: "rgba(30,28,24,0.12)" },
};

const FONT_MAP: Record<string, string> = {
  serif: "var(--font-serif)",
  sans: "var(--font-sans)",
  "dyslexic-friendly": "var(--font-sans)",
};

export default function ArchivedReaderPage() {
  const params = useParams<{ id: string; number: string }>();
  const router = useRouter();
  const novelId = Number(params.id);
  const chapterNumber = Number(params.number);

  const s = useReaderSettings();
  const [novel, setNovel] = useState<ArchivedNovel | null>(null);
  const [chapters, setChapters] = useState<ArchivedChapter[]>([]);
  const [chapter, setChapter] = useState<ArchivedChapter | null>(null);
  const [loading, setLoading] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [progress, setProgress] = useState(0);
  const scrollRaf = useRef<number | null>(null);

  useEffect(() => {
    Promise.all([
      archiveDB.novels.get(novelId),
      archiveDB.chapters.where("novelId").equals(novelId).sortBy("number"),
    ]).then(([n, chs]) => {
      setNovel(n ?? null);
      setChapters(chs);
      const found = chs.find((c) => c.number === chapterNumber) ?? null;
      setChapter(found);
      setLoading(false);
      if (n?.id && found) {
        archiveDB.novels.update(n.id, { lastReadChapter: found.number }).catch(() => {});
      }
    });
  }, [novelId, chapterNumber]);

  const currentIdx = chapters.findIndex((c) => c.number === chapterNumber);
  const prevChapter = currentIdx > 0 ? chapters[currentIdx - 1] : null;
  const nextChapter = currentIdx >= 0 && currentIdx < chapters.length - 1 ? chapters[currentIdx + 1] : null;

  const goPrev = useCallback(() => {
    if (prevChapter) router.push(`/archived/${novelId}/chapter/${prevChapter.number}`);
  }, [prevChapter, router, novelId]);

  const goNext = useCallback(() => {
    if (nextChapter) router.push(`/archived/${novelId}/chapter/${nextChapter.number}`);
  }, [nextChapter, router, novelId]);

  useEffect(() => {
    function onScroll() {
      const h = document.documentElement;
      const scrollable = h.scrollHeight - h.clientHeight;
      setProgress(scrollable > 0 ? Math.min(100, (h.scrollTop / scrollable) * 100) : 0);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    function tick() {
      if (s.autoScrolling) {
        window.scrollBy({ top: s.autoScrollSpeed / 24 });
        scrollRaf.current = requestAnimationFrame(tick);
      }
    }
    if (s.autoScrolling) scrollRaf.current = requestAnimationFrame(tick);
    return () => {
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
    };
  }, [s.autoScrolling, s.autoScrollSpeed]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      switch (e.key.toLowerCase()) {
        case "arrowleft": goPrev(); break;
        case "arrowright": goNext(); break;
        case "f": setFullscreen((v) => !v); break;
        case "a": s.toggleAutoScroll(); break;
        case "s": setSettingsOpen((v) => !v); setTocOpen(false); break;
        case "t": setTocOpen((v) => !v); setSettingsOpen(false); break;
        case "escape": setSettingsOpen(false); setTocOpen(false); setFullscreen(false); break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPrev, goNext, s]);

  const theme = BG_MAP[s.background];

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-bg text-text-muted text-sm">
        Loading archived chapter…
      </div>
    );
  }

  if (!novel || !chapter) {
    return (
      <div className="min-h-screen grid place-items-center bg-bg text-text-primary p-6 text-center space-y-3">
        <p className="font-display text-2xl font-semibold">Chapter not found in local archive</p>
        <Link href="/library" className="text-cyan text-sm underline">Return to Archive Library</Link>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "min-h-screen transition-colors duration-300",
        fullscreen && "fixed inset-0 z-[60] overflow-y-auto"
      )}
      style={{ background: theme.bg, color: theme.fg }}
    >
      <div className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-black/15">
        <div className="h-full bg-[image:var(--grad-arcane)] transition-[width]" style={{ width: `${progress}%` }} />
      </div>

      <header
        className="sticky top-0 z-40 backdrop-blur-xl border-b h-14 px-3 sm:px-6 flex items-center gap-3"
        style={{ background: `${theme.bg}e0`, borderColor: theme.border }}
      >
        <Link
          href={`/archived/${novel.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium opacity-75 hover:opacity-100 shrink-0"
        >
          <ArrowLeft size={16} /> <span className="hidden sm:inline">Novel</span>
        </Link>

        <div className="min-w-0 flex-1 text-center">
          <p className="text-sm font-medium truncate">{novel.title}</p>
          <p className="text-[11px] font-mono truncate" style={{ color: theme.muted }}>
            Ch. {chapter.number} · {chapter.title} · {Math.round(progress)}%
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={() => s.toggleAutoScroll()} className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer" aria-label="Toggle auto-scroll">
            {s.autoScrolling ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button type="button" onClick={() => { setTocOpen(true); setSettingsOpen(false); }} className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer" aria-label="Table of contents">
            <List size={16} />
          </button>
          <button type="button" onClick={() => setFullscreen((v) => !v)} className="hidden sm:grid h-9 w-9 rounded-full place-items-center hover:bg-black/10 cursor-pointer" aria-label="Toggle fullscreen">
            {fullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
          <button type="button" onClick={() => { setSettingsOpen(true); setTocOpen(false); }} className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer" aria-label="Reader settings">
            <Settings2 size={16} />
          </button>
        </div>
      </header>

      <article
        className="mx-auto px-5 sm:px-8 py-12 sm:py-16"
        style={{
          maxWidth: s.contentWidth,
          fontFamily: FONT_MAP[s.fontFamily],
          fontSize: s.fontSize,
          lineHeight: s.lineHeight,
        }}
      >
        <div className="text-center mb-10 pb-8 border-b space-y-2" style={{ borderColor: theme.border }}>
          <p className="font-mono text-xs uppercase tracking-[0.22em]" style={{ color: theme.muted }}>
            Chapter {chapter.number} · Offline Archive
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
            {chapter.title}
          </h1>
          <p className="font-mono text-xs" style={{ color: theme.muted }}>
            {chapter.wordCount.toLocaleString()} words
          </p>
        </div>

        {/* Content is strictly allowlist-sanitized by content-cleaner.ts before storage */}
        <div
          className="space-y-5 [&_p]:leading-[inherit] [&_h1]:font-display [&_h2]:font-display [&_h3]:font-display [&_blockquote]:border-l-2 [&_blockquote]:border-cyan/40 [&_blockquote]:pl-4 [&_blockquote]:italic [&_img]:rounded-xl [&_img]:mx-auto [&_img]:my-6"
          dangerouslySetInnerHTML={{ __html: chapter.content }}
        />
      </article>

      <nav
        className="mx-auto px-5 sm:px-8 pb-20 pt-8 border-t flex items-center justify-between gap-4"
        style={{ maxWidth: s.contentWidth, borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={!prevChapter}
          className="inline-flex items-center gap-2 text-sm font-medium px-5 py-3 rounded-xl border disabled:opacity-30 cursor-pointer"
          style={{ borderColor: theme.border }}
        >
          <ChevronLeft size={16} /> Previous
        </button>
        <button
          type="button"
          onClick={goNext}
          disabled={!nextChapter}
          className="inline-flex items-center gap-2 text-sm font-medium px-5 py-3 rounded-xl border disabled:opacity-30 cursor-pointer"
          style={{ borderColor: theme.border }}
        >
          Next <ChevronRight size={16} />
        </button>
      </nav>

      <AnimatePresence>
        {tocOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTocOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 280 }}
              className="fixed left-0 top-0 bottom-0 w-full sm:w-[360px] bg-surface-1 text-text-primary border-r border-border-glass-strong shadow-2xl z-50 flex flex-col"
            >
              <div className="p-5 border-b border-border-glass flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan">Table of Contents</p>
                  <h3 className="font-display text-base font-semibold truncate">{novel.title}</h3>
                </div>
                <button type="button" onClick={() => setTocOpen(false)} className="h-8 w-8 rounded-full bg-surface-2 border border-border-glass grid place-items-center cursor-pointer">
                  <X size={15} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border-glass/60">
                {chapters.map((c) => (
                  <Link
                    key={c.id}
                    href={`/archived/${novel.id}/chapter/${c.number}`}
                    onClick={() => setTocOpen(false)}
                    className={cn(
                      "block px-5 py-3 text-sm transition-colors",
                      c.number === chapterNumber
                        ? "bg-cyan/12 text-cyan font-medium border-l-2 border-cyan"
                        : "text-text-secondary hover:bg-surface-2 hover:text-text-primary"
                    )}
                  >
                    <span className="font-mono text-xs opacity-70 mr-2">{c.number}.</span>
                    {c.title}
                  </Link>
                ))}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ReaderSettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
