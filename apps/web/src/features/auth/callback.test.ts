import { describe, expect, it } from "vitest";
import { safeCallback, signInError } from "./callback";

describe("safeCallback", () => {
  it("keeps same-site paths and replaces anything else", () => {
    expect(safeCallback("/playground?project=1")).toBe("/playground?project=1");
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r\\evil.example",
      "",
      null,
      3,
    ])
      expect(safeCallback(bad)).toBe("/projects");
  });
});

describe("signInError", () => {
  it("explains known errors and falls back for unknown ones", () => {
    expect(signInError(undefined)).toBeUndefined();
    expect(signInError("Verification")).toMatch(/expired/);
    expect(signInError("Weird")).toBe("Sign-in failed. Try again.");
  });
});

describe("withHostOrigin", () => {
  it("uses the forwarded host and protocol, then the Host header", async () => {
    const { withHostOrigin } = await import("./origin");
    const url = "http://localhost:3000/api/auth/callback/email?token=1";
    expect(withHostOrigin(url, new Headers({ host: "127.0.0.1:3000" }))).toBe(
      "http://127.0.0.1:3000/api/auth/callback/email?token=1",
    );
    expect(
      withHostOrigin(
        url,
        new Headers({
          host: "a",
          "x-forwarded-host": "iotsprout.dev",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe("https://iotsprout.dev/api/auth/callback/email?token=1");
    expect(withHostOrigin(url, new Headers())).toBe(url);
  });
});
