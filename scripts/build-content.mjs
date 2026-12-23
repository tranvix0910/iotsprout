#!/usr/bin/env node
// Compiles the code of every lesson project under content/courses through the compiler service
// and writes <name>.hex plus <name>.sha256 (sha256 of the code) next to each project file, so
// tests and CI can grade lessons without a compiler.
// Start the compiler first, then: node scripts/build-content.mjs [URL] [--force]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COURSES = new URL("../content/courses/", import.meta.url).pathname;

export const codeHash = (code) => createHash("sha256").update(code, "utf8").digest("hex");

/** Every file that holds a project: start.json, solution.json and variants/*.json. */
export function projectFiles(root = COURSES) {
  const files = [];
  for (const course of readdirSync(root, { withFileTypes: true })) {
    if (!course.isDirectory()) continue;
    for (const lesson of readdirSync(join(root, course.name), { withFileTypes: true })) {
      if (!lesson.isDirectory()) continue;
      const dir = join(root, course.name, lesson.name);
      for (const name of ["start.json", "solution.json"])
        if (existsSync(join(dir, name))) files.push(join(dir, name));
      const variants = join(dir, "variants");
      if (existsSync(variants))
        for (const v of readdirSync(variants).sort())
          if (v.endsWith(".json")) files.push(join(variants, v));
    }
  }
  return files;
}

/** The sketch in a project file (variants wrap the project in { project }). */
export const codeOf = (json) => (json.project ?? json).code;

/** The arduino-cli board a project compiles for: its board part's, the Uno by default. */
const FQBN = {
  "arduino-mega": "arduino:avr:mega",
  "arduino-nano": "arduino:avr:nano",
};
export const fqbnOf = (json) => FQBN[(json.project ?? json).board] ?? "arduino:avr:uno";

async function compile(url, code, board = "arduino:avr:uno") {
  const res = await fetch(`${url}/compile`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, board }),
  });
  if (!res.ok) throw new Error(`compiler returned HTTP ${res.status}`);
  return res.json();
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const url = args.find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:8010";
  let built = 0;
  for (const file of projectFiles()) {
    const json = JSON.parse(readFileSync(file, "utf8"));
    const code = codeOf(json);
    const base = file.replace(/\.json$/, "");
    const hash = codeHash(code);
    const fresh =
      existsSync(`${base}.hex`) &&
      existsSync(`${base}.sha256`) &&
      readFileSync(`${base}.sha256`, "utf8").trim() === hash;
    if (fresh && !force) continue;
    const out = await compile(url, code, fqbnOf(json));
    if (!out.ok) {
      console.error(`FAILED ${file.slice(COURSES.length)}\n${out.log}`);
      process.exit(1);
    }
    writeFileSync(`${base}.hex`, out.hex);
    writeFileSync(`${base}.sha256`, `${hash}\n`);
    console.log(`built ${base.slice(COURSES.length)}.hex`);
    built++;
  }
  console.log(`${built} built, the rest were up to date.`);
}
