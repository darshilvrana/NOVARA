"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bell,
  BookOpen,
  CheckCheck,
  MessageSquare,
  Shield,
  Sparkles,
  Trash2,
  Megaphone,
  Check,
} from "lucide-react";
import { useAccountStore } from "@/store/account";
import type { NotificationCategory, NotificationItem } from "@/lib/account/types";
import { cn, timeAgo } from "@/lib/utils";

const CAT_ICON: Record<NotificationCategory, React.ComponentType<{ size?: number; className?: string }>> = {
  novel_update: BookOpen,
  reading: Sparkles,
  community: MessageSquare,
  account: Shield,
  announcement: Megaphone,
};

export function NotificationsMenu() {
  const { user, unreadCount, setUnreadCount, openAuthModal } = useAccountStore();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && user) {
      setLoading(true);
      try {
        const res = await fetch("/api/account/notifications?limit=8");
        if (res.ok) {
          const data = (await res.json()) as {
            notifications: NotificationItem[];
            unreadCount: number;
          };
          setItems(data.notifications);
          setUnreadCount(data.unreadCount);
        }
      } finally {
        setLoading(false);
      }
    }
  }

  async function markRead(id: string) {
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, read: true }),
    });
    if (res.ok) {
      const d = (await res.json()) as { unreadCount: number };
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount(d.unreadCount);
    }
  }

  async function markAllRead() {
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    }
  }

  async function remove(id: string) {
    const res = await fetch(`/api/account/notifications?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const d = (await res.json()) as { unreadCount: number };
      setItems((prev) => prev.filter((n) => n.id !== id));
      setUnreadCount(d.unreadCount);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Notifications"
        aria-expanded={open}
        className={cn(
          "h-9 w-9 rounded-full glass flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-cyan/50 transition-colors relative cursor-pointer",
          open && "border-cyan/60 text-cyan"
        )}
      >
        <Bell size={16} />
        {user && unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-ember text-[10px] font-mono font-bold text-white grid place-items-center ring-2 ring-bg">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 mt-2 w-[340px] sm:w-[370px] max-w-[calc(100vw-2rem)] rounded-2xl glass-strong border border-border-glass-strong shadow-[var(--shadow-depth)] overflow-hidden z-50"
          >
            <div className="px-4 py-3 border-b border-border-glass flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-text-primary">
                  Notifications
                </span>
                {user && unreadCount > 0 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-cyan/15 text-cyan">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {user && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan hover:underline cursor-pointer"
                >
                  <CheckCheck size={12} /> Mark all
                </button>
              )}
            </div>

            {!user ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm text-text-secondary">
                  Sign in to receive reading goal alerts, achievement unlocks, review reactions, and security notices.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openAuthModal("login");
                  }}
                  className="px-4 py-2 rounded-xl bg-[image:var(--grad-arcane)] text-white text-xs font-medium cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            ) : loading ? (
              <div className="p-6 space-y-3">
                <div className="h-12 rounded-xl bg-surface-2 animate-pulse" />
                <div className="h-12 rounded-xl bg-surface-2 animate-pulse" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-sm text-text-muted">
                You&rsquo;re all caught up. No notifications yet.
              </div>
            ) : (
              <ul className="max-h-[340px] overflow-y-auto divide-y divide-border-glass/60">
                {items.map((n) => {
                  const Icon = CAT_ICON[n.category] ?? Bell;
                  return (
                    <li
                      key={n.id}
                      className={cn(
                        "px-4 py-3 flex items-start gap-3 transition-colors",
                        !n.read ? "bg-cyan/[0.04]" : "hover:bg-surface-2/50"
                      )}
                    >
                      <div className="h-8 w-8 rounded-lg bg-surface-2 border border-border-glass grid place-items-center shrink-0 text-cyan mt-0.5">
                        <Icon size={14} />
                      </div>
                      <Link
                        href={n.href}
                        onClick={() => {
                          if (!n.read) markRead(n.id);
                          setOpen(false);
                        }}
                        className="min-w-0 flex-1 space-y-0.5"
                      >
                        <p className="text-xs font-medium text-text-primary leading-snug">
                          {!n.read && (
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan mr-1.5 align-middle" />
                          )}
                          {n.title}
                        </p>
                        <p className="text-[11px] text-text-secondary line-clamp-2 leading-relaxed">
                          {n.description}
                        </p>
                        <p className="text-[10px] font-mono text-text-muted">
                          {timeAgo(n.createdAt)}
                        </p>
                      </Link>
                      <div className="flex flex-col gap-1 shrink-0">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            title="Mark read"
                            aria-label="Mark as read"
                            className="p-1 rounded hover:bg-surface-3 text-text-muted hover:text-cyan cursor-pointer"
                          >
                            <Check size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => remove(n.id)}
                          title="Delete"
                          aria-label="Delete notification"
                          className="p-1 rounded hover:bg-danger/15 text-text-muted hover:text-danger cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="block text-center py-2.5 text-xs font-mono uppercase tracking-wider text-cyan border-t border-border-glass hover:bg-surface-2 transition-colors"
            >
              View all notifications →
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
