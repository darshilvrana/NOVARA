import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { notifications, users } from "@novara/database/serverless";
import {
  clearSessionCookie,
  getAuthContext,
  hashPassword,
  revokeAllUserSessionsAsync,
  verifyPassword,
} from "@/lib/account/auth";
import { emitNotification } from "@/lib/account/notifications";
import { readAccountDB, writeAccountDB, toSafeUser } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";
import { defaultUserPreferences, type UserAccountRecord } from "@/lib/account/types";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { currentPassword?: string; newEmail?: string; newPassword?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [userRow] = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    if (!userRow) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    if (!verifyPassword(body.currentPassword || "", userRow.passwordHash, userRow.passwordSalt)) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
    }

    const patch: Partial<typeof users.$inferInsert> = {};
    if (typeof body.newEmail === "string" && body.newEmail.trim()) {
      const email = body.newEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing[0] && existing[0].id !== userRow.id) {
        return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
      }
      patch.email = email;
      patch.emailVerifiedAt = null;
      await db.insert(notifications).values({
        userId: userRow.id,
        category: "account",
        title: "Email address updated",
        description: `Your account email was changed to ${email}.`,
        href: "/settings/account",
      });
    }

    if (typeof body.newPassword === "string" && body.newPassword) {
      if (body.newPassword.length < 8) {
        return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
      }
      const { hash, salt } = hashPassword(body.newPassword);
      patch.passwordHash = hash;
      patch.passwordSalt = salt;
      await revokeAllUserSessionsAsync(userRow.id, ctx.session.id);
      await db.insert(notifications).values({
        userId: userRow.id,
        category: "account",
        title: "Password changed",
        description: "Your password was updated and other active sessions were signed out.",
        href: "/settings/security",
      });
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = new Date();
      await db.update(users).set(patch).where(eq(users.id, userRow.id));
    }

    const [updated] = await db.select().from(users).where(eq(users.id, userRow.id)).limit(1);
    const safeRec: UserAccountRecord = {
      id: updated.id,
      email: updated.email,
      emailVerified: Boolean(updated.emailVerifiedAt),
      username: updated.username,
      displayName: updated.displayName,
      bio: updated.bio,
      avatarColor: updated.avatarColor,
      avatarUrl: updated.avatarUrl || "",
      bannerGradient: updated.bannerGradient ?? ["#312e81", "#0e7490"],
      favoriteGenres: updated.favoriteGenres ?? [],
      profileVisibility: updated.isPublicProfile ? "public" : "private",
      activityPublic: updated.isPublicActivity,
      passwordHash: updated.passwordHash,
      passwordSalt: updated.passwordSalt,
      preferences: ctx.user.preferences ?? defaultUserPreferences(),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
    return NextResponse.json({ user: toSafeUser(safeRec) });
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.id === ctx.user.id);
  if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  if (!verifyPassword(body.currentPassword || "", user.passwordHash, user.passwordSalt)) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
  }

  let changed = false;
  if (typeof body.newEmail === "string" && body.newEmail.trim()) {
    const email = body.newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (db.users.some((u) => u.id !== user.id && u.email === email)) {
      return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
    }
    user.email = email;
    user.emailVerified = false;
    changed = true;
    emitNotification({
      userId: user.id,
      category: "account",
      title: "Email address updated",
      description: `Your account email was changed to ${email}.`,
      href: "/settings/account",
    });
  }

  if (typeof body.newPassword === "string" && body.newPassword) {
    if (body.newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
    }
    const { hash, salt } = hashPassword(body.newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    changed = true;
    await revokeAllUserSessionsAsync(user.id, ctx.session.id);
    emitNotification({
      userId: user.id,
      category: "account",
      title: "Password changed",
      description: "Your password was updated and other active sessions were signed out.",
      href: "/settings/security",
    });
  }

  if (changed) {
    user.updatedAt = new Date().toISOString();
    writeAccountDB(db);
  }
  return NextResponse.json({ user: toSafeUser(user) });
}

export async function DELETE(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [userRow] = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    if (!userRow) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    if (!verifyPassword(body.password || "", userRow.passwordHash, userRow.passwordSalt)) {
      return NextResponse.json({ error: "Password confirmation is incorrect." }, { status: 403 });
    }
    // Cascade FK deletes all owned sessions, library, goals, history, archives, collections, reviews, notifications
    await db.delete(users).where(eq(users.id, userRow.id));
    const res = NextResponse.json({ success: true });
    clearSessionCookie(res);
    return res;
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.id === ctx.user.id);
  if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  if (!verifyPassword(body.password || "", user.passwordHash, user.passwordSalt)) {
    return NextResponse.json({ error: "Password confirmation is incorrect." }, { status: 403 });
  }

  const uid = user.id;
  db.users = db.users.filter((u) => u.id !== uid);
  db.sessions = db.sessions.filter((s) => s.userId !== uid);
  db.notifications = db.notifications.filter((n) => n.userId !== uid);
  db.library = db.library.filter((l) => l.userId !== uid);
  db.history = db.history.filter((h) => h.userId !== uid);
  db.events = db.events.filter((e) => e.userId !== uid);
  db.collections = db.collections.filter((c) => c.userId !== uid);
  db.reviews = db.reviews.filter((r) => r.userId !== uid);
  db.goals = db.goals.filter((g) => g.userId !== uid);
  db.achievements = db.achievements.filter((a) => a.userId !== uid);
  writeAccountDB(db);

  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
