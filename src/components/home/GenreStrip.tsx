import Link from "next/link";
import { ALL_GENRES, NOVELS } from "@/lib/data/novels";

export function GenreStrip() {
  return (
    <div className="flex flex-wrap gap-2.5">
      {ALL_GENRES.map((g) => {
        const count = NOVELS.filter((n) => n.genres.includes(g)).length;
        return (
          <Link
            key={g}
            href={`/genres/${encodeURIComponent(g.toLowerCase())}`}
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-full glass text-sm font-medium text-text-secondary hover:text-text-primary hover:border-cyan/50 hover:bg-surface-2/90 transition-all"
          >
            <span>{g}</span>
            <span className="font-mono text-[10px] text-text-muted group-hover:text-cyan transition-colors">
              {count}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
