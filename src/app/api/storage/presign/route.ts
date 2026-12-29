import { NextResponse } from "next/server";
import {
  createPresignedUploadLight as createPresignedUpload,
  isStorageConfigured,
  StorageValidationError,
} from "@novara/storage/light";
import { presignUploadSchema } from "@novara/validation";
import { getAuthContext } from "@/lib/account/auth";
import { checkRateLimit, getClientKey } from "@/lib/scraper/rate-limiter";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const rl = checkRateLimit(`storage-presign:${getClientKey(request)}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = presignUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid upload request" },
      { status: 400 }
    );
  }

  if (!isStorageConfigured()) {
    return NextResponse.json(
      {
        error: "Cloudflare R2 / S3 object storage is not configured on this environment.",
        configured: false,
      },
      { status: 503 }
    );
  }

  try {
    const presigned = await createPresignedUpload({
      ownerUserId: ctx.user.id,
      kind: parsed.data.kind,
      filename: parsed.data.filename,
      contentType: parsed.data.contentType,
      sizeBytes: parsed.data.sizeBytes,
    });
    return NextResponse.json(presigned);
  } catch (err) {
    if (err instanceof StorageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to presign upload" },
      { status: 500 }
    );
  }
}
