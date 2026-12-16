import { describe, expect, it } from "vitest";
import { githubUserinfo, oauthEmailVerified, pickGithubEmail } from "./verifiedEmail";

const e = (email: string, primary: boolean, verified: boolean) => ({ email, primary, verified });

describe("pickGithubEmail", () => {
  it("never picks an unverified address", () => {
    expect(pickGithubEmail(null, [e("admin@example.com", true, false)])).toBeNull();
    expect(pickGithubEmail("admin@example.com", [e("admin@example.com", true, false)])).toBeNull();
    expect(pickGithubEmail(null, "not a list")).toBeNull();
  });

  it("prefers the verified public address, then the verified primary, then any verified", () => {
    const list = [e("a@x.io", false, true), e("b@x.io", true, true), e("c@x.io", false, false)];
    expect(pickGithubEmail("A@x.io", list)).toBe("a@x.io");
    expect(pickGithubEmail(null, list)).toBe("b@x.io");
    expect(pickGithubEmail("c@x.io", list)).toBe("b@x.io");
    expect(pickGithubEmail(null, [e("p@x.io", true, false), e("v@x.io", false, true)])).toBe(
      "v@x.io",
    );
  });
});

describe("oauthEmailVerified", () => {
  it("accepts only a profile that says its address is verified", () => {
    expect(oauthEmailVerified({ email: "a@x.io", email_verified: true })).toBe(true);
    expect(oauthEmailVerified({ email: "a@x.io", email_verified: false })).toBe(false);
    expect(oauthEmailVerified({ email: "a@x.io" })).toBe(false);
    expect(oauthEmailVerified({ email: null, email_verified: true })).toBe(false);
    expect(oauthEmailVerified(undefined)).toBe(false);
  });
});

describe("githubUserinfo", () => {
  const fake =
    (user: object, emails: unknown, emailsOk = true): typeof fetch =>
    async (url) =>
      String(url).endsWith("/user/emails")
        ? new Response(JSON.stringify(emails), { status: emailsOk ? 200 : 403 })
        : new Response(JSON.stringify(user));

  it("replaces an unverified address with a verified one and marks it", async () => {
    const info = githubUserinfo(
      fake({ id: 1, email: null }, [e("victim@x.io", true, false), e("me@x.io", false, true)]),
    );
    const p = await info.request({ tokens: { access_token: "t" } });
    expect(p).toMatchObject({ id: 1, email: "me@x.io", email_verified: true });
    expect(oauthEmailVerified(p)).toBe(true);
  });

  it("leaves no address when GitHub has none verified, so sign-in is refused", async () => {
    const info = githubUserinfo(fake({ id: 1, email: null }, [e("victim@x.io", true, false)]));
    const p = await info.request({ tokens: { access_token: "t" } });
    expect(p).toMatchObject({ email: null, email_verified: false });
    expect(oauthEmailVerified(p)).toBe(false);
    const denied = githubUserinfo(fake({ id: 1, email: "pub@x.io" }, [], false));
    expect(oauthEmailVerified(await denied.request({ tokens: {} }))).toBe(false);
  });
});
