"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  Megaphone,
  MessageSquare,
  Settings,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import type { NotificationCategory, NotificationItem } from "@/lib/account/types";
import { cn, timeAgo } from "@/lib/utils";

const CATEGORIES: { id: "all" | NotificationCategory; label: string }[] = [
  { id: "all", label: "All Categories" },
  { id: "novel_update", label: "Novel Updates" },
  { id: "reading", label: "Reading" },
  { id: "community", label: "Community" },
  { id: "account", label: "Account" },
  { id: "announcement", label: "Announcements" },
];

const CAT_ICON: Record<NotificationCategory, React.ComponentType<{ size?: number; className?: string }>> = {
  novel_update: BookOpen,
  reading: Sparkles,
  community: MessageSquare,
  account: Shield,
  announcement: Megaphone,
};

export default function NotificationsPage() {
  const { user, hydrated, unreadCount, setUnreadCount } = useAccountStore();
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [category, setCategory] = useState<"all" | NotificationCategory>("all");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(`/api/account/notifications?filter=${filter}&category=${category}&limit=100`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { notifications: NotificationItem[]; unreadCount: number } | null) => {
        if (!active || !d) return;
        setItems(d.notifications);
        setUnreadCount(d.unreadCount);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, filter, category, setUnreadCount]);

  async function markRead(id: string, read: boolean) {
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, read }),
    });
    if (res.ok) {
      const d = (await res.json()) as { unreadCount: number };
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read } : n)));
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

  if (!hydrated) {
    return <div className="container-archive py-14 text-sm text-text-muted">Loading…</div>;
  }

  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Your Notification Center"
          description="Sign in to track reading goals, unlocked achievements, review reactions, and account security alerts."
        />
      </div>
    );
  }

  return (
    <div className="container-archive py-10 sm:py-14 space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
            {unreadCount} Unread
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
            Notifications
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="glass" disabled={unreadCount === 0} onClick={markAllRead}>
            <CheckCheck size={14} /> Mark all read
          </Button>
          <Link href="/settings/notifications">
            <Button size="sm" variant="outline">
              <Settings size={14} /> Preferences
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex gap-1 p-1 rounded-xl bg-bg border border-border-glass">
          {(["all", "unread", "read"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilter(t)}
              className={cn(
                "px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer",
                filter === t ? "bg-surface-2 text-cyan" : "text-text-secondary hover:text-text-primary"
              )}
            >
              {t}
            </button>
          ))}
        </div>

        <Select
          ariaLabel="Filter by notification category"
          value={category}
          onChange={(val) => setCategory(val as "all" | NotificationCategory)}
          options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
          menuAlign="right"
          className="w-full sm:w-[200px]"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-surface-1 border border-border-glass animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          tone="cyan"
          title="No notifications here"
          description="Real events like reading goal completions, unlocked achievements, review reactions, and security activity appear here."
        />
      ) : (
        <div className="panel divide-y divide-border-glass">
          {items.map((n) => {
            const Icon = CAT_ICON[n.category] ?? Bell;
            return (
              <div
                key={n.id}
                className={cn(
                  "p-5 flex items-start gap-4 transition-colors",
                  !n.read ? "bg-cyan/[0.04]" : "hover:bg-surface-2/40"
                )}
              >
                <div className="h-10 w-10 rounded-xl bg-surface-2 border border-border-glass grid place-items-center text-cyan shrink-0">
                  <Icon size={17} />
                </div>
                <Link
                  href={n.href}
                  onClick={() => {
                    if (!n.read) markRead(n.id, true);
                  }}
                  className="min-w-0 flex-1 space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.read && <span className="h-2 w-2 rounded-full bg-cyan" />}
                    <h2 className="text-sm font-semibold text-text-primary">{n.title}</h2>
                    <span className="text-[11px] font-mono text-text-muted">
                      {timeAgo(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-text-secondary leading-relaxed">{n.description}</p>
                </Link>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => markRead(n.id, !n.read)}
                    title={n.read ? "Mark unread" : "Mark read"}
                    className="p-2 rounded-lg bg-surface-2 border border-border-glass text-text-secondary hover:text-cyan cursor-pointer"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(n.id)}
                    title="Delete"
                    className="p-2 rounded-lg bg-danger/10 border border-danger/25 text-danger hover:bg-danger/20 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
