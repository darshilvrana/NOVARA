import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { storedObjects } from "@novara/database/serverless";
import { createPresignedDownloadLight as createPresignedDownload, isStorageConfigured } from "@novara/storage/light";
import { getAuthContext } from "@/lib/account/auth";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ objectId: string }> }
) {
  const { objectId } = await context.params;
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  if (!isStorageConfigured()) {
    return NextResponse.json({ error: "Object storage is not configured." }, { status: 503 });
  }
  if (!isPostgresEnabled()) {
    return NextResponse.json({ error: "Primary PostgreSQL database is not configured." }, { status: 503 });
  }

  const db = getNeonDb();
  const [obj] = await db
    .select()
    .from(storedObjects)
    .where(and(eq(storedObjects.id, objectId), isNull(storedObjects.deletedAt)))
    .limit(1);

  if (!obj) {
    return NextResponse.json({ error: "Object not found" }, { status: 404 });
  }
  if (obj.isPrivate && obj.ownerUserId !== ctx.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const signed = await createPresignedDownload({
    objectKey: obj.objectKey,
    downloadFilename: obj.objectKey.split("/").pop(),
    isPrivate: obj.isPrivate,
  });

  return NextResponse.json(signed);
}
