import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import {
  notificationPreferences,
  notifications,
  readingGoals,
  userPreferences,
  users,
} from "@novara/database/serverless";
import { readAccountDB, writeAccountDB, toSafeUser } from "@/lib/account/store";
import {
  attachSessionCookie,
  createSessionRecordAsync,
  hashPassword,
} from "@/lib/account/auth";
import { defaultUserPreferences, type UserAccountRecord } from "@/lib/account/types";
import { emitNotification } from "@/lib/account/notifications";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

const AVATAR_COLORS = ["#8b5cf6", "#06b6d4", "#ec4899", "#f59e0b", "#10b981", "#6366f1"];
const BANNER_GRADIENTS: [string, string][] = [
  ["#312e81", "#0e7490"],
  ["#4c1d95", "#be185d"],
  ["#0f172a", "#0891b2"],
  ["#1e1b4b", "#7c3aed"],
];

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const rl = checkRateLimit(`register:${getClientKey(request)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many registration attempts. Please wait." }, { status: 429 });
  }

  let body: { email?: string; username?: string; displayName?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const username = (body.username || "").trim().toLowerCase();
  const displayName = (body.displayName || "").trim() || username;
  const password = body.password || "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
    return NextResponse.json(
      { error: "Username must be 3–24 characters using letters, numbers, _, ., or -." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const ua = request.headers.get("user-agent") || "";
  const { hash, salt } = hashPassword(password);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const existingEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingEmail[0]) {
      return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
    }
    const existingUser = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existingUser[0]) {
      return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    }

    const [created] = await db
      .insert(users)
      .values({
        email,
        username,
        displayName: displayName.slice(0, 40),
        passwordHash: hash,
        passwordSalt: salt,
        avatarColor: AVATAR_COLORS[0],
        bannerGradient: BANNER_GRADIENTS[0],
      })
      .returning();

    await db.insert(userPreferences).values({ userId: created.id }).onConflictDoNothing();
    await db.insert(notificationPreferences).values({ userId: created.id }).onConflictDoNothing();
    await db.insert(readingGoals).values({ userId: created.id }).onConflictDoNothing();
    await db
      .insert(notifications)
      .values({
        userId: created.id,
        category: "account",
        title: "Welcome to Novara",
        description: "Your account is ready. Customize your reading defaults and notification preferences in Settings.",
        href: "/settings",
        dedupeKey: `welcome:${created.id}`,
      })
      .onConflictDoNothing();

    const { token } = await createSessionRecordAsync(created.id, ua);
    const rec: UserAccountRecord = {
      id: created.id,
      email: created.email,
      emailVerified: false,
      username: created.username,
      displayName: created.displayName,
      bio: created.bio,
      avatarColor: created.avatarColor,
      avatarUrl: created.avatarUrl || "",
      bannerGradient: created.bannerGradient ?? BANNER_GRADIENTS[0],
      favoriteGenres: [],
      profileVisibility: "public",
      activityPublic: true,
      passwordHash: created.passwordHash,
      passwordSalt: created.passwordSalt,
      preferences: defaultUserPreferences(),
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
    const res = NextResponse.json({ user: toSafeUser(rec), unreadCount: 1 }, { status: 201 });
    attachSessionCookie(res, token);
    return res;
  }

  const db = readAccountDB();
  if (db.users.some((u) => u.email === email)) {
    return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
  }
  if (db.users.some((u) => u.username === username)) {
    return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const idx = db.users.length;
  const user: UserAccountRecord = {
    id: crypto.randomUUID(),
    email,
    emailVerified: false,
    username,
    displayName: displayName.slice(0, 40),
    bio: "",
    avatarColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
    avatarUrl: "",
    bannerGradient: BANNER_GRADIENTS[idx % BANNER_GRADIENTS.length],
    favoriteGenres: [],
    profileVisibility: "public",
    activityPublic: true,
    passwordHash: hash,
    passwordSalt: salt,
    preferences: defaultUserPreferences(),
    createdAt: now,
    updatedAt: now,
  };

  db.users.push(user);
  db.goals.push({
    userId: user.id,
    dailyChapters: 2,
    weeklyChapters: 14,
    monthlyChapters: 50,
    annualNovels: 12,
    updatedAt: now,
  });
  const persisted = writeAccountDB(db);
  if (!persisted) {
    return NextResponse.json(
      {
        error:
          "Account registration is unavailable on this deployment until the PostgreSQL database (DATABASE_URL) is connected.",
      },
      { status: 503 }
    );
  }

  emitNotification({
    userId: user.id,
    category: "account",
    title: "Welcome to Novara",
    description: "Your account is ready. Customize your reading defaults and notification preferences in Settings.",
    href: "/settings",
    dedupeKey: `welcome:${user.id}`,
  });

  const { token } = await createSessionRecordAsync(user.id, ua);
  const res = NextResponse.json({ user: toSafeUser(user), unreadCount: 1 }, { status: 201 });
  attachSessionCookie(res, token);
  return res;
}
