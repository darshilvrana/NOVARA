import { NextResponse } from "next/server";
import { storedObjects } from "@novara/database/serverless";
import { headStoredObjectLight as headStoredObject, isStorageConfigured } from "@novara/storage/light";
import { completeUploadSchema } from "@novara/validation";
import { getAuthContext } from "@/lib/account/auth";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (!isStorageConfigured()) {
    return NextResponse.json({ error: "Object storage is not configured." }, { status: 503 });
  }
  if (!isPostgresEnabled()) {
    return NextResponse.json({ error: "Primary PostgreSQL database is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = completeUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const { objectKey, kind, contentType, sizeBytes, checksumSha256, verifyRemoteHead } = parsed.data;
  const isPrivate = kind === "epub" || kind === "manuscript" || kind === "backup";
  const expectedPrefix = `${isPrivate ? "private" : "public"}/${kind}/${ctx.user.id}/`;
  if (!objectKey.startsWith(expectedPrefix)) {
    return NextResponse.json({ error: "Forbidden object key ownership scope" }, { status: 403 });
  }

  let actualSize = sizeBytes;
  if (verifyRemoteHead) {
    const head = await headStoredObject(objectKey);
    if (head.contentLength > 0) actualSize = head.contentLength;
  }

  const db = getNeonDb();
  const [record] = await db
    .insert(storedObjects)
    .values({
      ownerUserId: ctx.user.id,
      provider: process.env.STORAGE_PROVIDER || "r2",
      bucket: process.env.STORAGE_BUCKET!,
      objectKey,
      kind,
      contentType,
      sizeBytes: actualSize,
      checksumSha256: checksumSha256 ?? null,
      isPrivate,
    })
    .returning();

  return NextResponse.json({ object: record }, { status: 201 });
}
