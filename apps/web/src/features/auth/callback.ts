const BASE = "http://callback.invalid";

/** Only same-site paths are allowed after sign-in, so the link cannot send users elsewhere. */
export function safeCallback(value: unknown): string {
  const s = typeof value === "string" ? value : "";
  // Browsers drop tabs and newlines in URLs ("/\t/evil" becomes "//evil"), so parse it the
  // same way and return the normalized path.
  if (!/^\/(?![/\\])/.test(s)) return "/projects";
  const u = new URL(s, BASE);
  const path = u.pathname + u.search + u.hash;
  return u.origin === BASE && /^\/(?![/\\])/.test(path) ? path : "/projects";
}
/** Messages for the `error` query parameter Auth.js sends back to the sign-in page. */
export function signInError(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const messages: Record<string, string> = {
    Verification: "That sign-in link has expired or was already used. Ask for a new one.",
    AccessDenied: "Sign-in was refused.",
    OAuthAccountNotLinked:
      "That email address already signed in another way. Use the method you used first.",
    EmailSignin: "We could not send the sign-in link. Check the address, or try again later.",
    TooManyLinks: "Too many sign-in links for that address. Wait 10 minutes and try again.",
    Configuration: "Sign-in is not set up correctly on this server.",
  };
  return messages[code] ?? "Sign-in failed. Try again.";
}
