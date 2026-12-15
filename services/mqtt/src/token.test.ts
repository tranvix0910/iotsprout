import { describe, expect, it } from "vitest";
import { allowedTopic } from "./acl.ts";
import { signToken, verifyToken } from "./token.ts";

const SECRET = "s".repeat(32);
const exp = Math.floor(Date.now() / 1000) + 60;

describe("verifyToken", () => {
  it("returns the subject of a valid token", () => {
    expect(verifyToken(signToken({ sub: "alice", exp }, SECRET), SECRET)).toBe("alice");
  });

  it("rejects a token signed with another secret", () => {
    expect(verifyToken(signToken({ sub: "alice", exp }, "x".repeat(32)), SECRET)).toBeNull();
  });

  it("rejects an expired token", () => {
    const token = signToken({ sub: "alice", exp: 1000 }, SECRET);
    expect(verifyToken(token, SECRET)).toBeNull();
  });

  it("rejects a tampered payload", () => {
    const [h, , s] = signToken({ sub: "alice", exp }, SECRET).split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "bob", exp })).toString("base64url");
    expect(verifyToken(`${h}.${forged}.${s}`, SECRET)).toBeNull();
  });

  it.each(["", "a.b", "a.b.c.d", "not a token", "..."])("rejects %j", (t) => {
    expect(verifyToken(t, SECRET)).toBeNull();
  });

  it.each(["a/b", "+", "#", "", "x".repeat(65)])("rejects subject %j", (sub) => {
    expect(verifyToken(signToken({ sub, exp }, SECRET), SECRET)).toBeNull();
  });

  it("rejects a token without exp", () => {
    const token = signToken({ sub: "alice" } as never, SECRET);
    expect(verifyToken(token, SECRET)).toBeNull();
  });
});

describe("allowedTopic", () => {
  it.each([
    ["u/alice/led", true],
    ["u/alice/#", true],
    ["u/alice/+/temp", true],
    ["u/alice/", false],
    ["u/alice", false],
    ["u/alicex/led", false],
    ["u/bob/led", false],
    ["u/+/led", false],
    ["#", false],
    ["$SYS/#", false],
  ])("%s → %s", (topic, ok) => {
    expect(allowedTopic("alice", topic)).toBe(ok);
  });
});
