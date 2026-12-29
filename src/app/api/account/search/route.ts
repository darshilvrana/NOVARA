import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { collectionNovels, collections, novels, reviews, users } from "@novara/database/serverless";
import { readAccountDB } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [pubUsers, pubCols, colLinks, revRows] = await Promise.all([
      db.select().from(users).where(eq(users.isPublicProfile, true)),
      db
        .select({ col: collections, ownerUsername: users.username })
        .from(collections)
        .innerJoin(users, eq(users.id, collections.ownerUserId))
        .where(eq(collections.isPublic, true)),
      db.select({ collectionId: collectionNovels.collectionId }).from(collectionNovels),
      db
        .select({
          id: reviews.id,
          novelSlug: novels.slug,
          rating: reviews.rating,
          title: reviews.title,
          body: reviews.body,
          helpfulCount: reviews.helpfulCount,
          authorUsername: users.username,
        })
        .from(reviews)
        .innerJoin(novels, eq(novels.id, reviews.novelId))
        .innerJoin(users, eq(users.id, reviews.userId)),
    ]);

    const countsByCol = new Map<string, number>();
    for (const l of colLinks) {
      countsByCol.set(l.collectionId, (countsByCol.get(l.collectionId) || 0) + 1);
    }

    const profiles = pubUsers
      .filter((u) => !q || u.username.includes(q) || u.displayName.toLowerCase().includes(q))
      .slice(0, 12)
      .map((u) => ({
        username: u.username,
        displayName: u.displayName,
        bio: u.bio,
        avatarColor: u.avatarColor,
      }));

    const matchedCols = pubCols
      .filter((c) => !q || c.col.name.toLowerCase().includes(q) || c.col.description.toLowerCase().includes(q))
      .slice(0, 12)
      .map((c) => ({
        slug: c.col.slug,
        name: c.col.name,
        description: c.col.description,
        novelCount: countsByCol.get(c.col.id) ?? 0,
        coverGradient: c.col.coverGradient,
        ownerUsername: c.ownerUsername,
      }));

    const matchedRevs = revRows
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.body.toLowerCase().includes(q) || r.novelSlug.includes(q))
      .slice(0, 12)
      .map(({ body: _b, ...rest }) => {
        void _b;
        return rest;
      });

    return NextResponse.json({ profiles, collections: matchedCols, reviews: matchedRevs });
  }

  const db = readAccountDB();

  const profiles = db.users
    .filter(
      (u) =>
        u.profileVisibility === "public" &&
        (!q || u.username.includes(q) || u.displayName.toLowerCase().includes(q))
    )
    .slice(0, 12)
    .map((u) => ({
      username: u.username,
      displayName: u.displayName,
      bio: u.bio,
      avatarColor: u.avatarColor,
    }));

  const matchedCols = db.collections
    .filter(
      (c) =>
        c.visibility === "public" &&
        (!q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
    )
    .slice(0, 12)
    .map((c) => {
      const owner = db.users.find((u) => u.id === c.userId);
      return {
        slug: c.slug,
        name: c.name,
        description: c.description,
        novelCount: c.novelSlugs.length,
        coverGradient: c.coverGradient,
        ownerUsername: owner?.username ?? "reader",
      };
    });

  const matchedRevs = db.reviews
    .filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        r.novelSlug.includes(q)
    )
    .slice(0, 12)
    .map((r) => {
      const owner = db.users.find((u) => u.id === r.userId);
      return {
        id: r.id,
        novelSlug: r.novelSlug,
        rating: r.rating,
        title: r.title,
        authorUsername: owner?.username ?? "reader",
        helpfulCount: r.helpfulUserIds.length,
      };
    });

  return NextResponse.json({ profiles, collections: matchedCols, reviews: matchedRevs });
}
