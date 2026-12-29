import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ALL_GENRES, NOVELS } from "@/lib/data/novels";

export const metadata: Metadata = {
  title: "Genres — Novara",
  description: "Browse Novara novels by genre.",
};

const GENRE_DESCRIPTIONS: Record<string, string> = {
  Action: "High-stakes duels, escalating battles, and relentless kinetic momentum.",
  Comedy: "Sharp banter, absurd situations, and protagonists who refuse to follow the script.",
  Cultivation: "Qi, sects, tribulations, and the long ascent past mortal limits.",
  Cyberpunk: "Neon-drenched megacities, corporate intrigue, and fractured identities.",
  Drama: "Character-driven tension, difficult choices, and emotional weight.",
  Fantasy: "Original magic systems, sprawling kingdoms, and myth-scale stakes.",
  Horror: "Creeping dread, eldritch mysteries, and worlds that push back.",
  LitRPG: "Stats, classes, quests, and dungeon rules baked into reality.",
  Mystery: "Clues layered across chapters, unreliable witnesses, and hidden agendas.",
  Political: "Succession battles, court diplomacy, and power won without drawing steel.",
  Regression: "Second chances, future knowledge, and rewriting costly mistakes.",
  Romance: "Slow-burn tension, earned trust, and relationships woven into the plot.",
  "School Life": "Academies, rivalries, exams, and formative alliances.",
  "Sci-Fi": "Deep space, generation ships, synthetic minds, and speculative futures.",
  "Slice of Life": "Quiet moments, cozy atmospheres, and lived-in fantasy worlds.",
  Thriller: "Tight pacing, ticking clocks, and twists around every turn.",
};

export default function GenresPage() {
  return (
    <div className="container-archive py-10 sm:py-14 space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          Taxonomy
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          Explore by Genre
        </h1>
        <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
          Jump straight into the worlds, pacing, and tropes that match your next six-hour read.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
        {ALL_GENRES.map((genre) => {
          const matching = NOVELS.filter((n) => n.genres.includes(genre));
          const sample = matching[0];
          const [from, to] = sample?.coverGradient ?? ["#8b5cf6", "#22d3ee"];

          return (
            <Link
              key={genre}
              href={`/genres/${encodeURIComponent(genre.toLowerCase())}`}
              className="group relative rounded-2xl border border-border-glass hover:border-cyan/45 bg-surface-1 p-5 overflow-hidden transition-all duration-300 flex flex-col justify-between gap-4 min-h-[156px]"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-20 blur-2xl group-hover:opacity-35 transition-opacity"
                style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
              />
              <div className="relative space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold text-text-primary group-hover:text-cyan transition-colors">
                    {genre}
                  </h2>
                  <ArrowUpRight
                    size={16}
                    className="text-text-muted group-hover:text-cyan group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-1"
                  />
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  {GENRE_DESCRIPTIONS[genre] ?? "Explore series tagged with this genre."}
                </p>
              </div>
              <p className="relative font-mono text-[11px] uppercase tracking-wider text-text-muted">
                {matching.length} {matching.length === 1 ? "novel" : "novels"}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
