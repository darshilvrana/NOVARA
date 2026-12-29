import { NextResponse } from "next/server";

/**
 * CSRF protection for cookie-authenticated Next.js route handlers.
 * Allows requests without an Origin header (SSR/CLI) or matching host/allowlisted Origin.
 */
export function verifySameOriginRequest(request: Request): NextResponse | null {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return null;
  }

  const origin = request.headers.get("origin");
  if (!origin) return null;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = (
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      ""
    ).toLowerCase();

    if (requestHost && originHost === requestHost) {
      return null;
    }

    const extra = (process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, "").toLowerCase())
      .filter(Boolean);
    if (extra.includes(origin.replace(/\/+$/, "").toLowerCase())) {
      return null;
    }

    return NextResponse.json(
      { error: "Cross-origin state-changing request rejected." },
      { status: 403 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid Origin header." }, { status: 403 });
  }
}
