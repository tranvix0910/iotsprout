/**
 * Writes (GEN_CONTENT=1) or checks the project and check files of the "Car-like steering"
 * course from carCourse.ts, so the lessons stay in step with the /robotics starters. After
 * changing a sketch, run with GEN_CONTENT=1, then scripts/build-content.mjs for the firmware.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { carCourse } from "./carCourse";

const ROOT = join(__dirname, "../../../../../content/courses/car-like-steering");
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";

describe("car-like steering course files", () => {
  for (const lesson of carCourse()) {
    const dir = join(ROOT, lesson.slug);
    const files: Record<string, unknown> = {
      "start.json": lesson.start,
      "solution.json": lesson.solution,
      "checkpoints.json": lesson.checkpoints,
      ...Object.fromEntries(
        Object.entries(lesson.steps ?? {}).map(([n, cp]) => [`steps/${n}.json`, cp]),
      ),
      ...Object.fromEntries(
        Object.entries(lesson.variants).map(([name, v]) => [
          `variants/${name}.json`,
          { warnings: [], ...v },
        ]),
      ),
    };
    it(`${lesson.slug} matches carCourse.ts`, () => {
      for (const [name, value] of Object.entries(files)) {
        const path = join(dir, name);
        if (process.env.GEN_CONTENT) {
          mkdirSync(join(path, ".."), { recursive: true });
          writeFileSync(path, json(value));
          // Then: npx prettier --write content/courses/car-like-steering
        }
        expect(existsSync(path), `${path} is missing: run with GEN_CONTENT=1`).toBe(true);
        // Compared as data: Prettier may reflow the files.
        expect(
          JSON.parse(readFileSync(path, "utf8")),
          `${name} is stale: run with GEN_CONTENT=1`,
        ).toEqual(JSON.parse(json(value)));
      }
    });
  }
});
