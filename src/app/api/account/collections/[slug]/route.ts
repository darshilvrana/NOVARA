import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { collectionNovels, collections, novels, users } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { resolveNovelBySlugInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [hit] = await db
      .select({
        col: collections,
        ownerUsername: users.username,
        ownerDisplayName: users.displayName,
      })
      .from(collections)
      .innerJoin(users, eq(users.id, collections.ownerUserId))
      .where(eq(collections.slug, slug))
      .limit(1);

    if (!hit) return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    const isOwner = ctx?.user.id === hit.col.ownerUserId;
    if (!hit.col.isPublic && !isOwner) {
      return NextResponse.json({ error: "This collection is private." }, { status: 403 });
    }

    const itemRows = await db
      .select({ slug: novels.slug })
      .from(collectionNovels)
      .innerJoin(novels, eq(novels.id, collectionNovels.novelId))
      .where(eq(collectionNovels.collectionId, hit.col.id))
      .orderBy(asc(collectionNovels.position));

    return NextResponse.json({
      collection: {
        id: hit.col.id,
        slug: hit.col.slug,
        name: hit.col.name,
        description: hit.col.description,
        visibility: hit.col.isPublic ? "public" : "private",
        novelSlugs: itemRows.map((i) => i.slug),
        coverGradient: hit.col.coverGradient,
        createdAt: hit.col.createdAt.toISOString(),
        updatedAt: hit.col.updatedAt.toISOString(),
        ownerUsername: hit.ownerUsername,
        ownerDisplayName: hit.ownerDisplayName,
        isOwner,
      },
    });
  }

  const db = readAccountDB();
  const col = db.collections.find((c) => c.slug === slug);
  if (!col) return NextResponse.json({ error: "Collection not found" }, { status: 404 });

  const isOwner = ctx?.user.id === col.userId;
  if (col.visibility === "private" && !isOwner) {
    return NextResponse.json({ error: "This collection is private." }, { status: 403 });
  }

  const owner = db.users.find((u) => u.id === col.userId);
  return NextResponse.json({
    collection: {
      id: col.id,
      slug: col.slug,
      name: col.name,
      description: col.description,
      visibility: col.visibility,
      novelSlugs: col.novelSlugs,
      coverGradient: col.coverGradient,
      createdAt: col.createdAt,
      updatedAt: col.updatedAt,
      ownerUsername: owner?.username ?? "reader",
      ownerDisplayName: owner?.displayName ?? "Reader",
      isOwner,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { slug } = await context.params;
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

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [col] = await db.select().from(collections).where(eq(collections.slug, slug)).limit(1);
    if (!col) return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    if (col.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const patch: Partial<typeof collections.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.name === "string" && body.name.trim().length >= 2) patch.name = body.name.trim().slice(0, 80);
    if (typeof body.description === "string") patch.description = body.description.trim().slice(0, 400);
    if (body.visibility === "public" || body.visibility === "private") patch.isPublic = body.visibility === "public";

    const [updated] = await db.update(collections).set(patch).where(eq(collections.id, col.id)).returning();

    let nextSlugs: string[] = [];
    if (Array.isArray(body.novelSlugs)) {
      const uniq = Array.from(
        new Set(body.novelSlugs.filter((s): s is string => typeof s === "string" && s.length > 0))
      );
      await db.delete(collectionNovels).where(eq(collectionNovels.collectionId, col.id));
      for (let i = 0; i < uniq.length; i++) {
        const nov = await resolveNovelBySlugInDb(db, uniq[i]);
        if (nov) {
          await db
            .insert(collectionNovels)
            .values({ collectionId: col.id, novelId: nov.id, position: i })
            .onConflictDoNothing();
          nextSlugs.push(uniq[i]);
        }
      }
    } else {
      const rows = await db
        .select({ slug: novels.slug })
        .from(collectionNovels)
        .innerJoin(novels, eq(novels.id, collectionNovels.novelId))
        .where(eq(collectionNovels.collectionId, col.id))
        .orderBy(asc(collectionNovels.position));
      nextSlugs = rows.map((r) => r.slug);
    }

    return NextResponse.json({
      collection: {
        id: updated.id,
        userId: updated.ownerUserId,
        slug: updated.slug,
        name: updated.name,
        description: updated.description,
        visibility: updated.isPublic ? "public" : "private",
        novelSlugs: nextSlugs,
        coverGradient: updated.coverGradient,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  }

  const db = readAccountDB();
  const col = db.collections.find((c) => c.slug === slug);
  if (!col) return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  if (col.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (typeof body.name === "string" && body.name.trim().length >= 2) {
    col.name = body.name.trim().slice(0, 80);
  }
  if (typeof body.description === "string") {
    col.description = body.description.trim().slice(0, 400);
  }
  if (body.visibility === "public" || body.visibility === "private") {
    col.visibility = body.visibility;
  }
  if (Array.isArray(body.novelSlugs)) {
    col.novelSlugs = Array.from(
      new Set(body.novelSlugs.filter((s): s is string => typeof s === "string" && s.length > 0))
    );
  }
  col.updatedAt = new Date().toISOString();
  writeAccountDB(db);
  return NextResponse.json({ collection: col });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { slug } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [col] = await db.select().from(collections).where(eq(collections.slug, slug)).limit(1);
    if (!col) return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    if (col.ownerUserId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await db.delete(collections).where(and(eq(collections.id, col.id), eq(collections.ownerUserId, ctx.user.id)));
    return NextResponse.json({ success: true });
  }

  const db = readAccountDB();
  const col = db.collections.find((c) => c.slug === slug);
  if (!col) return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  if (col.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  db.collections = db.collections.filter((c) => c.id !== col.id);
  writeAccountDB(db);
  return NextResponse.json({ success: true });
}
