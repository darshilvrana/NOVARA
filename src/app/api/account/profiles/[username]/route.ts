import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import {
  collectionNovels,
  collections,
  libraryEntries,
  novels,
  readingSessions,
  reviews,
  userAchievements,
  users,
} from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB } from "@/lib/account/store";
import type { PublicProfile } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ username: string }> }
) {
  const { username } = await context.params;
  const target = username.trim().toLowerCase();
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [user] = await db.select().from(users).where(eq(users.username, target)).limit(1);
    if (!user) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const isOwner = ctx?.user.id === user.id;
    if (!user.isPublicProfile && !isOwner) {
      return NextResponse.json({
        profile: {
          username: user.username,
          displayName: user.displayName,
          bio: "",
          avatarColor: user.avatarColor,
          avatarUrl: user.avatarUrl || "",
          bannerGradient: user.bannerGradient ?? ["#312e81", "#0e7490"],
          favoriteGenres: [],
          profileVisibility: "private",
          activityPublic: false,
          createdAt: user.createdAt.toISOString(),
        } satisfies PublicProfile,
        collections: [],
        reviews: [],
        isOwner: false,
      });
    }

    const showActivity = user.isPublicActivity || isOwner;
    const cols = await db
      .select()
      .from(collections)
      .where(isOwner ? eq(collections.ownerUserId, user.id) : and(eq(collections.ownerUserId, user.id), eq(collections.isPublic, true)));

    const allColLinks = await db
      .select({ collectionId: collectionNovels.collectionId, slug: novels.slug })
      .from(collectionNovels)
      .innerJoin(novels, eq(novels.id, collectionNovels.novelId));

    const slugsByCol = new Map<string, string[]>();
    for (const l of allColLinks) {
      const arr = slugsByCol.get(l.collectionId) ?? [];
      arr.push(l.slug);
      slugsByCol.set(l.collectionId, arr);
    }

    const publicCollections = cols.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      visibility: c.isPublic ? ("public" as const) : ("private" as const),
      novelSlugs: slugsByCol.get(c.id) ?? [],
      coverGradient: c.coverGradient,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));

    const revRows = showActivity
      ? await db
          .select({
            id: reviews.id,
            novelSlug: novels.slug,
            rating: reviews.rating,
            title: reviews.title,
            body: reviews.body,
            hasSpoilers: reviews.hasSpoilers,
            helpfulCount: reviews.helpfulCount,
            createdAt: reviews.createdAt,
          })
          .from(reviews)
          .innerJoin(novels, eq(novels.id, reviews.novelId))
          .where(eq(reviews.userId, user.id))
      : [];

    let stats: PublicProfile["stats"] | undefined;
    if (showActivity) {
      const [[{ libTotal }], [{ libDone }], [{ achTotal }], [{ readDone }]] = await Promise.all([
        db.select({ libTotal: count() }).from(libraryEntries).where(eq(libraryEntries.userId, user.id)),
        db.select({ libDone: count() }).from(libraryEntries).where(and(eq(libraryEntries.userId, user.id), eq(libraryEntries.status, "completed"))),
        db.select({ achTotal: count() }).from(userAchievements).where(eq(userAchievements.userId, user.id)),
        db.select({ readDone: count() }).from(readingSessions).where(and(eq(readingSessions.userId, user.id), eq(readingSessions.completed, true))),
      ]);
      stats = {
        novelsInLibrary: Number(libTotal),
        completedNovels: Number(libDone),
        chaptersRead: Number(readDone),
        reviewsCount: revRows.length,
        collectionsCount: publicCollections.length,
        achievementsUnlocked: Number(achTotal),
      };
    }

    const profile: PublicProfile = {
      username: user.username,
      displayName: user.displayName,
      bio: user.bio,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl || "",
      bannerGradient: user.bannerGradient ?? ["#312e81", "#0e7490"],
      favoriteGenres: user.favoriteGenres ?? [],
      profileVisibility: user.isPublicProfile ? "public" : "private",
      activityPublic: user.isPublicActivity,
      createdAt: user.createdAt.toISOString(),
      stats,
    };

    return NextResponse.json({
      profile,
      collections: publicCollections,
      reviews: revRows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      isOwner,
    });
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.username === target);
  if (!user) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

  const isOwner = ctx?.user.id === user.id;

  if (user.profileVisibility === "private" && !isOwner) {
    return NextResponse.json({
      profile: {
        username: user.username,
        displayName: user.displayName,
        bio: "",
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
        bannerGradient: user.bannerGradient,
        favoriteGenres: [],
        profileVisibility: "private",
        activityPublic: false,
        createdAt: user.createdAt,
      } satisfies PublicProfile,
      collections: [],
      reviews: [],
      isOwner: false,
    });
  }

  const showActivity = user.activityPublic || isOwner;
  const completedKeys = new Set(
    db.events
      .filter((e) => e.userId === user.id && e.completedChapter)
      .map((e) => `${e.novelSlug}:${e.chapterNumber}`)
  );

  const profile: PublicProfile = {
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    bannerGradient: user.bannerGradient,
    favoriteGenres: user.favoriteGenres,
    profileVisibility: user.profileVisibility,
    activityPublic: user.activityPublic,
    createdAt: user.createdAt,
    stats: showActivity
      ? {
          novelsInLibrary: db.library.filter((l) => l.userId === user.id).length,
          completedNovels: db.library.filter((l) => l.userId === user.id && l.category === "completed").length,
          chaptersRead: completedKeys.size,
          reviewsCount: db.reviews.filter((r) => r.userId === user.id).length,
          collectionsCount: db.collections.filter(
            (c) => c.userId === user.id && (isOwner || c.visibility === "public")
          ).length,
          achievementsUnlocked: db.achievements.filter((a) => a.userId === user.id).length,
        }
      : undefined,
  };

  const userCollections = db.collections
    .filter((c) => c.userId === user.id && (isOwner || c.visibility === "public"))
    .map(({ userId: _u, ...rest }) => {
      void _u;
      return rest;
    });

  const userReviews = showActivity
    ? db.reviews
        .filter((r) => r.userId === user.id)
        .map((r) => ({
          id: r.id,
          novelSlug: r.novelSlug,
          rating: r.rating,
          title: r.title,
          body: r.body,
          hasSpoilers: r.hasSpoilers,
          helpfulCount: r.helpfulUserIds.length,
          createdAt: r.createdAt,
        }))
    : [];

  return NextResponse.json({ profile, collections: userCollections, reviews: userReviews, isOwner });
}
