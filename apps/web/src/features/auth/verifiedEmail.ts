/**
 * OAuth sign-ins are trusted only with an address the provider has verified. Without this, an
 * account created on GitHub or Google with someone else's unconfirmed address would take that
 * address here: it would become an admin when the address is in ADMIN_EMAILS, and the real
 * owner's email-link sign-ins would land in the attacker's account.
 */

/** One entry of GitHub's GET /user/emails. */
export interface GithubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

/**
 * The address to use for a GitHub account: the public profile address when it is verified,
 * then the verified primary address, then any verified one. Null when none is verified.
 */
export function pickGithubEmail(
  publicEmail: string | null | undefined,
  emails: unknown,
): string | null {
  const list = Array.isArray(emails)
    ? (emails as GithubEmail[]).filter(
        (e) => e && typeof e.email === "string" && e.verified === true,
      )
    : [];
  if (publicEmail) {
    const own = list.find((e) => e.email.toLowerCase() === publicEmail.toLowerCase());
    if (own) return own.email;
  }
  return (list.find((e) => e.primary) ?? list[0])?.email ?? null;
}

/** Whether a provider's profile vouches for its address (see the signIn callback). */
export function oauthEmailVerified(profile: Record<string, unknown> | undefined): boolean {
  if (!profile || typeof profile.email !== "string" || !profile.email) return false;
  // Google sends email_verified; our GitHub userinfo request sets it (githubUserinfo below).
  return profile.email_verified === true;
}

type Fetch = typeof fetch;

/**
 * GitHub's userinfo step, replacing Auth.js's, which falls back to the first address of the
 * account whether or not it is verified. Sets `email` to a verified address (or null) and
 * `email_verified` accordingly.
 */
export function githubUserinfo(fetchImpl: Fetch = fetch, apiBaseUrl = "https://api.github.com") {
  return {
    url: `${apiBaseUrl}/user`,
    async request({ tokens }: { tokens: { access_token?: string } }) {
      const headers = { Authorization: `Bearer ${tokens.access_token}`, "User-Agent": "authjs" };
      const profile = (await fetchImpl(`${apiBaseUrl}/user`, { headers }).then((r) =>
        r.json(),
      )) as Record<string, unknown>;
      const res = await fetchImpl(`${apiBaseUrl}/user/emails`, { headers });
      const email = pickGithubEmail(
        typeof profile.email === "string" ? profile.email : null,
        res.ok ? await res.json() : [],
      );
      return { ...profile, email, email_verified: email !== null };
    },
  };
}
