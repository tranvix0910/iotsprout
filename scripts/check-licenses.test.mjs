import assert from "node:assert/strict";
import { test } from "node:test";
import { findViolations } from "./check-licenses.mjs";

const pkg = (name) => ({ name, versions: ["1.0.0"] });

test("flags GPL, AGPL, LGPL and SSPL", () => {
  const found = findViolations({
    MIT: [pkg("ok")],
    "GPL-3.0": [pkg("a")],
    "AGPL-3.0-only": [pkg("b")],
    "LGPL-2.1": [pkg("c")],
    "SSPL-1.0": [pkg("d")],
  });
  assert.deepEqual(
    found.map((v) => v.split("@")[0]),
    ["a", "b", "c", "d"],
  );
});

test("skips listed exceptions", () => {
  assert.deepEqual(
    findViolations({ "LGPL-3.0-or-later": [pkg("@img/sharp-libvips-linux-x64")] }),
    [],
  );
});

test("passes permissive licenses", () => {
  assert.deepEqual(
    findViolations({ MIT: [pkg("x")], "Apache-2.0": [pkg("y")], ISC: [pkg("z")] }),
    [],
  );
});
