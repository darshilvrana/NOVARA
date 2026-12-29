import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { moderationReports, reviewReactions, reviews } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB } from "@/lib/account/store";
import { emitNotification } from "@/lib/account/notifications";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { emitNotificationInDb } from "@/lib/db/helpers";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { title?: string; body?: string; rating?: number; hasSpoilers?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [rev] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    if (!rev) return NextResponse.json({ error: "Review not found" }, { status: 404 });
    if (rev.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const patch: Partial<typeof reviews.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.title === "string" && body.title.trim().length >= 3) patch.title = body.title.trim().slice(0, 120);
    if (typeof body.body === "string" && body.body.trim().length >= 10) patch.body = body.body.trim().slice(0, 4000);
    if (typeof body.rating === "number") patch.rating = Math.min(5, Math.max(1, Math.round(body.rating)));
    if (typeof body.hasSpoilers === "boolean") patch.hasSpoilers = body.hasSpoilers;

    const [updated] = await db.update(reviews).set(patch).where(eq(reviews.id, rev.id)).returning();
    return NextResponse.json({ review: updated });
  }

  const db = readAccountDB();
  const review = db.reviews.find((r) => r.id === id);
  if (!review) return NextResponse.json({ error: "Review not found" }, { status: 404 });
  if (review.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (typeof body.title === "string" && body.title.trim().length >= 3) review.title = body.title.trim().slice(0, 120);
  if (typeof body.body === "string" && body.body.trim().length >= 10) review.body = body.body.trim().slice(0, 4000);
  if (typeof body.rating === "number") review.rating = Math.min(5, Math.max(1, Math.round(body.rating)));
  if (typeof body.hasSpoilers === "boolean") review.hasSpoilers = body.hasSpoilers;
  review.updatedAt = new Date().toISOString();
  writeAccountDB(db);
  return NextResponse.json({ review });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [rev] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    if (!rev) return NextResponse.json({ error: "Review not found" }, { status: 404 });
    if (rev.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    await db.delete(reviews).where(and(eq(reviews.id, rev.id), eq(reviews.userId, ctx.user.id)));
    return NextResponse.json({ success: true });
  }

  const db = readAccountDB();
  const review = db.reviews.find((r) => r.id === id);
  if (!review) return NextResponse.json({ error: "Review not found" }, { status: 404 });
  if (review.userId !== ctx.user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  db.reviews = db.reviews.filter((r) => r.id !== id);
  writeAccountDB(db);
  return NextResponse.json({ success: true });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const { id } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { action?: "helpful" | "report" };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const [rev] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    if (!rev) return NextResponse.json({ error: "Review not found" }, { status: 404 });

    if (body.action === "report") {
      await db.insert(moderationReports).values({
        reporterUserId: ctx.user.id,
        targetType: "review",
        targetId: rev.id,
        reason: "community_report",
        details: `Reported via review interaction by ${ctx.user.username}`,
      });
      return NextResponse.json({ reported: true });
    }

    const [existing] = await db
      .select()
      .from(reviewReactions)
      .where(and(eq(reviewReactions.reviewId, rev.id), eq(reviewReactions.userId, ctx.user.id)))
      .limit(1);

    let liked = false;
    if (existing) {
      await db
        .delete(reviewReactions)
        .where(and(eq(reviewReactions.reviewId, rev.id), eq(reviewReactions.userId, ctx.user.id)));
    } else {
      await db.insert(reviewReactions).values({ reviewId: rev.id, userId: ctx.user.id }).onConflictDoNothing();
      liked = true;
      if (rev.userId !== ctx.user.id) {
        await emitNotificationInDb(db, {
          userId: rev.userId,
          category: "community",
          title: `${ctx.user.displayName} found your review helpful`,
          description: `Your review "${rev.title}" received a helpful reaction.`,
          href: "/reviews",
          dedupeKey: `react:${rev.id}:${ctx.user.id}`,
        });
      }
    }

    const [{ total }] = await db
      .select({ total: count() })
      .from(reviewReactions)
      .where(eq(reviewReactions.reviewId, rev.id));
    await db.update(reviews).set({ helpfulCount: Number(total) }).where(eq(reviews.id, rev.id));
    return NextResponse.json({ helpfulCount: Number(total), liked });
  }

  const db = readAccountDB();
  const review = db.reviews.find((r) => r.id === id);
  if (!review) return NextResponse.json({ error: "Review not found" }, { status: 404 });

  if (body.action === "report") {
    review.reportsCount += 1;
    writeAccountDB(db);
    return NextResponse.json({ reported: true });
  }

  const already = review.helpfulUserIds.includes(ctx.user.id);
  if (already) {
    review.helpfulUserIds = review.helpfulUserIds.filter((uid) => uid !== ctx.user.id);
  } else {
    review.helpfulUserIds.push(ctx.user.id);
    if (review.userId !== ctx.user.id) {
      emitNotification({
        userId: review.userId,
        category: "community",
        title: `${ctx.user.displayName} found your review helpful`,
        description: `Your review "${review.title}" received a helpful reaction.`,
        href: "/reviews",
        dedupeKey: `react:${review.id}:${ctx.user.id}`,
      });
    }
  }
  writeAccountDB(db);
  return NextResponse.json({
    helpfulCount: review.helpfulUserIds.length,
    liked: !already,
  });
}
