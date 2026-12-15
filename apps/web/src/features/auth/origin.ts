/** `url` with its origin replaced by the one the visitor used (proxy headers, then Host). */
export function withHostOrigin(url: string, headers: Headers): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) return url;
  const u = new URL(url);
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || u.protocol.slice(0, -1);
  try {
    return new URL(u.pathname + u.search, `${proto}://${host}`).toString();
  } catch {
    return url; // malformed Host header: keep the server's own URL
  }
}
