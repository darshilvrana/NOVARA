import crypto from "node:crypto";
import type { Express } from "express";
import { and, desc, eq } from "drizzle-orm";
import { loadServerConfig } from "@novara/config";
import {
  createServerlessDb,
  notificationPreferences,
  notifications,
  readingGoals,
  userPreferences,
  users,
  userSessions,
} from "@novara/database";
import { loginUserSchema, registerUserSchema } from "@novara/validation";
import { rateLimit, requireAuth, type AuthedRequest } from "./middleware";

const config = loadServerConfig();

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

export function registerAuthRoutes(app: Express) {
  app.post("/api/v1/auth/register", rateLimit("auth-register", 10, 60_000), async (req, res, next) => {
    try {
      const parsed = registerUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      const { email, username, displayName, password } = parsed.data;
      const cleanUsername = username.toLowerCase();
      const db = createServerlessDb();

      const existingEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existingEmail[0]) {
        return res.status(409).json({ error: { code: "EMAIL_EXISTS", message: "An account with that email already exists." } });
      }
      const existingUser = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
      if (existingUser[0]) {
        return res.status(409).json({ error: { code: "USERNAME_EXISTS", message: "That username is already taken." } });
      }

      const { hash, salt } = hashPassword(password);
      const [created] = await db
        .insert(users)
        .values({
          email,
          username: cleanUsername,
          displayName,
          passwordHash: hash,
          passwordSalt: salt,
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
          description: "Your account is connected. Manage your reading defaults and notifications in Settings.",
          href: "/settings",
          dedupeKey: `welcome:${created.id}`,
        })
        .onConflictDoNothing();

      const rawToken = crypto.randomBytes(32).toString("base64url");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + config.sessionTtlDays * 86_400_000);
      await db.insert(userSessions).values({
        userId: created.id,
        tokenHash,
        userAgent: String(req.headers["user-agent"] || "").slice(0, 220),
        deviceLabel: "API Session",
        expiresAt,
      });

      res.cookie(config.sessionCookieName, rawToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.nodeEnv === "production",
        path: "/",
        expires: expiresAt,
      });

      res.status(201).json({
        user: {
          id: created.id,
          username: created.username,
          displayName: created.displayName,
          role: created.role,
          avatarUrl: created.avatarUrl,
          isPublicProfile: created.isPublicProfile,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/login", rateLimit("auth-login", 15, 60_000), async (req, res, next) => {
    try {
      const parsed = loginUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      const idLower = parsed.data.identifier.toLowerCase();
      const db = createServerlessDb();

      const [byEmail] = await db.select().from(users).where(eq(users.email, idLower)).limit(1);
      const user =
        byEmail ??
        (await db.select().from(users).where(eq(users.username, idLower)).limit(1))[0];

      if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)) {
        return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials." } });
      }

      const rawToken = crypto.randomBytes(32).toString("base64url");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + config.sessionTtlDays * 86_400_000);
      await db.insert(userSessions).values({
        userId: user.id,
        tokenHash,
        userAgent: String(req.headers["user-agent"] || "").slice(0, 220),
        deviceLabel: "API Session",
        expiresAt,
      });

      res.cookie(config.sessionCookieName, rawToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.nodeEnv === "production",
        path: "/",
        expires: expiresAt,
      });

      res.json({
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          avatarUrl: user.avatarUrl,
          isPublicProfile: user.isPublicProfile,
          createdAt: user.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/logout", async (req: AuthedRequest, res, next) => {
    try {
      if (req.sessionId) {
        const db = createServerlessDb();
        await db.delete(userSessions).where(eq(userSessions.id, req.sessionId));
      }
      res.clearCookie(config.sessionCookieName, { path: "/" });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/auth/sessions", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      const rows = await db
        .select({
          id: userSessions.id,
          deviceLabel: userSessions.deviceLabel,
          createdAt: userSessions.createdAt,
          lastActiveAt: userSessions.lastActiveAt,
          expiresAt: userSessions.expiresAt,
        })
        .from(userSessions)
        .where(eq(userSessions.userId, req.user!.id))
        .orderBy(desc(userSessions.lastActiveAt));
      res.json({
        sessions: rows.map((s) => ({ ...s, current: s.id === req.sessionId })),
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/api/v1/auth/sessions/:sessionId", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      await db
        .delete(userSessions)
        .where(and(eq(userSessions.id, String(req.params.sessionId)), eq(userSessions.userId, req.user!.id)));
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });
}
