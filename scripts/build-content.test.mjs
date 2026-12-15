import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { codeHash, codeOf, projectFiles } from "./build-content.mjs";

test("codeHash is sha256 hex of the code", () => {
  assert.equal(codeHash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("codeOf reads plain projects and variants", () => {
  assert.equal(codeOf({ code: "a" }), "a");
  assert.equal(codeOf({ about: "x", project: { code: "b" } }), "b");
});

test("projectFiles finds start, solution and variants of every lesson", () => {
  const root = mkdtempSync(join(tmpdir(), "content-"));
  mkdirSync(join(root, "c/01-a/variants"), { recursive: true });
  for (const f of ["c/01-a/start.json", "c/01-a/solution.json", "c/01-a/variants/x.json"])
    writeFileSync(join(root, f), "{}");
  writeFileSync(join(root, "c/course.json"), "{}");
  assert.deepEqual(
    projectFiles(root).map((f) => f.slice(root.length + 1)),
    ["c/01-a/start.json", "c/01-a/solution.json", "c/01-a/variants/x.json"],
  );
});
