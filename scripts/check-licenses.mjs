#!/usr/bin/env node
// Fails when a production dependency uses a copyleft license (GPL, AGPL, LGPL, SSPL).
import { execFileSync } from "node:child_process";

const COPYLEFT = /\b(A|L)?GPL\b|\bSSPL\b/i;

// Reviewed exceptions. Each needs a reason a reader can check.
export const EXCEPTIONS = {
  // libvips, loaded as a shared library by sharp (Next.js image optimizer). LGPL allows
  // this use; we do not modify or statically link it.
  "@img/sharp-libvips-": "LGPL-3.0, dynamically loaded by sharp",
};

const excepted = (name) => Object.keys(EXCEPTIONS).some((prefix) => name.startsWith(prefix));

/** @param {Record<string, {name: string, versions: string[]}[]>} byLicense */
export function findViolations(byLicense) {
  return Object.entries(byLicense)
    .filter(([license]) => COPYLEFT.test(license))
    .flatMap(([license, pkgs]) =>
      pkgs
        .filter((p) => !excepted(p.name))
        .map((p) => `${p.name}@${p.versions.join(",")} (${license})`),
    );
}

if (import.meta.main) {
  const out = execFileSync("pnpm", ["licenses", "list", "--prod", "--json"], { encoding: "utf8" });
  const violations = findViolations(JSON.parse(out));
  if (violations.length) {
    console.error("Copyleft licenses in production dependencies:\n  " + violations.join("\n  "));
    process.exit(1);
  }
  console.log("License check passed.");
}
