import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "./db";
import { lookup } from "./features/certificates/handlers";
import { isLegalSlug } from "./features/legal/legal";
import { findCourse } from "./features/lessons/catalog";
import { gate, SESSION_COOKIES } from "./features/platform/gate";
import { profileVisible } from "./features/profile/profile";

/**
 * Whether a course, lesson or legal URL names something that exists. Those pages stream, so a
 * notFound() inside them would arrive after the 200 status; unknown ones get their 404 here.
 * Only the content index is consulted (read once per process), never a lesson body.
 */
export function knownContentPath(path: string): boolean {
  const [section, a = "", b] = path.split("/").slice(1);
  if (section === "legal") return isLegalSlug(a) && b === undefined;
  const course = findCourse(a);
  if (!course) return false;
  return b === undefined || b === "opengraph-image" || course.lessons.some((l) => l.slug === b);
}

/**
 * Admin and teacher pages answer sign-in redirects and real 403s before anything streams, and
 * hidden profiles, unknown certificates and unknown course, lesson and legal pages a real 404.
 * The pages and every API route check the role again themselves; this only sets the status.
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/courses/") || path.startsWith("/legal/")) {
    if (!knownContentPath(path)) return NextResponse.rewrite(new URL("/missing", request.url));
    return NextResponse.next();
  }
  // Profile pages stream, so the 404 for a private or missing profile is set here.
  if (path.startsWith("/u/")) {
    const db = getDb();
    const handle = path.slice(3).toLowerCase(); // valid handles need no decoding
    if (!db || !(await profileVisible(db, handle)))
      return NextResponse.rewrite(new URL("/u-not-found", request.url));
    return NextResponse.next();
  }
  // Certificate pages stream too; an ID that was never issued gets its 404 here.
  if (path.startsWith("/certificates/")) {
    const id = path.slice("/certificates/".length);
    if (!(await lookup(getDb(), id))) return NextResponse.rewrite(new URL("/missing", request.url));
    return NextResponse.next();
  }
  const token = SESSION_COOKIES.map((n) => request.cookies.get(n)?.value).find(Boolean);
  const decision = await gate(getDb(), path, token);
  if (decision === "signin") {
    const url = new URL("/signin", request.url);
    url.searchParams.set("callbackUrl", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if (decision === "forbidden") return NextResponse.rewrite(new URL("/forbidden", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    "/teach",
    "/teach/:path*",
    "/u/:handle",
    "/certificates/:id",
    "/courses/:course",
    "/courses/:course/:lesson",
    "/legal/:slug",
  ],
};
