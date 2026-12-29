import { NextResponse } from "next/server";
import { and, count, eq, isNull } from "drizzle-orm";
import { notifications } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { getUnreadCount } from "@/lib/account/notifications";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ user: null, unreadCount: 0 });
  }
  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [{ c }] = await db
      .select({ c: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt)));
    return NextResponse.json({
      user: ctx.safeUser,
      unreadCount: Number(c),
    });
  }
  return NextResponse.json({
    user: ctx.safeUser,
    unreadCount: getUnreadCount(ctx.user.id),
  });
}
