import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CONTENT_ROOT, loadCatalog, lessonFacts } from "./catalog";

const tmp: string[] = [];
/** A copy of the real content with one file changed. */
function broken(file: string, change: (text: string) => string) {
  const dir = mkdtempSync(join(tmpdir(), "iotsprout-content-"));
  tmp.push(dir);
  cpSync(CONTENT_ROOT, dir, { recursive: true });
  const path = join(dir, file);
  writeFileSync(path, change(readFileSync(path, "utf8")));
  return dir;
}
afterEach(() => tmp.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("course catalog", () => {
  it("reads every course with its lessons, steps and hints", () => {
    const basics = loadCatalog().find((c) => c.course.slug === "arduino-basics");
    expect(basics?.course.slug).toBe("arduino-basics");
    expect(basics?.lessons).toHaveLength(10);
    expect(basics?.durationMinutes).toBeGreaterThan(0);
    for (const l of basics!.lessons)
      for (const s of l.steps) {
        expect(s.hint, `${l.id} step ${s.number}`).toBeTruthy();
        expect(s.body).not.toMatch(/\*\*Hint/);
      }
    expect(lessonFacts().get("arduino-basics/01-blink")?.steps).toBe(3);
  });

  // The pages read the catalog while prerendering, so each of these fails `next build`.
  it.each([
    [
      "bad frontmatter",
      "arduino-basics/01-blink/lesson.md",
      (t: string) => t.replace("order: 1", "order: one"),
    ],
    [
      "unknown section",
      "arduino-basics/01-blink/lesson.md",
      (t: string) => t.replace("## Quiz", "## Extras"),
    ],
    ["invalid project", "arduino-basics/01-blink/start.json", () => '{"version": 9}'],
    ["not JSON", "arduino-basics/course.json", () => "{"],
    [
      "missing lesson",
      "arduino-basics/course.json",
      (t: string) => t.replace('"01-blink"', '"01-missing"'),
    ],
  ])("throws on a broken file: %s", (_name, file, change) => {
    expect(() => loadCatalog(broken(file, change))).toThrow();
  });
});
