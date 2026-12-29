"use client";

import { Component, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { Sparkles as SparkleIcon, ArrowRight, Flame, Archive } from "lucide-react";
import { SearchBar } from "@/components/layout/SearchBar";
import { Button } from "@/components/ui/Button";
import { NOVELS } from "@/lib/data/novels";
import { formatCompact } from "@/lib/utils";

function Hero3DFallback() {
  return (
    <div className="relative h-full w-full flex items-center justify-center" aria-hidden>
      <div className="relative h-56 w-56 rounded-full border border-cyan/25 bg-[radial-gradient(circle,rgba(139,92,246,0.22),transparent_68%)] flex items-center justify-center">
        <div className="h-36 w-28 rounded-xl border border-cyan/40 bg-gradient-to-br from-arcane/40 to-cyan/20 shadow-[var(--shadow-glow-arcane)] -rotate-8" />
        <div className="absolute h-36 w-28 rounded-xl border border-arcane-soft/40 bg-gradient-to-br from-surface-2 to-arcane/30 shadow-[var(--shadow-depth)] rotate-8 translate-x-6 -translate-y-2" />
      </div>
    </div>
  );
}

class Hero3DErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return <Hero3DFallback />;
    return this.props.children;
  }
}

const Hero3D = dynamic(() => import("./Hero3D").then((m) => m.Hero3D), {
  ssr: false,
  loading: () => <Hero3DFallback />,
});

const STATS = [
  { label: "Novels in catalog", value: `${NOVELS.length}` },
  {
    label: "Chapters indexed",
    value: formatCompact(NOVELS.reduce((sum, n) => sum + n.chapterCount, 0)),
  },
  {
    label: "Total archive reads",
    value: formatCompact(NOVELS.reduce((sum, n) => sum + n.views, 0)),
  },
];

export function HeroSection() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out", clearProps: "transform,opacity" } });
      tl.from("[data-hero-eyebrow]", { opacity: 0, y: 10, duration: 0.35 })
        .from("[data-hero-title]", { opacity: 0, y: 14, duration: 0.45 }, "-=0.25")
        .from("[data-hero-sub]", { opacity: 0, y: 10, duration: 0.4 }, "-=0.3")
        .from("[data-hero-search]", { opacity: 0, y: 8, duration: 0.35 }, "-=0.25")
        .from("[data-hero-cta] > *", { opacity: 0, y: 8, stagger: 0.04, duration: 0.3 }, "-=0.25")
        .from("[data-hero-stat]", { opacity: 0, y: 8, stagger: 0.04, duration: 0.3 }, "-=0.2");
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <section
      ref={root}
      className="relative overflow-hidden border-b border-border-glass archive-grid-bg"
      style={{ background: "var(--grad-hero)" }}
    >
      {/* Subtle atmospheric glow orbs */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/4 h-[380px] w-[380px] rounded-full bg-cyan/10 blur-[110px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-12 right-1/6 h-[420px] w-[420px] rounded-full bg-arcane/16 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-bg to-transparent"
      />

      <div className="relative container-archive py-14 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] items-center gap-10 lg:gap-12">
          {/* Left Column: Copy, Search, CTAs, Stats */}
          <div className="min-w-0 max-w-2xl">
            <span
              data-hero-eyebrow
              className="inline-flex items-center gap-2 font-mono text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.14em] sm:tracking-[0.2em] text-cyan bg-cyan/10 border border-cyan/25 rounded-full px-3 sm:px-3.5 py-1.5 mb-6"
            >
              <SparkleIcon size={12} className="shrink-0" /> Next-Gen Digital Novel Archive
            </span>

            <h1
              data-hero-title
              className="font-display text-4xl sm:text-5xl xl:text-[3.65rem] font-semibold leading-[1.08] tracking-tight text-text-primary text-balance"
            >
              Worlds still being{" "}
              <span className="text-gradient-arcane italic pr-1">translated</span>
              , read the moment they land.
            </h1>

            <p
              data-hero-sub
              className="mt-5 text-base sm:text-lg text-text-secondary max-w-xl leading-relaxed"
            >
              Novara tracks ongoing cultivation epics, cyberpunk noir, and
              progression fantasy from raw release to your library — with a
              reader built for people who read for six hours straight.
            </p>

            <div data-hero-search className="mt-8">
              <SearchBar variant="hero" />
            </div>

            <div data-hero-cta className="mt-6 flex flex-wrap items-center gap-3">
              <Link href="/browse">
                <Button size="lg" magnetic>
                  Start Reading <ArrowRight size={16} />
                </Button>
              </Link>
              <Link href="/rankings">
                <Button size="lg" variant="glass">
                  <Flame size={16} className="text-ember" /> Trending
                </Button>
              </Link>
              <a href="#archiver">
                <Button size="lg" variant="ghost">
                  <Archive size={16} /> Open Archiver
                </Button>
              </a>
            </div>

            <div className="mt-10 pt-7 border-t border-border-glass grid grid-cols-3 gap-4 sm:gap-8 max-w-lg">
              {STATS.map((s) => (
                <div data-hero-stat key={s.label} className="min-w-0">
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-text-primary tabular-nums">
                    {s.value}
                  </p>
                  <p className="text-xs text-text-muted mt-1 leading-snug">
                    {s.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Dedicated 3D Archive Stage */}
          <div className="relative h-[280px] sm:h-[360px] lg:h-[480px] w-full">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-6 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.18)_0%,rgba(34,211,238,0.08)_45%,transparent_72%)] blur-2xl"
            />
            <Hero3DErrorBoundary>
              <Hero3D />
            </Hero3DErrorBoundary>
          </div>
        </div>
      </div>
    </section>
  );
}
