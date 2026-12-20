/**
 * The drone and aircraft courses' project files (content/courses/drone-basics,
 * multirotor-flight-control, aircraft-and-helicopters) are generated from droneLessons.ts and
 * aircraftLessons.ts, so they never drift from the starters. Run with
 * WRITE_LESSONS=1 to write them (then `node scripts/build-content.mjs` for the .hex files);
 * without it, this test fails if a file on disk differs from what the builders make.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AIRCRAFT_LESSONS } from "./aircraftLessons";
import { DRONE_LESSONS } from "./droneLessons";

const COURSES = new URL("../../../../../content/courses/", import.meta.url).pathname;
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

function files() {
  const out: [string, string][] = [];
  for (const l of [...DRONE_LESSONS(), ...AIRCRAFT_LESSONS()]) {
    const dir = join(COURSES, l.course, l.dir);
    out.push(
      [join(dir, "start.json"), json(l.start)],
      [join(dir, "solution.json"), json(l.solution)],
    );
    out.push([join(dir, "checkpoints.json"), json(l.checkpoints)]);
    for (const [n, cp] of Object.entries(l.steps ?? {}))
      out.push([join(dir, "steps", `${n}.json`), json(cp)]);
    for (const [name, v] of Object.entries(l.variants))
      out.push([
        join(dir, "variants", `${name}.json`),
        json({ warnings: [], reasonIncludes: [], ...v }),
      ]);
  }
  return out;
}

describe("drone lesson files", () => {
  it(process.env.WRITE_LESSONS ? "writes them" : "match the builders", () => {
    for (const [path, text] of files()) {
      if (process.env.WRITE_LESSONS) {
        mkdirSync(join(path, ".."), { recursive: true });
        writeFileSync(path, text);
        continue;
      }
      expect(existsSync(path), path).toBe(true);
      // Prettier reformats JSON (arrays on one line), so compare the data, not the text.
      expect(JSON.parse(readFileSync(path, "utf8")), path).toEqual(JSON.parse(text));
    }
  });
});
