"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function NumberStepper({
  value,
  onChange,
  min = 0,
  max = 99999,
  step = 1,
  label,
  suffix,
  ariaLabel,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  suffix?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  const dec = () => onChange(clamp(value - step));
  const inc = () => onChange(clamp(value + step));

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const mult = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      onChange(clamp(value + step * mult));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onChange(clamp(value - step * mult));
    }
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <span className="block text-[10px] font-mono font-medium uppercase tracking-[0.16em] text-text-muted">
          {label}
        </span>
      )}
      <div className="group inline-flex items-center w-full h-10 rounded-xl bg-bg border border-border-glass hover:border-border-glass-strong focus-within:border-cyan/60 focus-within:ring-2 focus-within:ring-cyan/20 transition-all overflow-hidden">
        <button
          type="button"
          onClick={dec}
          disabled={value <= min}
          aria-label={`Decrease ${ariaLabel || label || "value"}`}
          className="h-full w-9 grid place-items-center text-text-secondary hover:text-cyan hover:bg-surface-2/80 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 border-r border-border-glass/60"
        >
          <Minus size={13} />
        </button>

        <div className="relative flex-1 min-w-[44px] h-full flex items-center justify-center px-1.5">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-label={ariaLabel || label}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                onChange(min);
                return;
              }
              const parsed = Number(raw);
              if (!Number.isNaN(parsed)) onChange(clamp(Math.floor(parsed)));
            }}
            className="w-full h-full bg-transparent text-center font-mono text-sm font-medium text-text-primary tabular-nums outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          {suffix && (
            <span className="text-[10px] font-mono text-text-muted ml-0.5 select-none">
              {suffix}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={inc}
          disabled={value >= max}
          aria-label={`Increase ${ariaLabel || label || "value"}`}
          className="h-full w-9 grid place-items-center text-text-secondary hover:text-cyan hover:bg-surface-2/80 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 border-l border-border-glass/60"
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
