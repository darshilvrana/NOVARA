import { NextResponse } from "next/server";
import { and, count, eq, isNull } from "drizzle-orm";
import { notifications, users } from "@novara/database/serverless";
import { readAccountDB, toSafeUser } from "@/lib/account/store";
import {
  attachSessionCookie,
  createSessionRecordAsync,
  describeUserAgent,
  verifyPassword,
} from "@/lib/account/auth";
import { emitNotification, getUnreadCount } from "@/lib/account/notifications";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";
import { defaultUserPreferences, type UserAccountRecord } from "@/lib/account/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const rl = checkRateLimit(`login:${getClientKey(request)}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many sign-in attempts. Please wait." }, { status: 429 });
  }

  let body: { identifier?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const identifier = (body.identifier || "").trim().toLowerCase();
  const password = body.password || "";
  if (!identifier || !password) {
    return NextResponse.json({ error: "Email/username and password are required." }, { status: 400 });
  }

  const ua = request.headers.get("user-agent") || "";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [byEmail] = await db.select().from(users).where(eq(users.email, identifier)).limit(1);
    const userRow =
      byEmail ?? (await db.select().from(users).where(eq(users.username, identifier)).limit(1))[0];

    if (!userRow || !verifyPassword(password, userRow.passwordHash, userRow.passwordSalt)) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    const { token } = await createSessionRecordAsync(userRow.id, ua);
    await db.insert(notifications).values({
      userId: userRow.id,
      category: "account",
      title: "New sign-in detected",
      description: `Signed in from ${describeUserAgent(ua)}. Review active sessions anytime in Security settings.`,
      href: "/settings/security",
    });

    const [{ c }] = await db
      .select({ c: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userRow.id), isNull(notifications.readAt)));

    const rec: UserAccountRecord = {
      id: userRow.id,
      email: userRow.email,
      emailVerified: Boolean(userRow.emailVerifiedAt),
      username: userRow.username,
      displayName: userRow.displayName,
      bio: userRow.bio,
      avatarColor: userRow.avatarColor,
      avatarUrl: userRow.avatarUrl || "",
      bannerGradient: userRow.bannerGradient ?? ["#312e81", "#0e7490"],
      favoriteGenres: userRow.favoriteGenres ?? [],
      profileVisibility: userRow.isPublicProfile ? "public" : "private",
      activityPublic: userRow.isPublicActivity,
      passwordHash: userRow.passwordHash,
      passwordSalt: userRow.passwordSalt,
      preferences: defaultUserPreferences(),
      createdAt: userRow.createdAt.toISOString(),
      updatedAt: userRow.updatedAt.toISOString(),
    };

    const res = NextResponse.json({
      user: toSafeUser(rec),
      unreadCount: Number(c),
    });
    attachSessionCookie(res, token);
    return res;
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.email === identifier || u.username === identifier);
  if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
  }

  const { token } = await createSessionRecordAsync(user.id, ua);

  emitNotification({
    userId: user.id,
    category: "account",
    title: "New sign-in detected",
    description: `Signed in from ${describeUserAgent(ua)}. Review active sessions anytime in Security settings.`,
    href: "/settings/security",
  });

  const res = NextResponse.json({
    user: toSafeUser(user),
    unreadCount: getUnreadCount(user.id),
  });
  attachSessionCookie(res, token);
  return res;
}
