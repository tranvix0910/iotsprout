import { describe, expect, it } from "vitest";
import { NAVIGATION_ROBOTS, robotMass, robotSpec } from "./index";

describe("navigation robots (A4–A7, W8)", () => {
  it("all parse, and every motor links to the L298N", () => {
    for (const [name, make] of Object.entries(NAVIGATION_ROBOTS)) {
      const r = robotSpec.parse(make());
      const drives = r.joints.filter((j) => j.drive?.input?.startsWith("l298n1:"));
      expect(drives.length, name).toBeGreaterThanOrEqual(2);
    }
  });

  it("the micromouse fits an 18 cm cell with room to turn", () => {
    const r = robotSpec.parse(NAVIGATION_ROBOTS.micromouse());
    // Wheels 91 mm apart outside to outside about 100 mm: a spin sweeps a circle well inside
    // the 168 mm between 12 mm walls.
    const wheels = r.joints.filter((j) => j.drive).map((j) => Math.abs(j.anchor[2]));
    expect(Math.max(...wheels) * 2).toBeLessThan(0.1);
    expect(robotMass(r).mass).toBeLessThan(0.2);
  });

  it("the rocker-bogie has six driven wheels, four steering servos and a differential", () => {
    const r = robotSpec.parse(NAVIGATION_ROBOTS.rockerBogie());
    const wheels = r.joints.filter((j) => j.drive?.input?.startsWith("l298n1:"));
    const servos = r.joints.filter((j) => j.drive?.input?.startsWith("servo"));
    expect(wheels).toHaveLength(6);
    expect(servos).toHaveLength(4);
    expect(r.differential).toEqual({ left: "rockerL", right: "rockerR" });
  });

  it("refuses a differential on a driven or missing joint", () => {
    const base = NAVIGATION_ROBOTS.rockerBogie();
    const wheel = robotSpec.parse(base).joints.find((j) => j.drive)!.id;
    const bad = robotSpec.safeParse({ ...base, differential: { left: wheel, right: "ghost" } });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path.join("."))).toEqual(
      expect.arrayContaining(["differential.left", "differential.right"]),
    );
  });
});
