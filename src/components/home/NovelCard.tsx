"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Star, BookOpen, Flame } from "lucide-react";
import { Novel } from "@/types/novel";
import { formatCompact } from "@/lib/utils";

export function NovelCard({
  novel,
  rank,
  showUpdated = false,
}: {
  novel: Novel;
  rank?: number;
  showUpdated?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(50);
  const my = useMotionValue(50);
  const rotateX = useSpring(useTransform(my, [0, 100], [6, -6]), { stiffness: 240, damping: 24 });
  const rotateY = useSpring(useTransform(mx, [0, 100], [-7, 7]), { stiffness: 240, damping: 24 });
  const sheen = useMotionTemplate`radial-gradient(240px circle at ${mx}% ${my}%, rgba(255,255,255,0.22), transparent 62%)`;

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    mx.set(((e.clientX - rect.left) / rect.width) * 100);
    my.set(((e.clientY - rect.top) / rect.height) * 100);
  }

  function handleLeave() {
    mx.set(50);
    my.set(50);
  }

  const [from, to] = novel.coverGradient;
  const statusColor =
    novel.status === "ongoing"
      ? "text-emerald-300 border-emerald-400/35"
      : novel.status === "completed"
      ? "text-cyan-300 border-cyan-400/35"
      : novel.status === "hiatus"
      ? "text-amber-300 border-amber-400/35"
      : "text-rose-300 border-rose-400/35";

  return (
    <Link
      href={`/novel/${novel.slug}`}
      className="block group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 rounded-2xl"
      style={{ perspective: 900 }}
    >
      <motion.div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        className="w-full"
      >
        {/* Cover Frame */}
        <div className="relative rounded-2xl overflow-hidden border border-border-glass group-hover:border-cyan/40 transition-colors duration-300 shadow-[var(--shadow-depth)] aspect-[3/4.15] bg-surface-2">
          <div
            className="absolute inset-0 transition-transform duration-500 group-hover:scale-105"
            style={{ background: `linear-gradient(155deg, ${from} 0%, ${to} 115%)` }}
          />
          {/* Subtle spine shading */}
          <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/35 to-transparent" />
          <div className="absolute inset-0 opacity-60 mix-blend-overlay noise-overlay" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060911]/95 via-[#060911]/35 to-black/15" />

          {/* Cursor-follow sheen */}
          <motion.div
            className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
            style={{ background: sheen }}
          />

          {/* Top bar */}
          <div className="absolute inset-x-0 top-0 p-3 flex items-start justify-between gap-2">
            {rank ? (
              <span className="font-display italic text-2xl leading-none font-bold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                {String(rank).padStart(2, "0")}
              </span>
            ) : (
              <span />
            )}
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-mono font-medium uppercase tracking-wider bg-black/60 backdrop-blur-md ${statusColor}`}
            >
              {novel.status}
            </span>
          </div>

          {/* Decorative initial watermark */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-serif italic text-[7rem] leading-none text-white/[0.12] select-none"
          >
            {novel.title.slice(0, 1)}
          </span>

          {/* Bottom metadata on cover */}
          <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1.5">
            <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-white/75 truncate">
              {novel.genres[0]}
            </p>
            <h3 className="font-display text-base sm:text-[17px] font-semibold leading-snug text-white line-clamp-2 group-hover:text-cyan-200 transition-colors">
              {novel.title}
            </h3>
            <p className="text-xs text-white/70 truncate">{novel.author}</p>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/15 text-[11px] font-mono text-white/85">
              <span className="inline-flex items-center gap-1">
                <Star size={11} className="text-amber-300" fill="currentColor" />
                {novel.rating.toFixed(1)}
              </span>
              <span className="inline-flex items-center gap-1">
                <BookOpen size={11} className="text-cyan-300" />
                {novel.chapterCount} ch
              </span>
              <span className="inline-flex items-center gap-1">
                <Flame size={11} className="text-rose-300" />
                {formatCompact(novel.views)}
              </span>
            </div>
            {showUpdated && (
              <p className="text-[10px] font-mono text-cyan-200/90 pt-0.5">
                {novel.originLanguage} · {novel.year}
              </p>
            )}
          </div>
        </div>
      </motion.div>
    </Link>
  );
}
