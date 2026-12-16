import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "./db";
import { gate, SESSION_COOKIES } from "./features/platform/gate";

/**
 * Admin and teacher pages answer 401-style redirects and real 403s before anything streams.
 * The pages and every API route check the role again themselves; this only sets the status.
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const token = SESSION_COOKIES.map((n) => request.cookies.get(n)?.value).find(Boolean);
  const decision = await gate(getDb(), path, token);
  if (decision === "signin") {
    const url = new URL("/signin", request.url);
    url.searchParams.set("callbackUrl", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if (decision === "forbidden")
    return NextResponse.rewrite(new URL("/forbidden", request.url), { status: 403 });
  return NextResponse.next();
}

export const config = { matcher: ["/admin", "/admin/:path*", "/teach", "/teach/:path*"] };
