"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { ALL_GENRES, ALL_TAGS, ALL_LANGUAGES } from "@/lib/data/novels";
import { cn } from "@/lib/utils";

export interface FilterState {
  query: string;
  genres: string[];
  tags: string[];
  status: string[];
  language: string[];
  minRating: number;
  sort: string;
}

export const DEFAULT_FILTERS: FilterState = {
  query: "",
  genres: [],
  tags: [],
  status: [],
  language: [],
  minRating: 0,
  sort: "popularity",
};

const STATUSES = ["ongoing", "completed", "hiatus", "dropped"];

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer",
        active
          ? "bg-cyan/15 border-cyan/50 text-cyan"
          : "bg-surface-2/80 border-border-glass text-text-secondary hover:text-text-primary hover:border-border-glass-strong"
      )}
    >
      {children}
    </button>
  );
}

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function FilterPanel({
  filters,
  onChange,
}: {
  filters: FilterState;
  onChange: (f: FilterState) => void;
}) {
  const activeCount =
    filters.genres.length +
    filters.tags.length +
    filters.status.length +
    filters.language.length +
    (filters.minRating > 0 ? 1 : 0) +
    (filters.query.trim() ? 1 : 0);

  return (
    <div className="panel p-5 space-y-6 lg:sticky lg:top-24">
      <div className="flex items-center justify-between border-b border-border-glass pb-3.5">
        <h3 className="font-display text-base font-semibold flex items-center gap-2 text-text-primary">
          <SlidersHorizontal size={16} className="text-cyan" /> Filters
        </h3>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="text-xs font-mono text-text-muted hover:text-danger inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X size={12} /> Clear ({activeCount})
          </button>
        )}
      </div>

      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted mb-2.5">
          Status
        </p>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <Pill
              key={s}
              active={filters.status.includes(s)}
              onClick={() =>
                onChange({ ...filters, status: toggle(filters.status, s) })
              }
            >
              {s[0].toUpperCase() + s.slice(1)}
            </Pill>
          ))}
        </div>
      </div>

      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted mb-2.5">
          Genre
        </p>
        <div className="flex flex-wrap gap-2">
          {ALL_GENRES.map((g) => (
            <Pill
              key={g}
              active={filters.genres.includes(g)}
              onClick={() =>
                onChange({ ...filters, genres: toggle(filters.genres, g) })
              }
            >
              {g}
            </Pill>
          ))}
        </div>
      </div>

      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted mb-2.5">
          Origin language
        </p>
        <div className="flex flex-wrap gap-2">
          {ALL_LANGUAGES.map((l) => (
            <Pill
              key={l}
              active={filters.language.includes(l)}
              onClick={() =>
                onChange({ ...filters, language: toggle(filters.language, l) })
              }
            >
              {l}
            </Pill>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted">
            Minimum rating
          </p>
          <span className="font-mono text-xs text-cyan">
            {filters.minRating > 0 ? `${filters.minRating.toFixed(1)}+` : "Any"}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={4.5}
          step={0.5}
          value={filters.minRating}
          onChange={(e) =>
            onChange({ ...filters, minRating: Number(e.target.value) })
          }
          className="w-full accent-[var(--cy)] cursor-pointer"
        />
      </div>

      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted mb-2.5">
          Tags
        </p>
        <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto pr-1">
          {ALL_TAGS.map((t) => (
            <Pill
              key={t}
              active={filters.tags.includes(t)}
              onClick={() =>
                onChange({ ...filters, tags: toggle(filters.tags, t) })
              }
            >
              {t}
            </Pill>
          ))}
        </div>
      </div>
    </div>
  );
}
