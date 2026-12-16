import assert from "node:assert/strict";
import { test } from "node:test";
import { findViolations } from "./check-licenses.mjs";

const pkg = (name) => ({ name, versions: ["1.0.0"] });
const names = (found) => found.map((v) => v.split("@")[0]);

test("flags GPL, AGPL, LGPL and SSPL", () => {
  const found = findViolations({
    MIT: [pkg("ok")],
    "GPL-3.0": [pkg("a")],
    "AGPL-3.0-only": [pkg("b")],
    "LGPL-2.1": [pkg("c")],
    "SSPL-1.0": [pkg("d")],
  });
  assert.deepEqual(names(found), ["a", "b", "c", "d"]);
});

test("flags licenses that are not on the list, including unknown ones", () => {
  const found = findViolations({
    "EUPL-1.2": [pkg("a")],
    UNKNOWN: [pkg("b")],
    "MPL-2.0": [pkg("c")],
    "CC-BY-4.0": [pkg("d")],
  });
  assert.deepEqual(names(found), ["a", "b", "c", "d"]);
});

test("skips listed exceptions, by package name", () => {
  assert.deepEqual(
    findViolations({
      "LGPL-3.0-or-later": [pkg("@img/sharp-libvips-linux-x64")],
      "MPL-2.0": [pkg("lightningcss"), pkg("lightningcss-linux-x64-gnu")],
      "CC-BY-4.0": [pkg("caniuse-lite")],
      "FSL-1.1-Apache-2.0": [pkg("sentry")],
    }),
    [],
  );
  // An exception covers its own package, not others that share a prefix.
  assert.deepEqual(names(findViolations({ "MPL-2.0": [pkg("lightningcssx")] })), ["lightningcssx"]);
});

test("passes permissive licenses and OR expressions with a permissive side", () => {
  assert.deepEqual(
    findViolations({
      MIT: [pkg("x")],
      "Apache-2.0": [pkg("y")],
      ISC: [pkg("z")],
      "BlueOak-1.0.0": [pkg("minimatch")],
      "(MPL-2.0 OR Apache-2.0)": [pkg("dompurify")],
    }),
    [],
  );
  assert.deepEqual(names(findViolations({ "(GPL-2.0 OR MPL-2.0)": [pkg("a")] })), ["a"]);
});
