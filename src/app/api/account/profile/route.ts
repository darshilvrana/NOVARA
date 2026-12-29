import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { users } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB, toSafeUser } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarColor?: string;
    avatarUrl?: string;
    bannerGradient?: [string, string];
    favoriteGenres?: string[];
    profileVisibility?: "public" | "private";
    activityPublic?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.username === "string") {
    const nextUsername = body.username.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,24}$/.test(nextUsername)) {
      return NextResponse.json(
        { error: "Username must be 3–24 characters using letters, numbers, _, ., or -." },
        { status: 400 }
      );
    }
    body.username = nextUsername;
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    if (body.username && body.username !== ctx.user.username) {
      const taken = await db.select({ id: users.id }).from(users).where(eq(users.username, body.username)).limit(1);
      if (taken[0]) {
        return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
      }
    }

    const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (body.username) patch.username = body.username;
    if (typeof body.displayName === "string" && body.displayName.trim()) {
      patch.displayName = body.displayName.trim().slice(0, 40);
    }
    if (typeof body.bio === "string") patch.bio = body.bio.trim().slice(0, 400);
    if (typeof body.avatarColor === "string" && /^#[0-9a-f]{6}$/i.test(body.avatarColor)) {
      patch.avatarColor = body.avatarColor;
    }
    if (typeof body.avatarUrl === "string") {
      const trimmed = body.avatarUrl.trim();
      if (!trimmed || /^https?:\/\//i.test(trimmed)) patch.avatarUrl = trimmed.slice(0, 500) || null;
    }
    if (
      Array.isArray(body.bannerGradient) &&
      body.bannerGradient.length === 2 &&
      /^#[0-9a-f]{6}$/i.test(body.bannerGradient[0]) &&
      /^#[0-9a-f]{6}$/i.test(body.bannerGradient[1])
    ) {
      patch.bannerGradient = [body.bannerGradient[0], body.bannerGradient[1]];
    }
    if (Array.isArray(body.favoriteGenres)) {
      patch.favoriteGenres = body.favoriteGenres
        .filter((g): g is string => typeof g === "string" && g.trim().length > 0)
        .slice(0, 8);
    }
    if (body.profileVisibility === "public" || body.profileVisibility === "private") {
      patch.isPublicProfile = body.profileVisibility === "public";
    }
    if (typeof body.activityPublic === "boolean") {
      patch.isPublicActivity = body.activityPublic;
    }

    const [updated] = await db.update(users).set(patch).where(eq(users.id, ctx.user.id)).returning();
    if (!updated) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    return NextResponse.json({
      user: {
        ...ctx.safeUser,
        username: updated.username,
        displayName: updated.displayName,
        bio: updated.bio,
        avatarColor: updated.avatarColor,
        avatarUrl: updated.avatarUrl || "",
        bannerGradient: updated.bannerGradient ?? ["#312e81", "#0e7490"],
        favoriteGenres: updated.favoriteGenres ?? [],
        profileVisibility: updated.isPublicProfile ? "public" : "private",
        activityPublic: updated.isPublicActivity,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.id === ctx.user.id);
  if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  if (body.username) {
    if (db.users.some((u) => u.id !== user.id && u.username === body.username)) {
      return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    }
    user.username = body.username;
  }
  if (typeof body.displayName === "string" && body.displayName.trim()) {
    user.displayName = body.displayName.trim().slice(0, 40);
  }
  if (typeof body.bio === "string") user.bio = body.bio.trim().slice(0, 400);
  if (typeof body.avatarColor === "string" && /^#[0-9a-f]{6}$/i.test(body.avatarColor)) {
    user.avatarColor = body.avatarColor;
  }
  if (typeof body.avatarUrl === "string") {
    const trimmed = body.avatarUrl.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed)) user.avatarUrl = trimmed.slice(0, 500);
  }
  if (
    Array.isArray(body.bannerGradient) &&
    body.bannerGradient.length === 2 &&
    /^#[0-9a-f]{6}$/i.test(body.bannerGradient[0]) &&
    /^#[0-9a-f]{6}$/i.test(body.bannerGradient[1])
  ) {
    user.bannerGradient = [body.bannerGradient[0], body.bannerGradient[1]];
  }
  if (Array.isArray(body.favoriteGenres)) {
    user.favoriteGenres = body.favoriteGenres
      .filter((g): g is string => typeof g === "string" && g.trim().length > 0)
      .slice(0, 8);
  }
  if (body.profileVisibility === "public" || body.profileVisibility === "private") {
    user.profileVisibility = body.profileVisibility;
  }
  if (typeof body.activityPublic === "boolean") user.activityPublic = body.activityPublic;

  user.updatedAt = new Date().toISOString();
  writeAccountDB(db);
  return NextResponse.json({ user: toSafeUser(user) });
}
