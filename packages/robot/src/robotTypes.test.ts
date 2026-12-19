import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MECH_PARTS } from "./catalog";
import { ROBOT_COURSES, ROBOT_GROUPS, ROBOT_TYPES, robotLevel } from "./robotTypes";

const plan = readFileSync(new URL("../../../docs/ROBOTICS-PLAN.md", import.meta.url), "utf8");
const section3 = plan.split("## 3. Catalog")[1]!.split("## 4. Tools")[0]!;
const planIds = [...section3.matchAll(/^\|\s*([WALRDSX]\d+)\s*\|/gm)].map((m) => m[1]);

describe("robot types", () => {
  it("lists every robot type of plan section 3, in order, once", () => {
    expect(ROBOT_TYPES.map((r) => r.id)).toEqual(planIds);
    expect(planIds).toHaveLength(72);
  });

  it("has unique URL slugs and a known group for each type", () => {
    const slugs = ROBOT_TYPES.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const r of ROBOT_TYPES) {
      expect(r.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(r.group in ROBOT_GROUPS).toBe(true);
      expect(r.id.startsWith(r.group)).toBe(true);
      expect(r.summary.length).toBeGreaterThan(30);
      expect(r.starter).not.toBe("");
    }
  });

  it("uses only parts from the mechanical catalog", () => {
    for (const r of ROBOT_TYPES)
      for (const p of r.parts) expect(MECH_PARTS[p], `${r.id}: ${p}`).toBeDefined();
  });

  it("links types and courses both ways", () => {
    const slugs = new Set(ROBOT_COURSES.map((c) => c.slug));
    for (const r of ROBOT_TYPES) for (const c of r.courses) expect(slugs.has(c)).toBe(true);
    for (const c of ROBOT_COURSES)
      for (const id of c.robots)
        expect(ROBOT_TYPES.find((r) => r.id === id)!.courses).toContain(c.slug);
  });

  it("orders the courses from beginner to advanced, with the theory courses in the path", () => {
    const rank = { beginner: 0, intermediate: 1, advanced: 2 };
    const ranks = ROBOT_COURSES.map((c) => rank[robotLevel(c.wave)]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(ROBOT_COURSES[0]!.slug).toBe("robotics-fundamentals");
    for (const slug of [
      "drone-and-aircraft-fundamentals",
      "marine-fundamentals",
      "simulation-to-real-hardware",
    ])
      expect(ROBOT_COURSES.find((c) => c.slug === slug)?.theory).toBe(true);
    // Each theory course comes before the robot courses it supports.
    const at = (slug: string) => ROBOT_COURSES.findIndex((c) => c.slug === slug);
    expect(at("drone-and-aircraft-fundamentals")).toBeLessThan(at("drones-first-flights"));
    expect(at("marine-fundamentals")).toBeLessThan(at("boats-and-underwater"));
  });

  it("maps waves to levels", () => {
    expect(robotLevel("B")).toBe("beginner");
    expect(robotLevel("C")).toBe("intermediate");
    expect(robotLevel("D")).toBe("intermediate");
    expect(robotLevel("E")).toBe("advanced");
    expect(robotLevel("F")).toBe("advanced");
  });
});
