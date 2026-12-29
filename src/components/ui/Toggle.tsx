"use client";

import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "group inline-flex items-start gap-2.5 text-left cursor-pointer select-none focus-visible:outline-none",
        className
      )}
    >
      <span
        className={cn(
          "relative mt-0.5 h-[18px] w-[18px] rounded-md border grid place-items-center shrink-0 transition-all duration-200",
          "group-focus-visible:ring-2 group-focus-visible:ring-cyan/30",
          checked
            ? "border-cyan/70 bg-[image:var(--grad-arcane)] shadow-[0_0_12px_-3px_rgba(34,211,238,0.6)]"
            : "border-border-glass-strong bg-bg group-hover:border-cyan/50 group-hover:bg-surface-2/70"
        )}
      >
        <motion.span
          initial={false}
          animate={{ scale: checked ? 1 : 0.4, opacity: checked ? 1 : 0 }}
          transition={{ duration: 0.14 }}
        >
          <Check size={12} strokeWidth={3} className="text-white" />
        </motion.span>
      </span>
      {(label || description) && (
        <span className="min-w-0 leading-snug">
          {label && (
            <span className="block text-sm text-text-secondary group-hover:text-text-primary transition-colors">
              {label}
            </span>
          )}
          {description && (
            <span className="block text-xs text-text-muted mt-0.5">{description}</span>
          )}
        </span>
      )}
    </button>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "group w-full flex items-center justify-between gap-4 text-left cursor-pointer select-none focus-visible:outline-none",
        className
      )}
    >
      {(label || description) && (
        <span className="min-w-0 flex-1">
          {label && (
            <span className="block text-sm font-medium text-text-primary group-hover:text-cyan transition-colors">
              {label}
            </span>
          )}
          {description && (
            <span className="block text-xs text-text-secondary mt-0.5 leading-relaxed">
              {description}
            </span>
          )}
        </span>
      )}
      <span
        className={cn(
          "relative inline-flex h-6 w-11 items-center rounded-full border shrink-0 transition-all duration-200 p-0.5",
          "group-focus-visible:ring-2 group-focus-visible:ring-cyan/30",
          checked
            ? "bg-[image:var(--grad-arcane)] border-cyan/50 shadow-[0_0_14px_-4px_rgba(34,211,238,0.6)]"
            : "bg-surface-2 border-border-glass-strong group-hover:border-cyan/40"
        )}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 520, damping: 32 }}
          className={cn(
            "h-4.5 w-4.5 rounded-full bg-white shadow-sm",
            checked ? "ml-auto" : "ml-0"
          )}
        />
      </span>
    </button>
  );
}
