"use client";

import { create } from "zustand";
import type { SafeUser } from "@/lib/account/types";
import { useReaderSettings } from "./reader-settings";
import { useThemeStore } from "./theme";

interface AccountState {
  user: SafeUser | null;
  unreadCount: number;
  hydrated: boolean;
  authModalOpen: boolean;
  authModalMode: "login" | "register";
  openAuthModal: (mode?: "login" | "register") => void;
  closeAuthModal: () => void;
  setUser: (user: SafeUser | null, unreadCount?: number) => void;
  setUnreadCount: (count: number) => void;
  hydrate: () => Promise<void>;
  logout: () => Promise<void>;
}

function syncPreferencesToLocalStores(user: SafeUser) {
  const r = user.preferences.reading;
  const rs = useReaderSettings.getState();
  rs.setFontFamily(r.fontFamily);
  rs.setFontSize(r.fontSize);
  rs.setLineHeight(r.lineHeight);
  rs.setContentWidth(r.contentWidth);
  rs.setBackground(r.background);
  rs.setAutoScrollSpeed(r.autoScrollSpeed);
  if (rs.smartQuotes !== r.smartQuotes) rs.toggleSmartQuotes();

  const a = user.preferences.appearance;
  if (a.theme === "dark" || a.theme === "light") {
    useThemeStore.getState().setTheme(a.theme);
  }
}

export const useAccountStore = create<AccountState>((set) => ({
  user: null,
  unreadCount: 0,
  hydrated: false,
  authModalOpen: false,
  authModalMode: "login",
  openAuthModal: (mode = "login") => set({ authModalOpen: true, authModalMode: mode }),
  closeAuthModal: () => set({ authModalOpen: false }),
  setUser: (user, unreadCount) => {
    if (user) syncPreferencesToLocalStores(user);
    set((s) => ({
      user,
      unreadCount: typeof unreadCount === "number" ? unreadCount : user ? s.unreadCount : 0,
      hydrated: true,
    }));
  },
  setUnreadCount: (unreadCount) => set({ unreadCount }),
  hydrate: async () => {
    try {
      const res = await fetch("/api/account/me");
      if (res.ok) {
        const data = (await res.json()) as { user: SafeUser | null; unreadCount: number };
        if (data.user) syncPreferencesToLocalStores(data.user);
        set({ user: data.user, unreadCount: data.unreadCount ?? 0, hydrated: true });
        return;
      }
    } catch {
      // Offline / guest
    }
    set({ hydrated: true });
  },
  logout: async () => {
    try {
      await fetch("/api/account/logout", { method: "POST" });
    } catch {
      // Ignore network error
    }
    set({ user: null, unreadCount: 0 });
  },
}));
