#!/usr/bin/env node
// Fails when a production dependency's license is not on the permissive list (README, "License
// rules") and has no reviewed exception below. Unknown and new licenses fail too.
import { execFileSync } from "node:child_process";

export const ALLOWED = new Set([
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "ISC",
  // Permissive (MIT-like); used by glob, minimatch, lru-cache and other build tools.
  "BlueOak-1.0.0",
]);

// Reviewed exceptions by package-name prefix. Each needs a reason a reader can check
// (docs/LICENSING.md).
export const EXCEPTIONS = {
  // libvips, loaded as a shared library by sharp (Next.js image optimizer). LGPL allows
  // this use; we do not modify or statically link it.
  "@img/sharp-libvips-": "LGPL-3.0, dynamically loaded by sharp",
  // Browser support data; CC-BY-4.0 asks for credit, given on the notices page.
  "caniuse-lite": "CC-BY-4.0, credited in the third-party notices",
  // Tailwind's CSS compiler, build time only; MPL-2.0 is file-level copyleft, not modified.
  lightningcss: "MPL-2.0, build time, unmodified",
  // Sentry CLI via @sentry/nextjs, build time; FSL allows any use but a competing product.
  sentry: "FSL-1.1-Apache-2.0, build time, IoTSprout does not compete with Sentry",
};

// An "A OR B" expression passes when one side is allowed (e.g. dompurify, MPL-2.0 OR Apache-2.0).
const allowed = (license) =>
  license
    .replace(/^\(|\)$/g, "")
    .split(/\s+OR\s+/)
    .some((id) => ALLOWED.has(id.trim()));

const excepted = (name) =>
  Object.keys(EXCEPTIONS).some((prefix) =>
    prefix.endsWith("-") || prefix.endsWith("/")
      ? name.startsWith(prefix)
      : name === prefix || name.startsWith(prefix + "-"),
  );

/** @param {Record<string, {name: string, versions: string[]}[]>} byLicense */
export function findViolations(byLicense) {
  return Object.entries(byLicense)
    .filter(([license]) => !allowed(license))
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
    console.error(
      "Production dependencies with a license outside the allowed list " +
        "(add a reviewed exception in scripts/check-licenses.mjs and docs/LICENSING.md):\n  " +
        violations.join("\n  "),
    );
    process.exit(1);
  }
  console.log("License check passed.");
}
