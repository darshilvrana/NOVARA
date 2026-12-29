import { NextResponse } from "next/server";
import { clearSessionCookie, getAuthContext, revokeSessionByIdAsync } from "@/lib/account/auth";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (ctx) {
    await revokeSessionByIdAsync(ctx.user.id, ctx.session.id);
  }
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
