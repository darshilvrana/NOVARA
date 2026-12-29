import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { novels, reviewReactions, reviews, users } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { evaluateAchievementsForUser } from "@/lib/account/achievements";
import type { ReviewRecord } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { evaluateAchievementsInDb, resolveNovelBySlugInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sort = searchParams.get("sort") || "recent";
  const novelSlug = searchParams.get("novelSlug");
  const username = searchParams.get("username");
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    let targetUserId: string | null = null;
    if (username) {
      const [u] = await db.select().from(users).where(eq(users.username, username.toLowerCase())).limit(1);
      if (!u) return NextResponse.json({ reviews: [] });
      if (!u.isPublicProfile && ctx?.user.id !== u.id) return NextResponse.json({ reviews: [] });
      targetUserId = u.id;
    }

    const orderCol =
      sort === "helpful"
        ? desc(reviews.helpfulCount)
        : sort === "rating"
        ? desc(reviews.rating)
        : desc(reviews.createdAt);

    const rows = await db
      .select({
        r: reviews,
        novelSlug: novels.slug,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorAvatarColor: users.avatarColor,
      })
      .from(reviews)
      .innerJoin(novels, eq(novels.id, reviews.novelId))
      .innerJoin(users, eq(users.id, reviews.userId))
      .orderBy(orderCol)
      .limit(100);

    let filtered = rows;
    if (novelSlug) filtered = filtered.filter((x) => x.novelSlug === novelSlug);
    if (targetUserId) filtered = filtered.filter((x) => x.r.userId === targetUserId);

    const likedSet = new Set<string>();
    if (ctx) {
      const reacts = await db.select({ reviewId: reviewReactions.reviewId }).from(reviewReactions).where(eq(reviewReactions.userId, ctx.user.id));
      for (const re of reacts) likedSet.add(re.reviewId);
    }

    return NextResponse.json({
      reviews: filtered.map((x) => ({
        id: x.r.id,
        novelSlug: x.novelSlug,
        rating: x.r.rating,
        title: x.r.title,
        body: x.r.body,
        hasSpoilers: x.r.hasSpoilers,
        helpfulCount: x.r.helpfulCount,
        viewerLiked: likedSet.has(x.r.id),
        isOwner: ctx?.user.id === x.r.userId,
        authorUsername: x.authorUsername,
        authorDisplayName: x.authorDisplayName,
        authorAvatarColor: x.authorAvatarColor,
        createdAt: x.r.createdAt.toISOString(),
        updatedAt: x.r.updatedAt.toISOString(),
      })),
    });
  }

  const db = readAccountDB();
  let list = db.reviews;
  if (novelSlug) list = list.filter((r) => r.novelSlug === novelSlug);
  if (username) {
    const targetUser = db.users.find((u) => u.username === username.toLowerCase());
    if (!targetUser) return NextResponse.json({ reviews: [] });
    if (targetUser.profileVisibility === "private" && ctx?.user.id !== targetUser.id) {
      return NextResponse.json({ reviews: [] });
    }
    list = list.filter((r) => r.userId === targetUser.id);
  }

  const enriched = list.map((r) => {
    const author = db.users.find((u) => u.id === r.userId);
    return {
      id: r.id,
      novelSlug: r.novelSlug,
      rating: r.rating,
      title: r.title,
      body: r.body,
      hasSpoilers: r.hasSpoilers,
      helpfulCount: r.helpfulUserIds.length,
      viewerLiked: ctx ? r.helpfulUserIds.includes(ctx.user.id) : false,
      isOwner: ctx?.user.id === r.userId,
      authorUsername: author?.username ?? "reader",
      authorDisplayName: author?.displayName ?? "Reader",
      authorAvatarColor: author?.avatarColor ?? "#8b5cf6",
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });

  if (sort === "helpful") enriched.sort((a, b) => b.helpfulCount - a.helpfulCount);
  else if (sort === "rating") enriched.sort((a, b) => b.rating - a.rating);
  else enriched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return NextResponse.json({ reviews: enriched });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    novelSlug?: string;
    rating?: number;
    title?: string;
    body?: string;
    hasSpoilers?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const novelSlug = (body.novelSlug || "").trim();
  const title = (body.title || "").trim();
  const text = (body.body || "").trim();
  const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating || 5))));

  if (!novelSlug || title.length < 3 || text.length < 10) {
    return NextResponse.json(
      { error: "Please provide a novel, a title (3+ chars), and a review (10+ chars)." },
      { status: 400 }
    );
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const novel = await resolveNovelBySlugInDb(db, novelSlug);
    if (!novel) return NextResponse.json({ error: "Novel not found in catalog" }, { status: 404 });

    const [created] = await db
      .insert(reviews)
      .values({
        userId: ctx.user.id,
        novelId: novel.id,
        rating,
        title: title.slice(0, 120),
        body: text.slice(0, 4000),
        hasSpoilers: Boolean(body.hasSpoilers),
      })
      .onConflictDoUpdate({
        target: [reviews.userId, reviews.novelId],
        set: {
          rating,
          title: title.slice(0, 120),
          body: text.slice(0, 4000),
          hasSpoilers: Boolean(body.hasSpoilers),
          updatedAt: new Date(),
        },
      })
      .returning();

    await evaluateAchievementsInDb(db, ctx.user.id);
    return NextResponse.json(
      {
        review: {
          id: created.id,
          userId: created.userId,
          novelSlug,
          rating: created.rating,
          title: created.title,
          body: created.body,
          hasSpoilers: created.hasSpoilers,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  }

  const db = readAccountDB();
  const now = new Date().toISOString();
  const review: ReviewRecord = {
    id: crypto.randomUUID(),
    userId: ctx.user.id,
    novelSlug,
    rating,
    title: title.slice(0, 120),
    body: text.slice(0, 4000),
    hasSpoilers: Boolean(body.hasSpoilers),
    helpfulUserIds: [],
    reportsCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  db.reviews.unshift(review);
  writeAccountDB(db);
  evaluateAchievementsForUser(ctx.user.id);

  return NextResponse.json({ review }, { status: 201 });
}
