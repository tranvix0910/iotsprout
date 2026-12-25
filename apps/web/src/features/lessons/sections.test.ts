import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { catalog } from "./catalog";
import { courseSections } from "./sections";

it("lists every course once, circuits first, each with a picture", () => {
  const sections = courseSections();
  const slugs = sections.flatMap((s) => s.courses.map((c) => c.course.slug));
  expect(slugs[0]).toBe("arduino-basics");
  expect([...slugs].sort()).toEqual(catalog().map((c) => c.course.slug));
  // Take a missing one with scripts/course-pictures.mjs.
  expect(slugs.filter((s) => !existsSync(`public/pictures/courses/${s}.webp`))).toEqual([]);
});
