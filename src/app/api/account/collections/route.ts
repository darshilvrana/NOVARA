import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq, or } from "drizzle-orm";
import { collectionNovels, collections, novels, users } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, slugifyText, writeAccountDB } from "@/lib/account/store";
import { evaluateAchievementsForUser } from "@/lib/account/achievements";
import type { CollectionRecord } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { evaluateAchievementsInDb, resolveNovelBySlugInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

const GRADIENTS: [string, string][] = [
  ["#7c3aed", "#22d3ee"],
  ["#0e7490", "#34d399"],
  ["#be185d", "#8b5cf6"],
  ["#b45309", "#f43f5e"],
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") || "public";
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    if (scope === "mine" && !ctx) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const cond =
      scope === "mine"
        ? eq(collections.ownerUserId, ctx!.user.id)
        : ctx
        ? or(eq(collections.isPublic, true), eq(collections.ownerUserId, ctx.user.id))
        : eq(collections.isPublic, true);

    const rows = await db
      .select({
        col: collections,
        ownerUsername: users.username,
        ownerDisplayName: users.displayName,
      })
      .from(collections)
      .innerJoin(users, eq(users.id, collections.ownerUserId))
      .where(cond)
      .orderBy(desc(collections.updatedAt));

    const links = await db
      .select({ collectionId: collectionNovels.collectionId, slug: novels.slug, pos: collectionNovels.position })
      .from(collectionNovels)
      .innerJoin(novels, eq(novels.id, collectionNovels.novelId));

    const slugsMap = new Map<string, { slug: string; pos: number }[]>();
    for (const l of links) {
      const arr = slugsMap.get(l.collectionId) ?? [];
      arr.push({ slug: l.slug, pos: l.pos });
      slugsMap.set(l.collectionId, arr);
    }

    return NextResponse.json({
      collections: rows.map((r) => ({
        id: r.col.id,
        slug: r.col.slug,
        name: r.col.name,
        description: r.col.description,
        visibility: r.col.isPublic ? "public" : "private",
        novelSlugs: (slugsMap.get(r.col.id) ?? []).sort((a, b) => a.pos - b.pos).map((x) => x.slug),
        coverGradient: r.col.coverGradient,
        createdAt: r.col.createdAt.toISOString(),
        updatedAt: r.col.updatedAt.toISOString(),
        ownerUsername: r.ownerUsername,
        ownerDisplayName: r.ownerDisplayName,
        isOwner: ctx?.user.id === r.col.ownerUserId,
      })),
    });
  }

  const db = readAccountDB();
  let cols = db.collections;
  if (scope === "mine") {
    if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    cols = cols.filter((c) => c.userId === ctx.user.id);
  } else {
    cols = cols.filter((c) => c.visibility === "public" || (ctx && c.userId === ctx.user.id));
  }

  const enriched = cols
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((c) => {
      const owner = db.users.find((u) => u.id === c.userId);
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        visibility: c.visibility,
        novelSlugs: c.novelSlugs,
        coverGradient: c.coverGradient,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        ownerUsername: owner?.username ?? "reader",
        ownerDisplayName: owner?.displayName ?? "Reader",
        isOwner: ctx?.user.id === c.userId,
      };
    });

  return NextResponse.json({ collections: enriched });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    name?: string;
    description?: string;
    visibility?: "public" | "private";
    novelSlugs?: string[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = (body.name || "").trim();
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: "Collection name must be 2–80 characters." }, { status: 400 });
  }

  const uniqueSlugs = Array.from(
    new Set((body.novelSlugs || []).filter((s): s is string => typeof s === "string" && s.length > 0))
  );

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    let slug = slugifyText(name);
    const existingSlug = await db.select({ id: collections.id }).from(collections).where(eq(collections.slug, slug)).limit(1);
    if (existingSlug[0]) slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;

    const [created] = await db
      .insert(collections)
      .values({
        ownerUserId: ctx.user.id,
        slug,
        name,
        description: (body.description || "").trim().slice(0, 400),
        isPublic: body.visibility !== "private",
        coverGradient: GRADIENTS[Math.floor(Math.random() * GRADIENTS.length)],
      })
      .returning();

    for (let i = 0; i < uniqueSlugs.length; i++) {
      const nov = await resolveNovelBySlugInDb(db, uniqueSlugs[i]);
      if (nov) {
        await db
          .insert(collectionNovels)
          .values({ collectionId: created.id, novelId: nov.id, position: i })
          .onConflictDoNothing();
      }
    }

    await evaluateAchievementsInDb(db, ctx.user.id);
    return NextResponse.json(
      {
        collection: {
          id: created.id,
          userId: created.ownerUserId,
          slug: created.slug,
          name: created.name,
          description: created.description,
          visibility: created.isPublic ? "public" : "private",
          novelSlugs: uniqueSlugs,
          coverGradient: created.coverGradient,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  }

  const db = readAccountDB();
  let slug = slugifyText(name);
  if (db.collections.some((c) => c.slug === slug)) {
    slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  const now = new Date().toISOString();
  const collection: CollectionRecord = {
    id: crypto.randomUUID(),
    userId: ctx.user.id,
    slug,
    name,
    description: (body.description || "").trim().slice(0, 400),
    visibility: body.visibility === "private" ? "private" : "public",
    novelSlugs: uniqueSlugs,
    coverGradient: GRADIENTS[db.collections.length % GRADIENTS.length],
    createdAt: now,
    updatedAt: now,
  };

  db.collections.push(collection);
  writeAccountDB(db);
  evaluateAchievementsForUser(ctx.user.id);

  return NextResponse.json({ collection }, { status: 201 });
}
