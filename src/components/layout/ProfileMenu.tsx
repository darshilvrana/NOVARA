"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  User,
  BookMarked,
  History,
  FolderHeart,
  MessageSquare,
  BarChart3,
  Target,
  Trophy,
  Settings,
  LogOut,
  LogIn,
} from "lucide-react";
import { useAccountStore } from "@/store/account";

const MENU_LINKS = [
  { href: "/profile", label: "My Profile", icon: User },
  { href: "/library", label: "My Library", icon: BookMarked },
  { href: "/history", label: "Reading History", icon: History },
  { href: "/collections", label: "My Collections", icon: FolderHeart },
  { href: "/reviews", label: "Reviews", icon: MessageSquare },
  { href: "/statistics", label: "Reading Statistics", icon: BarChart3 },
  { href: "/goals", label: "Reading Goals", icon: Target },
  { href: "/achievements", label: "Achievements", icon: Trophy },
  { href: "/settings", label: "Account Settings", icon: Settings },
];

export function ProfileMenu() {
  const { user, openAuthModal, logout } = useAccountStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Account menu"
        aria-expanded={open}
        className="h-9 w-9 rounded-full grid place-items-center text-white font-display font-semibold text-sm shadow-[var(--shadow-glow-arcane)] hover:brightness-110 transition-all cursor-pointer overflow-hidden"
        style={{
          background: user ? user.avatarColor : "var(--grad-arcane)",
        }}
      >
        {user ? (
          user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt={user.displayName} className="h-full w-full object-cover" />
          ) : (
            user.displayName.slice(0, 1).toUpperCase()
          )
        ) : (
          <User size={16} />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl glass-strong border border-border-glass-strong shadow-[var(--shadow-depth)] overflow-hidden z-50"
          >
            {user ? (
              <>
                <div className="p-4 border-b border-border-glass flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-full grid place-items-center text-white font-display font-semibold shrink-0"
                    style={{ background: user.avatarColor }}
                  >
                    {user.displayName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {user.displayName}
                    </p>
                    <p className="text-xs font-mono text-text-muted truncate">
                      @{user.username}
                    </p>
                  </div>
                </div>
                <div className="p-1.5 max-h-[360px] overflow-y-auto">
                  {MENU_LINKS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-surface-2 transition-colors"
                      >
                        <Icon size={15} className="text-cyan/80" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
                <div className="p-1.5 border-t border-border-glass">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-danger hover:bg-danger/10 transition-colors cursor-pointer"
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              </>
            ) : (
              <div className="p-4 space-y-3">
                <div className="space-y-1">
                  <p className="font-display text-sm font-semibold text-text-primary">
                    Guest Reader
                  </p>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    Sign in to unlock your library, reading history, stats, goals, collections, and notifications.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openAuthModal("login");
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[image:var(--grad-arcane)] text-white text-sm font-medium cursor-pointer"
                >
                  <LogIn size={15} /> Sign In / Register
                </button>
                <div className="pt-2 border-t border-border-glass space-y-0.5">
                  <Link href="/library" onClick={() => setOpen(false)} className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-text-secondary hover:bg-surface-2">
                    <BookMarked size={14} /> Offline Archive Library
                  </Link>
                  <Link href="/reviews" onClick={() => setOpen(false)} className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-text-secondary hover:bg-surface-2">
                    <MessageSquare size={14} /> Community Reviews
                  </Link>
                  <Link href="/collections" onClick={() => setOpen(false)} className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-text-secondary hover:bg-surface-2">
                    <FolderHeart size={14} /> Public Collections
                  </Link>
                  <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-text-secondary hover:bg-surface-2">
                    <Settings size={14} /> Settings
                  </Link>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
