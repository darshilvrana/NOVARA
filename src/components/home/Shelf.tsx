"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Novel } from "@/types/novel";
import { NovelCard } from "./NovelCard";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function Shelf({
  eyebrow,
  title,
  description,
  novels,
  href,
  hrefLabel,
  ranked = false,
  layout = "carousel",
}: {
  eyebrow: string;
  title: string;
  description?: string;
  novels: Novel[];
  href?: string;
  hrefLabel?: string;
  ranked?: boolean;
  layout?: "carousel" | "grid";
}) {
  const scroller = useRef<HTMLDivElement>(null);

  function scroll(dir: 1 | -1) {
    scroller.current?.scrollBy({ left: dir * 600, behavior: "smooth" });
  }

  return (
    <section className="relative">
      <div className="flex items-end justify-between gap-4">
        <div className="flex-1 min-w-0">
          <SectionHeading
            eyebrow={eyebrow}
            title={title}
            description={description}
            href={href}
            hrefLabel={hrefLabel}
          />
        </div>
        {layout === "carousel" && (
          <div className="hidden sm:flex items-center gap-2 mb-6 shrink-0">
            <button
              type="button"
              onClick={() => scroll(-1)}
              aria-label="Scroll left"
              className="h-9 w-9 rounded-full glass flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-cyan/50 transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              aria-label="Scroll right"
              className="h-9 w-9 rounded-full glass flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-cyan/50 transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {layout === "grid" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {novels.map((n, i) => (
            <NovelCard key={n.id} novel={n} rank={ranked ? i + 1 : undefined} />
          ))}
        </div>
      ) : (
        <div
          ref={scroller}
          className="flex gap-4 sm:gap-5 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth scrollbar-none"
        >
          {novels.map((n, i) => (
            <div
              key={n.id}
              className="w-[180px] sm:w-[215px] lg:w-[228px] shrink-0 snap-start"
            >
              <NovelCard novel={n} rank={ranked ? i + 1 : undefined} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
