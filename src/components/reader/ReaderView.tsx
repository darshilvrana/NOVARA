"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { Novel } from "@/types/novel";
import { useReaderSettings } from "@/store/reader-settings";
import { useAccountStore } from "@/store/account";
import { ReaderSettingsPanel } from "./ReaderSettingsPanel";
import { cn } from "@/lib/utils";

const BG_MAP: Record<string, { bg: string; fg: string; muted: string; border: string }> = {
  void: {
    bg: "#080c14",
    fg: "#e6edf5",
    muted: "#7c8ca1",
    border: "rgba(148,163,184,0.16)",
  },
  midnight: {
    bg: "#0d1626",
    fg: "#dce8f5",
    muted: "#7b93b0",
    border: "rgba(148,163,184,0.18)",
  },
  sepia: {
    bg: "#f4ead5",
    fg: "#332819",
    muted: "#7a664b",
    border: "rgba(60,47,30,0.16)",
  },
  paper: {
    bg: "#fbfaf7",
    fg: "#1e1c18",
    muted: "#6b655c",
    border: "rgba(30,28,24,0.12)",
  },
};

const FONT_MAP: Record<string, string> = {
  serif: "var(--font-serif)",
  sans: "var(--font-sans)",
  "dyslexic-friendly": "var(--font-sans)",
};

function smartQuote(text: string) {
  return text
    .replace(/"([^"]*)"/g, "\u201c$1\u201d")
    .replace(/(\w)'(\w)/g, "$1\u2019$2")
    .replace(/'([^']+)'/g, "\u2018$1\u2019")
    .replace(/'/g, "\u2019");
}

export function ReaderView({
  novel,
  chapterNumber,
  paragraphs,
}: {
  novel: Novel;
  chapterNumber: number;
  paragraphs: string[];
}) {
  const router = useRouter();
  const s = useReaderSettings();
  const user = useAccountStore((st) => st.user);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [progress, setProgress] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRaf = useRef<number | null>(null);

  const chapter = novel.chapters.find((c) => c.number === chapterNumber);
  const hasPrev = novel.chapters.some((c) => c.number === chapterNumber - 1);
  const hasNext = novel.chapters.some((c) => c.number === chapterNumber + 1);
  const orderedChapters = [...novel.chapters].sort((a, b) => a.number - b.number);

  // Record real reading session when authenticated
  const startedAtRef = useRef<number>(0);
  useEffect(() => {
    if (!user || !chapter) return;
    startedAtRef.current = Date.now();
    // Initial open record
    fetch("/api/account/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        novelSlug: novel.slug,
        novelTitle: novel.title,
        chapterNumber: chapter.number,
        chapterTitle: chapter.title,
        progressPct: 10,
        durationSec: 0,
        completedChapter: false,
      }),
    }).catch(() => {});

    return () => {
      const elapsed = Math.round((Date.now() - startedAtRef.current) / 1000);
      if (elapsed >= 5) {
        fetch("/api/account/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            novelSlug: novel.slug,
            novelTitle: novel.title,
            chapterNumber: chapter.number,
            chapterTitle: chapter.title,
            progressPct: elapsed >= 30 ? 100 : 50,
            durationSec: Math.min(elapsed, 7200),
            completedChapter: elapsed >= 30,
          }),
        }).catch(() => {});
      }
    };
  }, [user, chapter, novel.slug, novel.title]);

  const goPrev = useCallback(() => {
    if (hasPrev) router.push(`/novel/${novel.slug}/chapter/${chapterNumber - 1}`);
  }, [hasPrev, router, novel.slug, chapterNumber]);

  const goNext = useCallback(() => {
    if (hasNext) router.push(`/novel/${novel.slug}/chapter/${chapterNumber + 1}`);
  }, [hasNext, router, novel.slug, chapterNumber]);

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
        case "arrowleft":
          goPrev();
          break;
        case "arrowright":
          goNext();
          break;
        case "f":
          setFullscreen((v) => !v);
          break;
        case "a":
          s.toggleAutoScroll();
          break;
        case "s":
          setSettingsOpen((v) => !v);
          setTocOpen(false);
          break;
        case "t":
          setTocOpen((v) => !v);
          setSettingsOpen(false);
          break;
        case "escape":
          setSettingsOpen(false);
          setTocOpen(false);
          setFullscreen(false);
          break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPrev, goNext, s]);

  const theme = BG_MAP[s.background];
  if (!chapter) return null;

  return (
    <div
      ref={containerRef}
      className={cn(
        "min-h-screen transition-colors duration-300",
        fullscreen && "fixed inset-0 z-[60] overflow-y-auto"
      )}
      style={{ background: theme.bg, color: theme.fg }}
    >
      {/* Reading progress hairline */}
      <div className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-black/15">
        <div
          className="h-full bg-[image:var(--grad-arcane)] transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Top Reader Toolbar */}
      <header
        className="sticky top-0 z-40 backdrop-blur-xl border-b h-14 px-3 sm:px-6 flex items-center gap-3"
        style={{ background: `${theme.bg}e0`, borderColor: theme.border }}
      >
        <Link
          href={`/novel/${novel.slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium opacity-75 hover:opacity-100 shrink-0 transition-opacity"
        >
          <ArrowLeft size={16} />
          <span className="hidden sm:inline">Novel</span>
        </Link>

        <div className="min-w-0 flex-1 text-center">
          <p className="text-sm font-medium truncate leading-tight">{novel.title}</p>
          <p
            className="text-[11px] truncate font-mono"
            style={{ color: theme.muted }}
          >
            Ch. {chapter.number} · {chapter.title} · {Math.round(progress)}%
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => s.toggleAutoScroll()}
            aria-label={s.autoScrolling ? "Pause auto-scroll" : "Start auto-scroll"}
            title="Auto-scroll (A)"
            className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer transition-colors"
          >
            {s.autoScrolling ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTocOpen(true);
              setSettingsOpen(false);
            }}
            aria-label="Table of contents"
            title="Table of contents (T)"
            className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer transition-colors"
          >
            <List size={16} />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            aria-label="Toggle fullscreen"
            title="Fullscreen (F)"
            className="hidden sm:grid h-9 w-9 rounded-full place-items-center hover:bg-black/10 cursor-pointer transition-colors"
          >
            {fullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(true);
              setTocOpen(false);
            }}
            aria-label="Reader settings"
            title="Settings (S)"
            className="h-9 w-9 rounded-full grid place-items-center hover:bg-black/10 cursor-pointer transition-colors"
          >
            <Settings2 size={16} />
          </button>
        </div>
      </header>

      {/* Reading Surface */}
      <article
        className="mx-auto px-5 sm:px-8 py-12 sm:py-16"
        style={{
          maxWidth: s.contentWidth,
          fontFamily: FONT_MAP[s.fontFamily],
          fontSize: s.fontSize,
          lineHeight: s.lineHeight,
          letterSpacing: s.fontFamily === "dyslexic-friendly" ? "0.025em" : undefined,
        }}
      >
        <div className="text-center mb-10 sm:mb-12 space-y-2 pb-8 border-b" style={{ borderColor: theme.border }}>
          <p
            className="font-mono text-xs uppercase tracking-[0.22em]"
            style={{ color: theme.muted }}
          >
            Chapter {chapter.number}
          </p>
          <h1
            className="font-display text-2xl sm:text-4xl font-semibold tracking-tight leading-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {chapter.title}
          </h1>
          <p className="font-mono text-xs pt-1" style={{ color: theme.muted }}>
            {chapter.words.toLocaleString()} words
          </p>
        </div>

        <div className="space-y-6">
          {paragraphs.map((p, i) => (
            <p key={i} className="text-pretty">
              {s.smartQuotes ? smartQuote(p) : p}
            </p>
          ))}
        </div>
      </article>

      {/* Bottom Chapter Navigation */}
      <nav
        aria-label="Chapter navigation"
        className="mx-auto px-5 sm:px-8 pb-20 pt-8 border-t flex items-center justify-between gap-4"
        style={{ maxWidth: s.contentWidth, borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={!hasPrev}
          className="inline-flex items-center gap-2 text-sm font-medium px-5 py-3 rounded-xl border disabled:opacity-30 disabled:cursor-not-allowed hover:bg-black/10 cursor-pointer transition-colors"
          style={{ borderColor: theme.border }}
        >
          <ChevronLeft size={16} /> Previous
        </button>

        <button
          type="button"
          onClick={() => setTocOpen(true)}
          className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider px-4 py-2.5 rounded-xl border hover:bg-black/10 cursor-pointer transition-colors"
          style={{ borderColor: theme.border, color: theme.muted }}
        >
          <List size={14} /> Chapters
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={!hasNext}
          className="inline-flex items-center gap-2 text-sm font-medium px-5 py-3 rounded-xl border disabled:opacity-30 disabled:cursor-not-allowed hover:bg-black/10 cursor-pointer transition-colors"
          style={{ borderColor: theme.border }}
        >
          Next <ChevronRight size={16} />
        </button>
      </nav>

      {/* Table of Contents Slide-over Drawer */}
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
              role="dialog"
              aria-label="Table of contents"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 280 }}
              className="fixed left-0 top-0 bottom-0 w-full sm:w-[360px] bg-surface-1 text-text-primary border-r border-border-glass-strong shadow-2xl z-50 flex flex-col"
            >
              <div className="p-5 border-b border-border-glass flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan">
                    Table of Contents
                  </p>
                  <h3 className="font-display text-base font-semibold truncate mt-0.5">
                    {novel.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setTocOpen(false)}
                  aria-label="Close table of contents"
                  className="h-8 w-8 rounded-full bg-surface-2 border border-border-glass grid place-items-center text-text-secondary hover:text-text-primary cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border-glass/60">
                {orderedChapters.map((c) => {
                  const active = c.number === chapterNumber;
                  return (
                    <Link
                      key={c.id}
                      href={`/novel/${novel.slug}/chapter/${c.number}`}
                      onClick={() => setTocOpen(false)}
                      className={cn(
                        "block px-5 py-3 text-sm transition-colors",
                        active
                          ? "bg-cyan/12 text-cyan font-medium border-l-2 border-cyan"
                          : "text-text-secondary hover:bg-surface-2 hover:text-text-primary"
                      )}
                    >
                      <span className="font-mono text-xs opacity-70 mr-2">
                        {c.number}.
                      </span>
                      {c.title}
                    </Link>
                  );
                })}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ReaderSettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
