import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { moderationReports } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readPublishingDB, writePublishingDB } from "@/lib/publishing/store";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  let body: { workId?: string; reason?: string; detail?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.workId || !body.reason) {
    return NextResponse.json({ error: "workId and reason are required" }, { status: 400 });
  }

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.workId);
    if (!validUuid) {
      return NextResponse.json({ error: "Invalid target identifier" }, { status: 400 });
    }
    await db.insert(moderationReports).values({
      reporterUserId: ctx?.user.id ?? null,
      targetType: "novel",
      targetId: body.workId,
      reason: body.reason.slice(0, 120),
      details: (body.detail || body.reason).slice(0, 1000),
      status: "open",
    });
    return NextResponse.json({ success: true }, { status: 201 });
  }

  const db = readPublishingDB();
  db.reports.unshift({
    id: crypto.randomUUID(),
    workId: body.workId,
    reporterUserId: ctx?.user.id ?? null,
    reason: body.reason.slice(0, 120),
    detail: (body.detail || "").slice(0, 1000),
    status: "open",
    createdAt: new Date().toISOString(),
  });
  writePublishingDB(db);
  return NextResponse.json({ success: true }, { status: 201 });
}
