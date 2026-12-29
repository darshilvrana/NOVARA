import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { notifications, userSessions } from "@novara/database/serverless";
import {
  getAuthContext,
  revokeAllUserSessionsAsync,
  revokeSessionByIdAsync,
} from "@/lib/account/auth";
import { emitNotification } from "@/lib/account/notifications";
import { readAccountDB } from "@/lib/account/store";
import type { SafeSession } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(userSessions)
      .where(eq(userSessions.userId, ctx.user.id))
      .orderBy(desc(userSessions.lastActiveAt));
    const sessions: SafeSession[] = rows.map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastActiveAt: s.lastActiveAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      current: s.id === ctx.session.id,
    }));
    return NextResponse.json({ sessions });
  }

  const db = readAccountDB();
  const sessions: SafeSession[] = db.sessions
    .filter((s) => s.userId === ctx.user.id)
    .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
    .map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      expiresAt: s.expiresAt,
      current: s.id === ctx.session.id,
    }));

  return NextResponse.json({ sessions });
}

export async function DELETE(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  if (searchParams.get("all") === "true") {
    const removed = await revokeAllUserSessionsAsync(ctx.user.id, ctx.session.id);
    if (removed > 0) {
      if (isPostgresEnabled()) {
        await getNeonDb().insert(notifications).values({
          userId: ctx.user.id,
          category: "account",
          title: "Signed out of other devices",
          description: `Terminated ${removed} other active session(s).`,
          href: "/settings/security",
        });
      } else {
        emitNotification({
          userId: ctx.user.id,
          category: "account",
          title: "Signed out of other devices",
          description: `Terminated ${removed} other active session(s).`,
          href: "/settings/security",
        });
      }
    }
    return NextResponse.json({ success: true, removed });
  }

  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Session id is required" }, { status: 400 });
  const ok = await revokeSessionByIdAsync(ctx.user.id, id);
  return NextResponse.json({ success: ok });
}
