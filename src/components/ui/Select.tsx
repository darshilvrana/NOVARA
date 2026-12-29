"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
}

export function Select<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = "Select…",
  ariaLabel,
  labelPrefix,
  size = "md",
  searchable = false,
  className,
  menuAlign = "left",
}: {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  ariaLabel?: string;
  labelPrefix?: string;
  size?: "sm" | "md";
  searchable?: boolean;
  className?: string;
  menuAlign?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description?.toLowerCase().includes(q) ?? false)
    );
  }, [options, search]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useEffect(() => {
    if (open && searchable) {
      const t = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
  }, [open, searchable]);

  function openMenu() {
    setSearch("");
    const idx = options.findIndex((o) => o.value === value);
    setHighlight(idx >= 0 ? idx : 0);
    setOpen(true);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (filtered.length ? (h + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (filtered.length ? (h - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[highlight]) {
      e.preventDefault();
      onChange(filtered[highlight].value);
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full flex items-center justify-between gap-2.5 border bg-bg text-text-primary transition-all duration-200 cursor-pointer outline-none",
          "hover:border-border-glass-strong hover:bg-surface-2/60",
          "focus-visible:border-cyan/60 focus-visible:ring-2 focus-visible:ring-cyan/20",
          open ? "border-cyan/60 ring-2 ring-cyan/20 bg-surface-2/50" : "border-border-glass",
          size === "sm"
            ? "h-8 px-2.5 rounded-lg text-xs"
            : "h-10 px-3.5 rounded-xl text-sm"
        )}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {labelPrefix && (
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-muted shrink-0">
              {labelPrefix}
            </span>
          )}
          <span className={cn("truncate font-medium", !selected && "text-text-muted")}>
            {selected?.label ?? placeholder}
          </span>
        </span>
        <ChevronDown
          size={size === "sm" ? 13 : 15}
          className={cn(
            "text-text-muted shrink-0 transition-transform duration-200",
            open && "rotate-180 text-cyan"
          )}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className={cn(
              "absolute z-[70] mt-2 min-w-[180px] w-full rounded-xl glass-strong border border-border-glass-strong shadow-[0_18px_48px_-12px_rgba(0,0,0,0.75)] overflow-hidden",
              menuAlign === "right" ? "right-0" : "left-0"
            )}
          >
            {searchable && (
              <div className="p-2 border-b border-border-glass">
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                  />
                  <input
                    ref={inputRef}
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setHighlight(0);
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="Filter options…"
                    className="w-full h-8 bg-bg border border-border-glass focus:border-cyan/60 rounded-lg pl-8 pr-2.5 text-xs text-text-primary placeholder:text-text-muted outline-none"
                  />
                </div>
              </div>
            )}

            <ul className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
              {filtered.length === 0 ? (
                <li className="px-3 py-4 text-center text-xs text-text-muted">
                  No matching options
                </li>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlight;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlight(idx)}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm cursor-pointer transition-colors",
                        isSelected
                          ? "bg-gradient-to-r from-arcane/20 to-cyan/15 text-text-primary border border-cyan/30"
                          : isHighlighted
                          ? "bg-surface-2/90 text-text-primary border border-transparent"
                          : "text-text-secondary hover:bg-surface-2/70 hover:text-text-primary border border-transparent"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={cn("truncate", isSelected && "font-medium text-cyan")}>
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-3/80 text-text-muted shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.description && (
                          <p className="text-[11px] text-text-muted truncate mt-0.5">
                            {opt.description}
                          </p>
                        )}
                      </div>
                      {isSelected && <Check size={14} className="text-cyan shrink-0" />}
                    </li>
                  );
                })
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
