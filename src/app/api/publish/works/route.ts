import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import {
  novels,
  novelSources,
  publishedChapters,
  rightsDeclarations,
  users,
} from "@novara/database/serverless";
import { normalizeTitle } from "@novara/shared";
import { getAuthContext } from "@/lib/account/auth";
import { slugifyText } from "@/lib/account/store";
import { readPublishingDB, syncWorkToPublicCatalog, writePublishingDB } from "@/lib/publishing/store";
import type { PublishedWork, WorkKind } from "@/lib/publishing/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") || "mine";
  const ctx = await getAuthContext();

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    if (scope === "mine" && !ctx) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const cond =
      scope === "mine"
        ? and(eq(novels.ownerUserId, ctx!.user.id), ne(novels.kind, "external_discovery"), eq(novels.isEditorial, false))
        : and(eq(novels.workflowStatus, "published"), ne(novels.kind, "external_discovery"));

    const rows = await db
      .select({
        n: novels,
        ownerUsername: users.username,
        ownerDisplayName: users.displayName,
      })
      .from(novels)
      .leftJoin(users, eq(users.id, novels.ownerUserId))
      .where(cond)
      .orderBy(desc(novels.updatedAt));

    const chRows = await db.select({ novelId: publishedChapters.novelId, status: publishedChapters.status }).from(publishedChapters);

    const works = rows.map(({ n, ownerUsername, ownerDisplayName }) => {
      const myCh = chRows.filter((c) => c.novelId === n.id);
      return {
        id: n.id,
        slug: n.slug,
        ownerUserId: n.ownerUserId,
        ownerUsername: ownerUsername ?? "author",
        ownerDisplayName: ownerDisplayName ?? n.author,
        kind: n.kind,
        title: n.title,
        synopsis: n.description,
        coverUrl: n.coverUrl,
        genres: n.genres,
        tags: n.tags,
        language: n.language,
        contentWarnings: n.contentWarnings,
        publicationStatus: n.publicationStatus,
        workflowStatus: n.workflowStatus,
        rightsConfirmed: true,
        rightsStatement: "",
        sourceAttribution: "",
        views: 0,
        chapterCount: myCh.length,
        publishedChapterCount: myCh.filter((c) => c.status === "published").length,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      };
    });

    return NextResponse.json({ works });
  }

  const db = readPublishingDB();
  if (scope === "mine") {
    if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const works = db.works
      .filter((w) => w.ownerUserId === ctx.user.id)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((w) => ({
        ...w,
        chapterCount: db.chapters.filter((c) => c.workId === w.id).length,
        publishedChapterCount: db.chapters.filter((c) => c.workId === w.id && c.status === "published").length,
      }));
    return NextResponse.json({ works });
  }

  const works = db.works
    .filter((w) => w.workflowStatus === "published")
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((w) => ({
      ...w,
      chapterCount: db.chapters.filter((c) => c.workId === w.id && c.status === "published").length,
    }));
  return NextResponse.json({ works });
}

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: {
    title?: string;
    synopsis?: string;
    kind?: WorkKind;
    genres?: string[];
    tags?: string[];
    language?: string;
    coverUrl?: string;
    contentWarnings?: string[];
    publicationStatus?: "Ongoing" | "Completed" | "Hiatus";
    rightsConfirmed?: boolean;
    rightsStatement?: string;
    sourceAttribution?: string;
    publishNow?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const title = (body.title || "").trim();
  if (title.length < 2 || title.length > 120) {
    return NextResponse.json({ error: "Title must be 2–120 characters." }, { status: 400 });
  }
  if (!body.rightsConfirmed) {
    return NextResponse.json(
      { error: "You must confirm that you own or are legally authorized to publish this work." },
      { status: 400 }
    );
  }

  const workKind: WorkKind = body.kind === "authorized_import" ? "authorized_import" : "original";
  const rightsStmt =
    (body.rightsStatement || "").trim().slice(0, 500) ||
    (workKind === "authorized_import"
      ? "Author/publisher declared valid authorization to redistribute this work on NOVARA."
      : "Author declared this work is an original creation.");

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    let slug = slugifyText(title);
    const taken = await db.select({ id: novels.id }).from(novels).where(eq(novels.slug, slug)).limit(1);
    if (taken[0]) slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;

    const [created] = await db
      .insert(novels)
      .values({
        slug,
        kind: workKind,
        workflowStatus: body.publishNow ? "published" : "draft",
        title,
        normalizedTitle: normalizeTitle(title),
        author: ctx.user.displayName,
        ownerUserId: ctx.user.id,
        description: (body.synopsis || "").trim().slice(0, 3000),
        coverUrl: body.coverUrl && /^https?:\/\//i.test(body.coverUrl.trim()) ? body.coverUrl.trim() : "",
        genres: Array.isArray(body.genres) ? body.genres.slice(0, 6) : [],
        tags: Array.isArray(body.tags) ? body.tags.slice(0, 12) : [],
        contentWarnings: Array.isArray(body.contentWarnings) ? body.contentWarnings.slice(0, 8) : [],
        language: (body.language || "English").trim().slice(0, 30),
        publicationStatus: body.publicationStatus || "Ongoing",
      })
      .returning();

    await db.insert(rightsDeclarations).values({
      novelId: created.id,
      status: workKind === "original" ? "original_owner" : "authorized_license",
      declarationText: rightsStmt,
      sourceAttribution: (body.sourceAttribution || "").trim().slice(0, 300),
      declaredByUserId: ctx.user.id,
    });

    await db
      .insert(novelSources)
      .values({
        novelId: created.id,
        adapterId: "novara",
        adapterName: workKind === "original" ? "NOVARA Original" : "Authorized Import",
        sourceUrl: `/catalog/${created.slug}`,
        canonicalUrl: `/catalog/${created.slug}`,
        sourceNovelId: `novara:${created.id}`,
      })
      .onConflictDoNothing();

    return NextResponse.json(
      {
        work: {
          id: created.id,
          slug: created.slug,
          ownerUserId: ctx.user.id,
          ownerUsername: ctx.user.username,
          ownerDisplayName: ctx.user.displayName,
          kind: workKind,
          title: created.title,
          synopsis: created.description,
          coverUrl: created.coverUrl,
          genres: created.genres,
          tags: created.tags,
          language: created.language,
          contentWarnings: created.contentWarnings,
          publicationStatus: created.publicationStatus,
          workflowStatus: created.workflowStatus,
          rightsConfirmed: true,
          rightsStatement: rightsStmt,
          sourceAttribution: (body.sourceAttribution || "").trim().slice(0, 300),
          views: 0,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  }

  const db = readPublishingDB();
  let slug = slugifyText(title);
  if (db.works.some((w) => w.slug === slug)) {
    slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  const now = new Date().toISOString();
  const work: PublishedWork = {
    id: crypto.randomUUID(),
    slug,
    ownerUserId: ctx.user.id,
    ownerUsername: ctx.user.username,
    ownerDisplayName: ctx.user.displayName,
    kind: workKind,
    title,
    synopsis: (body.synopsis || "").trim().slice(0, 3000),
    coverUrl: body.coverUrl && /^https?:\/\//i.test(body.coverUrl.trim()) ? body.coverUrl.trim() : "",
    genres: Array.isArray(body.genres) ? body.genres.slice(0, 6) : [],
    tags: Array.isArray(body.tags) ? body.tags.slice(0, 12) : [],
    language: (body.language || "English").trim().slice(0, 30),
    contentWarnings: Array.isArray(body.contentWarnings) ? body.contentWarnings.slice(0, 8) : [],
    publicationStatus: body.publicationStatus || "Ongoing",
    workflowStatus: body.publishNow ? "published" : "draft",
    rightsConfirmed: true,
    rightsStatement: rightsStmt,
    sourceAttribution: (body.sourceAttribution || "").trim().slice(0, 300),
    views: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.works.unshift(work);
  writePublishingDB(db);
  syncWorkToPublicCatalog(work, db);

  return NextResponse.json({ work }, { status: 201 });
}
