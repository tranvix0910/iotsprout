import type { Project } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import type { Point } from "./geometry";
import { partBox, routeWires } from "./router";

const project = (wires: Project["wires"], extra: Project["parts"] = []): Project => ({
  version: 1,
  board: "arduino-uno",
  parts: [
    { id: "uno", type: "arduino-uno", x: 0, y: 200, rotation: 0, props: {} },
    { id: "drv1", type: "a4988", x: 330, y: -60, rotation: 0, props: {} },
    ...extra,
  ],
  wires,
  code: "",
});
const w = (id: string, a: string, b: string, points: Point[] = []) => {
  const [ap, an] = a.split(":") as [string, string];
  const [bp, bn] = b.split(":") as [string, string];
  return { id, from: { part: ap, pin: an }, to: { part: bp, pin: bn }, color: "green", points };
};

const orthogonal = (path: Point[]) =>
  path.every((p, i) => !i || p[0] === path[i - 1]![0] || p[1] === path[i - 1]![1]);

/** Grid steps of a path, so overlaps between two wires can be counted. */
const steps = (path: Point[]) => {
  const out = new Set<string>();
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i]!, path[i + 1]!];
    const n = Math.round((Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1])) / 10);
    for (let k = 0; k < n; k++) {
      const a = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
      const b = [p[0] + ((q[0] - p[0]) * (k + 1)) / n, p[1] + ((q[1] - p[1]) * (k + 1)) / n];
      out.add([a, b].map(String).sort().join("|"));
    }
  }
  return out;
};

describe("routeWires", () => {
  const pins = [
    "STEP uno:3",
    "DIR uno:4",
    "EN uno:5",
    "VDD uno:5V",
    "VMOT uno:VIN",
    "GND.1 uno:GND.2",
  ];
  const p = project(pins.map((s, i) => w(`w${i}`, `drv1:${s.split(" ")[0]}`, s.split(" ")[1]!)));
  const routes = routeWires(p);

  it("routes every wire pin to pin with only straight segments", () => {
    expect(routes.size).toBe(pins.length);
    for (const path of routes.values()) expect(orthogonal(path)).toBe(true);
  });

  it("goes around a part that sits between the two ends", () => {
    const oled = { id: "oled1", type: "ssd1306", x: 180, y: 60, rotation: 0 as const, props: {} };
    const q = project([w("w1", "drv1:STEP", "uno:3")], [oled]);
    const box = partBox(oled);
    const path = routeWires(q).get("w1")!;
    for (let i = 0; i + 1 < path.length; i++) {
      const [p0, p1] = [path[i]!, path[i + 1]!];
      for (let t = 0; t <= 1; t += 0.05) {
        const [x, y] = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
        expect(x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1).toBe(false);
      }
    }
  });

  it("does not run two wires along the same lane", () => {
    const all = [...routes.values()].map(steps);
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++)
        expect([i, j, [...all[i]!].filter((s) => all[j]!.has(s))]).toEqual([i, j, []]);
  });

  it("keeps a hand-bent wire on its own bend points", () => {
    const bent = routeWires(project([w("w1", "drv1:STEP", "uno:3", [[200, 20]])]));
    expect(bent.get("w1")).toContainEqual([200, 20]);
  });

  it("is deterministic", () => {
    expect(routeWires(p)).toEqual(routes);
  });
});
