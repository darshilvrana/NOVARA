"use client";

import { create } from "zustand";

export type ReaderFont = "serif" | "sans" | "dyslexic-friendly";
export type ReaderBg = "void" | "sepia" | "paper" | "midnight";

interface ReaderSettingsState {
  fontFamily: ReaderFont;
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  background: ReaderBg;
  autoScrollSpeed: number;
  autoScrolling: boolean;
  smartQuotes: boolean;
  setFontFamily: (f: ReaderFont) => void;
  setFontSize: (n: number) => void;
  setLineHeight: (n: number) => void;
  setContentWidth: (n: number) => void;
  setBackground: (b: ReaderBg) => void;
  setAutoScrollSpeed: (n: number) => void;
  toggleAutoScroll: () => void;
  toggleSmartQuotes: () => void;
}

export const useReaderSettings = create<ReaderSettingsState>((set) => ({
  fontFamily: "serif",
  fontSize: 19,
  lineHeight: 1.85,
  contentWidth: 680,
  background: "void",
  autoScrollSpeed: 40,
  autoScrolling: false,
  smartQuotes: true,
  setFontFamily: (f) => set({ fontFamily: f }),
  setFontSize: (n) => set({ fontSize: Math.min(28, Math.max(14, n)) }),
  setLineHeight: (n) => set({ lineHeight: Math.min(2.4, Math.max(1.3, n)) }),
  setContentWidth: (n) => set({ contentWidth: Math.min(920, Math.max(480, n)) }),
  setBackground: (b) => set({ background: b }),
  setAutoScrollSpeed: (n) => set({ autoScrollSpeed: n }),
  toggleAutoScroll: () => set((s) => ({ autoScrolling: !s.autoScrolling })),
  toggleSmartQuotes: () => set((s) => ({ smartQuotes: !s.smartQuotes })),
}));
