import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, gt, ne } from "drizzle-orm";
import {
  notificationPreferences,
  userPreferences,
  users,
  userSessions,
} from "@novara/database/serverless";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { readAccountDB, writeAccountDB, toSafeUser } from "./store";
import {
  defaultUserPreferences,
  type SafeUser,
  type UserAccountRecord,
  type UserPreferences,
  type UserSessionRecord,
} from "./types";

export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME?.trim() || "novara_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function describeUserAgent(ua: string): string {
  if (!ua) return "Unknown Device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
    ? "Chrome"
    : /Firefox\//.test(ua)
    ? "Firefox"
    : /Safari\//.test(ua) && !/Chrome/.test(ua)
    ? "Safari"
    : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Mac OS X/.test(ua)
    ? "macOS"
    : /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Linux/.test(ua)
    ? "Linux"
    : "Device";
  return `${browser} on ${os}`;
}

export function createSessionRecord(
  userId: string,
  userAgent: string
): { token: string; session: UserSessionRecord } {
  const db = readAccountDB();
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const session: UserSessionRecord = {
    id: crypto.randomUUID(),
    userId,
    tokenHash: hashToken(token),
    userAgent: userAgent.slice(0, 220),
    deviceLabel: describeUserAgent(userAgent),
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  };

  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now.getTime());
  db.sessions.push(session);
  writeAccountDB(db);
  return { token, session };
}

export async function createSessionRecordAsync(
  userId: string,
  userAgent: string
): Promise<{ token: string; session: UserSessionRecord }> {
  if (!isPostgresEnabled()) {
    return createSessionRecord(userId, userAgent);
  }
  const db = getNeonDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const [inserted] = await db
    .insert(userSessions)
    .values({
      userId,
      tokenHash: hashToken(token),
      userAgent: userAgent.slice(0, 220),
      deviceLabel: describeUserAgent(userAgent),
      expiresAt,
    })
    .returning();

  return {
    token,
    session: {
      id: inserted.id,
      userId: inserted.userId,
      tokenHash: inserted.tokenHash,
      userAgent: inserted.userAgent,
      deviceLabel: inserted.deviceLabel,
      createdAt: inserted.createdAt.toISOString(),
      lastActiveAt: inserted.lastActiveAt.toISOString(),
      expiresAt: inserted.expiresAt.toISOString(),
    },
  };
}

export function attachSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getAuthContext(): Promise<{
  user: UserAccountRecord;
  safeUser: SafeUser;
  session: UserSessionRecord;
} | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const tokenHash = hashToken(raw);

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const rows = await db
      .select({
        session: userSessions,
        user: users,
        upref: userPreferences,
        npref: notificationPreferences,
      })
      .from(userSessions)
      .innerJoin(users, eq(users.id, userSessions.userId))
      .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
      .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
      .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
      .limit(1);

    const hit = rows[0];
    if (!hit) return null;

    if (Date.now() - hit.session.lastActiveAt.getTime() > 5 * 60 * 1000) {
      await db
        .update(userSessions)
        .set({ lastActiveAt: new Date() })
        .where(eq(userSessions.id, hit.session.id));
    }

    const defaults = defaultUserPreferences();
    const prefs: UserPreferences = {
      notifications: {
        enabled: hit.npref?.masterEnabled ?? defaults.notifications.enabled,
        novelUpdates: hit.npref?.novelUpdates ?? defaults.notifications.novelUpdates,
        readingReminders: hit.npref?.readingReminders ?? defaults.notifications.readingReminders,
        community: hit.npref?.community ?? defaults.notifications.community,
        account: hit.npref?.accountSecurity ?? defaults.notifications.account,
        announcements: hit.npref?.platformAnnouncements ?? defaults.notifications.announcements,
        emailEnabled: hit.npref?.emailEnabled ?? defaults.notifications.emailEnabled,
      },
      reading: {
        ...defaults.reading,
        ...((hit.upref?.readerSettings as Partial<UserPreferences["reading"]>) ?? {}),
      },
      appearance: {
        theme: (hit.upref?.theme as "dark" | "light" | "system") ?? defaults.appearance.theme,
        density: (hit.upref?.density as "comfortable" | "compact") ?? defaults.appearance.density,
        reducedMotion: hit.upref?.reducedMotion ?? defaults.appearance.reducedMotion,
        highContrast: hit.upref?.highContrast ?? defaults.appearance.highContrast,
        fontScale: hit.upref ? hit.upref.fontScale / 100 : defaults.appearance.fontScale,
        language: "en",
      },
    };

    const userRec: UserAccountRecord = {
      id: hit.user.id,
      email: hit.user.email,
      emailVerified: Boolean(hit.user.emailVerifiedAt),
      username: hit.user.username,
      displayName: hit.user.displayName,
      bio: hit.user.bio,
      avatarColor: hit.user.avatarColor,
      avatarUrl: hit.user.avatarUrl || "",
      bannerGradient: hit.user.bannerGradient ?? ["#312e81", "#0e7490"],
      favoriteGenres: hit.user.favoriteGenres ?? [],
      profileVisibility: hit.user.isPublicProfile ? "public" : "private",
      activityPublic: hit.user.isPublicActivity,
      passwordHash: hit.user.passwordHash,
      passwordSalt: hit.user.passwordSalt,
      preferences: prefs,
      createdAt: hit.user.createdAt.toISOString(),
      updatedAt: hit.user.updatedAt.toISOString(),
    };

    const sessRec: UserSessionRecord = {
      id: hit.session.id,
      userId: hit.session.userId,
      tokenHash: hit.session.tokenHash,
      userAgent: hit.session.userAgent,
      deviceLabel: hit.session.deviceLabel,
      createdAt: hit.session.createdAt.toISOString(),
      lastActiveAt: hit.session.lastActiveAt.toISOString(),
      expiresAt: hit.session.expiresAt.toISOString(),
    };

    return { user: userRec, safeUser: toSafeUser(userRec), session: sessRec };
  }

  const db = readAccountDB();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    db.sessions = db.sessions.filter((s) => s.id !== session.id);
    writeAccountDB(db);
    return null;
  }

  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;

  if (Date.now() - new Date(session.lastActiveAt).getTime() > 5 * 60 * 1000) {
    session.lastActiveAt = new Date().toISOString();
    writeAccountDB(db);
  }

  return { user, safeUser: toSafeUser(user), session };
}

export function revokeSessionById(userId: string, sessionId: string): boolean {
  const db = readAccountDB();
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => !(s.userId === userId && s.id === sessionId));
  if (db.sessions.length !== before) {
    writeAccountDB(db);
    return true;
  }
  return false;
}

export async function revokeSessionByIdAsync(userId: string, sessionId: string): Promise<boolean> {
  if (!isPostgresEnabled()) return revokeSessionById(userId, sessionId);
  const db = getNeonDb();
  const deleted = await db
    .delete(userSessions)
    .where(and(eq(userSessions.userId, userId), eq(userSessions.id, sessionId)))
    .returning({ id: userSessions.id });
  return deleted.length > 0;
}

export function revokeAllUserSessions(userId: string, keepSessionId?: string): number {
  const db = readAccountDB();
  const before = db.sessions.length;
  db.sessions = db.sessions.filter(
    (s) => s.userId !== userId || (keepSessionId && s.id === keepSessionId)
  );
  const removed = before - db.sessions.length;
  if (removed > 0) writeAccountDB(db);
  return removed;
}

export async function revokeAllUserSessionsAsync(userId: string, keepSessionId?: string): Promise<number> {
  if (!isPostgresEnabled()) return revokeAllUserSessions(userId, keepSessionId);
  const db = getNeonDb();
  const cond = keepSessionId
    ? and(eq(userSessions.userId, userId), ne(userSessions.id, keepSessionId))
    : eq(userSessions.userId, userId);
  const deleted = await db.delete(userSessions).where(cond).returning({ id: userSessions.id });
  return deleted.length;
}
