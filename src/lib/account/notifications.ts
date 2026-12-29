import crypto from "node:crypto";
import { readAccountDB, writeAccountDB } from "./store";
import type { NotificationCategory, NotificationItem } from "./types";

/**
 * Centralized Notification Event Service.
 * - Respects user master & per-category notification preferences
 * - Deduplicates via optional dedupeKey
 * - Never generates fake chapter-update events
 */
export function emitNotification(params: {
  userId: string;
  category: NotificationCategory;
  title: string;
  description: string;
  href: string;
  dedupeKey?: string;
}): NotificationItem | null {
  const db = readAccountDB();
  const user = db.users.find((u) => u.id === params.userId);
  if (!user) return null;

  const prefs = user.preferences.notifications;
  if (!prefs.enabled) return null;
  if (params.category === "novel_update" && !prefs.novelUpdates) return null;
  if (params.category === "reading" && !prefs.readingReminders) return null;
  if (params.category === "community" && !prefs.community) return null;
  if (params.category === "account" && !prefs.account) return null;
  if (params.category === "announcement" && !prefs.announcements) return null;

  if (
    params.dedupeKey &&
    db.notifications.some((n) => n.userId === params.userId && n.dedupeKey === params.dedupeKey)
  ) {
    return null;
  }

  const item: NotificationItem = {
    id: crypto.randomUUID(),
    userId: params.userId,
    category: params.category,
    title: params.title,
    description: params.description,
    href: params.href,
    read: false,
    dedupeKey: params.dedupeKey,
    createdAt: new Date().toISOString(),
  };

  db.notifications.unshift(item);
  // Keep latest 200 per user to bound file size
  const own = db.notifications.filter((n) => n.userId === params.userId);
  if (own.length > 200) {
    const dropIds = new Set(own.slice(200).map((n) => n.id));
    db.notifications = db.notifications.filter((n) => !dropIds.has(n.id));
  }

  writeAccountDB(db);
  return item;
}

export function getUnreadCount(userId: string): number {
  const db = readAccountDB();
  return db.notifications.filter((n) => n.userId === userId && !n.read).length;
}
