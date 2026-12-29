import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { novelFollows, novels } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readCatalogDB, writeCatalogDB } from "@/lib/catalog/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(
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
    const [novel] = await db.select().from(novels).where(eq(novels.slug, slug)).limit(1);
    if (!novel) return NextResponse.json({ error: "Catalog listing not found" }, { status: 404 });

    const [existing] = await db
      .select()
      .from(novelFollows)
      .where(and(eq(novelFollows.userId, ctx.user.id), eq(novelFollows.novelId, novel.id)))
      .limit(1);

    let following: boolean;
    if (existing) {
      await db
        .delete(novelFollows)
        .where(and(eq(novelFollows.userId, ctx.user.id), eq(novelFollows.novelId, novel.id)));
      following = false;
    } else {
      await db
        .insert(novelFollows)
        .values({ userId: ctx.user.id, novelId: novel.id })
        .onConflictDoNothing();
      following = true;
    }

    const [{ total }] = await db
      .select({ total: count() })
      .from(novelFollows)
      .where(eq(novelFollows.novelId, novel.id));

    await db.update(novels).set({ followCount: Number(total) }).where(eq(novels.id, novel.id));
    return NextResponse.json({ following, followCount: Number(total) });
  }

  const db = readCatalogDB();
  const novel = db.novels.find((n) => n.slug === slug);
  if (!novel) return NextResponse.json({ error: "Catalog listing not found" }, { status: 404 });

  const idx = db.follows.findIndex((f) => f.userId === ctx.user.id && f.novelId === novel.id);
  let following: boolean;
  if (idx >= 0) {
    db.follows.splice(idx, 1);
    novel.followCount = Math.max(0, novel.followCount - 1);
    following = false;
  } else {
    db.follows.push({
      userId: ctx.user.id,
      novelId: novel.id,
      novelSlug: novel.slug,
      novelTitle: novel.title,
      createdAt: new Date().toISOString(),
    });
    novel.followCount += 1;
    following = true;
  }

  writeCatalogDB(db);
  return NextResponse.json({ following, followCount: novel.followCount });
}
