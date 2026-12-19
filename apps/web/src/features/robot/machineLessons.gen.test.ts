/**
 * Writes the arm, machine and conveyor lesson projects and checkpoints (machineLessons.ts) to
 * content/courses. Skipped in normal test runs; run it after changing a starter project or a
 * lesson edit, then rebuild the firmware:
 *
 *   WRITE_LESSONS=1 pnpm exec vitest run src/features/robot/machineLessons.gen.test.ts
 *   node ../../scripts/build-content.mjs <compiler URL>
 *
 * Without WRITE_LESSONS it checks the files on disk are what the generator would write.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { lessonFiles } from "./machineLessons";

const ROOT = new URL("../../../../../content/courses/", import.meta.url).pathname;

it("the machine lesson projects on disk match their generator", () => {
  for (const f of lessonFiles()) {
    const path = join(ROOT, f.path);
    const text = `${JSON.stringify(f.body, null, 2)}\n`;
    if (process.env.WRITE_LESSONS) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    } else {
      expect(existsSync(path), f.path).toBe(true);
      expect(JSON.parse(readFileSync(path, "utf8")), f.path).toEqual(JSON.parse(text));
    }
  }
});
