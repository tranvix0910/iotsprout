import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { pickTransport } from "./mail";
import { authStatus } from "./providers";

describe("authStatus", () => {
  it("is off with an empty environment and names what is missing", () => {
    const s = authStatus({}, false);
    expect(s.enabled).toBe(false);
    expect(s.missing).toEqual(["AUTH_SECRET", "DATABASE_URL"]);
    expect(s.providers.map((p) => [p.id, p.configured, p.missing])).toEqual([
      ["github", false, ["AUTH_GITHUB_ID", "AUTH_GITHUB_SECRET"]],
      ["google", false, ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"]],
      ["email", false, ["EMAIL_SERVER"]],
    ]);
  });

  it("turns on each provider whose variables are set", () => {
    const env = { AUTH_SECRET: "s", DATABASE_URL: "postgres://x", AUTH_GITHUB_ID: "i" };
    expect(authStatus(env, false).enabled).toBe(false);
    const s = authStatus({ ...env, AUTH_GITHUB_SECRET: "x" }, false);
    expect(s.enabled).toBe(true);
    expect(s.providers.filter((p) => p.configured).map((p) => p.id)).toEqual(["github"]);
    expect(authStatus({ AUTH_SECRET: "s", DATABASE_URL: "d" }, true).enabled).toBe(true);
  });
});

describe("pickTransport", () => {
  it("uses SMTP when EMAIL_SERVER is set, the log outside production, else nothing", () => {
    expect(pickTransport({ EMAIL_SERVER: "smtp://h", NODE_ENV: "production" })?.kind).toBe("smtp");
    expect(pickTransport({ NODE_ENV: "development" })?.kind).toBe("log");
    expect(pickTransport({ NODE_ENV: "test" })?.kind).toBe("log");
    expect(pickTransport({ NODE_ENV: "production" })).toBeUndefined();
  });

  it("logs the link and appends it to the outbox file", async () => {
    const outbox = join(await mkdtemp(join(tmpdir(), "outbox-")), "mail.jsonl");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await pickTransport({ NODE_ENV: "test", AUTH_EMAIL_OUTBOX: outbox })!.send({
      to: "a@example.com",
      url: "http://localhost/cb?token=1",
    });
    expect(info).toHaveBeenCalledWith(expect.stringContaining("http://localhost/cb?token=1"));
    info.mockRestore();
    expect(JSON.parse(await readFile(outbox, "utf8"))).toEqual({
      to: "a@example.com",
      url: "http://localhost/cb?token=1",
    });
  });
});
