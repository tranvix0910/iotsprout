import { PassThrough } from "node:stream";
import { expect, it } from "vitest";
import { readAll } from "./servers.ts";

it("readAll returns every buffered chunk from one read()", () => {
  const s = readAll(new PassThrough());
  s.write("ab");
  s.write("cd");
  s.write("e");
  expect(s.read()?.toString()).toBe("abcde");
  expect(s.read()).toBeNull();
});
