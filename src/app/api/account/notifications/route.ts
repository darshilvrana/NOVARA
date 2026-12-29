import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { notifications } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const filter = searchParams.get("filter") || "all";
  const category = searchParams.get("category") || "all";
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 50)));

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, ctx.user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(200);

    const mapped = rows.map((n) => ({
      id: n.id,
      userId: n.userId,
      category: n.category === "platform" ? ("announcement" as const) : n.category,
      title: n.title,
      description: n.description,
      href: n.href || "/",
      read: Boolean(n.readAt),
      dedupeKey: n.dedupeKey ?? undefined,
      createdAt: n.createdAt.toISOString(),
    }));
    const unreadCount = mapped.filter((n) => !n.read).length;
    let filtered = mapped;
    if (filter === "unread") filtered = filtered.filter((n) => !n.read);
    if (filter === "read") filtered = filtered.filter((n) => n.read);
    if (category !== "all") filtered = filtered.filter((n) => n.category === category);

    return NextResponse.json({
      notifications: filtered.slice(0, limit),
      total: filtered.length,
      unreadCount,
    });
  }

  const db = readAccountDB();
  const mine = db.notifications.filter((n) => n.userId === ctx.user.id);
  const unreadCount = mine.filter((n) => !n.read).length;

  let filtered = mine;
  if (filter === "unread") filtered = filtered.filter((n) => !n.read);
  if (filter === "read") filtered = filtered.filter((n) => n.read);
  if (category !== "all") filtered = filtered.filter((n) => n.category === category);

  return NextResponse.json({
    notifications: filtered.slice(0, limit),
    total: filtered.length,
    unreadCount,
  });
}

export async function PATCH(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { id?: string; read?: boolean; markAllRead?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    if (body.markAllRead) {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt)));
    } else if (body.id) {
      const updated = await db
        .update(notifications)
        .set({ readAt: body.read === false ? null : new Date() })
        .where(and(eq(notifications.id, body.id), eq(notifications.userId, ctx.user.id)))
        .returning({ id: notifications.id });
      if (updated.length === 0) {
        return NextResponse.json({ error: "Notification not found" }, { status: 404 });
      }
    }
    const remaining = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt)));
    return NextResponse.json({ success: true, unreadCount: remaining.length });
  }

  const db = readAccountDB();
  if (body.markAllRead) {
    for (const n of db.notifications) {
      if (n.userId === ctx.user.id) n.read = true;
    }
  } else if (body.id) {
    const target = db.notifications.find((n) => n.id === body.id && n.userId === ctx.user.id);
    if (!target) return NextResponse.json({ error: "Notification not found" }, { status: 404 });
    target.read = body.read ?? true;
  }
  writeAccountDB(db);

  const unreadCount = db.notifications.filter((n) => n.userId === ctx.user.id && !n.read).length;
  return NextResponse.json({ success: true, unreadCount });
}

export async function DELETE(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Notification id is required" }, { status: 400 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    await db
      .delete(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, ctx.user.id)));
    return NextResponse.json({ success: true });
  }

  const db = readAccountDB();
  db.notifications = db.notifications.filter((n) => !(n.id === id && n.userId === ctx.user.id));
  writeAccountDB(db);
  return NextResponse.json({ success: true });
}
