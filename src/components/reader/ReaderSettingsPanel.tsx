"use client";

import { motion, AnimatePresence } from "framer-motion";
import { X, Minus, Plus, AlignJustify, Type, Palette, Gauge } from "lucide-react";
import { useReaderSettings, ReaderBg, ReaderFont } from "@/store/reader-settings";
import { ToggleSwitch } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";

const FONTS: { value: ReaderFont; label: string; sample: string }[] = [
  { value: "serif", label: "Serif", sample: "font-serif" },
  { value: "sans", label: "Sans", sample: "font-sans" },
  { value: "dyslexic-friendly", label: "Open", sample: "font-sans tracking-wide" },
];

const BACKGROUNDS: { value: ReaderBg; label: string; bg: string; fg: string }[] = [
  { value: "void", label: "Void", bg: "#080c14", fg: "#f1f5f9" },
  { value: "midnight", label: "Midnight", bg: "#0d1626", fg: "#dce8f5" },
  { value: "sepia", label: "Sepia", bg: "#f4ead5", fg: "#3b2f1e" },
  { value: "paper", label: "Paper", bg: "#fbfaf7", fg: "#1e1c18" },
];

export function ReaderSettingsPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const s = useReaderSettings();

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40"
          />
          <motion.aside
            role="dialog"
            aria-label="Reader settings"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 280 }}
            className="fixed right-0 top-0 bottom-0 w-full sm:w-[380px] bg-surface-1 text-text-primary border-l border-border-glass-strong shadow-2xl z-50 overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-border-glass">
              <div>
                <h3 className="font-display text-lg font-semibold">Reader Settings</h3>
                <p className="text-xs text-text-muted mt-0.5">
                  Customize your reading surface
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close reader settings"
                className="h-8 w-8 rounded-full bg-surface-2 border border-border-glass grid place-items-center text-text-secondary hover:text-text-primary cursor-pointer transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-7">
              {/* Font family */}
              <div className="space-y-2.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted flex items-center gap-1.5">
                  <Type size={12} /> Typeface
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {FONTS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => s.setFontFamily(f.value)}
                      className={cn(
                        "rounded-xl py-2.5 text-sm border transition-all cursor-pointer",
                        f.sample,
                        s.fontFamily === f.value
                          ? "border-cyan/60 bg-cyan/12 text-cyan font-medium"
                          : "border-border-glass bg-bg text-text-secondary hover:text-text-primary hover:bg-surface-2"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Font size */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted">
                    Font size
                  </p>
                  <span className="font-mono text-xs text-cyan">{s.fontSize}px</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => s.setFontSize(s.fontSize - 1)}
                    aria-label="Decrease font size"
                    className="h-9 w-9 rounded-xl bg-bg border border-border-glass hover:border-cyan/50 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    type="range"
                    min={14}
                    max={28}
                    value={s.fontSize}
                    onChange={(e) => s.setFontSize(Number(e.target.value))}
                    className="flex-1 accent-[var(--cy)] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => s.setFontSize(s.fontSize + 1)}
                    aria-label="Increase font size"
                    className="h-9 w-9 rounded-xl bg-bg border border-border-glass hover:border-cyan/50 grid place-items-center cursor-pointer transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Line spacing */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted">
                    Line height
                  </p>
                  <span className="font-mono text-xs text-cyan">
                    {s.lineHeight.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1.3}
                  max={2.4}
                  step={0.05}
                  value={s.lineHeight}
                  onChange={(e) => s.setLineHeight(Number(e.target.value))}
                  className="w-full accent-[var(--cy)] cursor-pointer"
                />
              </div>

              {/* Content width */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted flex items-center gap-1.5">
                    <AlignJustify size={12} /> Content width
                  </p>
                  <span className="font-mono text-xs text-cyan">{s.contentWidth}px</span>
                </div>
                <input
                  type="range"
                  min={480}
                  max={920}
                  step={20}
                  value={s.contentWidth}
                  onChange={(e) => s.setContentWidth(Number(e.target.value))}
                  className="w-full accent-[var(--cy)] cursor-pointer"
                />
              </div>

              {/* Background themes */}
              <div className="space-y-2.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted flex items-center gap-1.5">
                  <Palette size={12} /> Background
                </p>
                <div className="grid grid-cols-4 gap-2.5">
                  {BACKGROUNDS.map((b) => (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => s.setBackground(b.value)}
                      className={cn(
                        "rounded-xl border-2 p-2.5 flex flex-col items-center gap-1 transition-all cursor-pointer",
                        s.background === b.value
                          ? "border-cyan shadow-[var(--shadow-glow-cyan)]"
                          : "border-border-glass hover:border-border-glass-strong"
                      )}
                      style={{ background: b.bg, color: b.fg }}
                    >
                      <span className="font-serif text-base leading-none">Aa</span>
                      <span className="font-mono text-[9px] uppercase tracking-wider opacity-80">
                        {b.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Auto scroll */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted flex items-center gap-1.5">
                    <Gauge size={12} /> Auto-scroll speed
                  </p>
                  <span className="font-mono text-xs text-cyan">{s.autoScrollSpeed}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={s.autoScrollSpeed}
                  onChange={(e) => s.setAutoScrollSpeed(Number(e.target.value))}
                  className="w-full accent-[var(--cy)] cursor-pointer"
                />
              </div>

              <div className="py-3 px-3.5 rounded-xl bg-bg border border-border-glass">
                <ToggleSwitch
                  checked={s.smartQuotes}
                  onChange={() => s.toggleSmartQuotes()}
                  label="Typographic smart quotes"
                  description="Convert straight quotes into curly book quotation marks."
                />
              </div>

              {/* Shortcuts */}
              <div className="pt-4 border-t border-border-glass space-y-2.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-text-muted">
                  Keyboard shortcuts
                </p>
                <ul className="text-xs text-text-secondary space-y-2 font-mono">
                  <li className="flex items-center justify-between">
                    <span>Prev / Next chapter</span>
                    <span className="space-x-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">←</kbd>
                      <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">→</kbd>
                    </span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Fullscreen</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">F</kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Auto-scroll</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">A</kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Reader settings</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">S</kbd>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Table of contents</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-surface-2 border border-border-glass">T</kbd>
                  </li>
                </ul>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
