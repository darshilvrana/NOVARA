import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { libraryEntries, novels } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { evaluateAchievementsForUser } from "@/lib/account/achievements";
import type { LibraryCategory, LibraryEntry } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

const VALID_CATEGORIES = new Set<LibraryCategory>([
  "reading",
  "plan_to_read",
  "completed",
  "on_hold",
  "dropped",
  "archived",
]);

export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category");
  const favoritesOnly = searchParams.get("favorites") === "true";

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const rows = await db
      .select({
        entry: libraryEntries,
        novelSlug: novels.slug,
      })
      .from(libraryEntries)
      .innerJoin(novels, eq(novels.id, libraryEntries.novelId))
      .where(eq(libraryEntries.userId, ctx.user.id))
      .orderBy(desc(libraryEntries.updatedAt));

    let mapped: LibraryEntry[] = rows.map((r) => ({
      id: r.entry.id,
      userId: r.entry.userId,
      novelSlug: r.novelSlug,
      category: r.entry.status as LibraryCategory,
      favorite: r.entry.isFavorite,
      priority: r.entry.priority >= 2 ? "high" : r.entry.priority <= 0 ? "low" : "normal",
      notes: r.entry.personalNotes,
      progressChapter: 0,
      addedAt: r.entry.createdAt.toISOString(),
      updatedAt: r.entry.updatedAt.toISOString(),
    }));
    if (category && category !== "all") mapped = mapped.filter((l) => l.category === category);
    if (favoritesOnly) mapped = mapped.filter((l) => l.favorite);
    return NextResponse.json({ entries: mapped });
  }

  const db = readAccountDB();
  let entries = db.library.filter((l) => l.userId === ctx.user.id);
  if (category && category !== "all") {
    entries = entries.filter((l) => l.category === category);
  }
  if (favoritesOnly) {
    entries = entries.filter((l) => l.favorite);
  }
  entries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  return NextResponse.json({ entries });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    novelSlug?: string;
    category?: LibraryCategory;
    favorite?: boolean;
    priority?: "low" | "normal" | "high";
    notes?: string;
    progressChapter?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const slug = (body.novelSlug || "").trim();
  if (!slug) return NextResponse.json({ error: "novelSlug is required" }, { status: 400 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select().from(novels).where(eq(novels.slug, slug)).limit(1);
    if (!novel) return NextResponse.json({ error: "Novel not found in database catalog" }, { status: 404 });

    const status = body.category && VALID_CATEGORIES.has(body.category) ? body.category : "reading";
    const prio = body.priority === "high" ? 2 : body.priority === "low" ? 0 : 1;

    const [saved] = await db
      .insert(libraryEntries)
      .values({
        userId: ctx.user.id,
        novelId: novel.id,
        status,
        isFavorite: Boolean(body.favorite),
        priority: prio,
        personalNotes: (body.notes || "").slice(0, 1000),
      })
      .onConflictDoUpdate({
        target: [libraryEntries.userId, libraryEntries.novelId],
        set: {
          status: body.category && VALID_CATEGORIES.has(body.category) ? body.category : undefined,
          isFavorite: typeof body.favorite === "boolean" ? body.favorite : undefined,
          priority: body.priority ? prio : undefined,
          personalNotes: typeof body.notes === "string" ? body.notes.slice(0, 1000) : undefined,
          updatedAt: new Date(),
        },
      })
      .returning();

    return NextResponse.json({
      entry: {
        id: saved.id,
        userId: saved.userId,
        novelSlug: slug,
        category: saved.status,
        favorite: saved.isFavorite,
        priority: saved.priority >= 2 ? "high" : saved.priority <= 0 ? "low" : "normal",
        notes: saved.personalNotes,
        progressChapter: 0,
        addedAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  }

  const db = readAccountDB();
  const now = new Date().toISOString();
  let entry = db.library.find((l) => l.userId === ctx.user.id && l.novelSlug === slug);

  if (entry) {
    if (body.category && VALID_CATEGORIES.has(body.category)) entry.category = body.category;
    if (typeof body.favorite === "boolean") entry.favorite = body.favorite;
    if (body.priority) entry.priority = body.priority;
    if (typeof body.notes === "string") entry.notes = body.notes.slice(0, 1000);
    if (typeof body.progressChapter === "number") entry.progressChapter = Math.max(0, body.progressChapter);
    entry.updatedAt = now;
  } else {
    entry = {
      id: crypto.randomUUID(),
      userId: ctx.user.id,
      novelSlug: slug,
      category: body.category && VALID_CATEGORIES.has(body.category) ? body.category : "reading",
      favorite: Boolean(body.favorite),
      priority: body.priority ?? "normal",
      notes: (body.notes || "").slice(0, 1000),
      progressChapter: Math.max(0, body.progressChapter ?? 0),
      addedAt: now,
      updatedAt: now,
    };
    db.library.push(entry);
  }

  writeAccountDB(db);
  evaluateAchievementsForUser(ctx.user.id);
  return NextResponse.json({ entry });
}

export async function DELETE(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("novelSlug");
  if (!slug) return NextResponse.json({ error: "novelSlug is required" }, { status: 400 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [novel] = await db.select({ id: novels.id }).from(novels).where(eq(novels.slug, slug)).limit(1);
    if (novel) {
      await db
        .delete(libraryEntries)
        .where(and(eq(libraryEntries.userId, ctx.user.id), eq(libraryEntries.novelId, novel.id)));
    }
    return NextResponse.json({ success: true });
  }

  const db = readAccountDB();
  db.library = db.library.filter((l) => !(l.userId === ctx.user.id && l.novelSlug === slug));
  writeAccountDB(db);
  return NextResponse.json({ success: true });
}
