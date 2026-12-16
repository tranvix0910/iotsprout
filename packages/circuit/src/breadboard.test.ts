import { describe, expect, it } from "vitest";
import {
  BREADBOARD_FULL,
  BREADBOARD_MINI,
  LEG_CATCH,
  PITCH,
  holeAt,
  pluggedLegs,
  stripOf,
} from "./breadboard";

describe("full-size breadboard (830 tie points)", () => {
  const bb = BREADBOARD_FULL;

  it("has 63 × 10 terminal holes and four 50-hole power rails", () => {
    expect(bb.holes.length).toBe(830);
    const names = new Set(bb.holes.map((h) => h.name));
    expect(names.size).toBe(830);
    for (const r of "abcdefghij") for (const c of [1, 63]) expect(names.has(`${r}${c}`)).toBe(true);
    for (const rail of ["tp", "tn", "bp", "bn"])
      for (const i of [1, 50]) expect(names.has(`${rail}${i}`)).toBe(true);
  });

  it("joins a–e and f–j of each column, never across the centre channel", () => {
    expect([...stripOf(bb, "c12")!].sort()).toEqual(["a12", "b12", "c12", "d12", "e12"]);
    expect([...stripOf(bb, "h12")!].sort()).toEqual(["f12", "g12", "h12", "i12", "j12"]);
    expect(stripOf(bb, "e12")).not.toContain("f12");
    expect(stripOf(bb, "a12")).not.toContain("a13");
  });

  it("joins each power rail along its whole length, and keeps the four rails apart", () => {
    for (const rail of ["tp", "tn", "bp", "bn"]) {
      const s = stripOf(bb, `${rail}1`)!;
      expect(s.length).toBe(50);
      expect(s).toContain(`${rail}50`);
    }
    expect(stripOf(bb, "tp1")).not.toContain("tn1");
    expect(stripOf(bb, "tp1")).not.toContain("bp1");
  });

  it("every hole sits on the pitch grid and inside the board, and belongs to exactly one strip", () => {
    const seen = new Map<string, number>();
    for (const s of bb.strips) for (const h of s) seen.set(h, (seen.get(h) ?? 0) + 1);
    for (const h of bb.holes) {
      expect(seen.get(h.name)).toBe(1);
      expect(h.x % PITCH).toBe(0);
      expect(h.y % PITCH).toBe(0);
      expect(h.x).toBeGreaterThan(0);
      expect(h.x).toBeLessThan(bb.width);
      expect(h.y).toBeGreaterThan(0);
      expect(h.y).toBeLessThan(bb.height);
    }
  });

  it("puts rows e and f 0.3 inch (3 pitches) apart, so a DIP chip straddles the channel", () => {
    const at = (n: string) => bb.holes.find((h) => h.name === n)!;
    expect(at("f10").y - at("e10").y).toBe(3 * PITCH);
    expect(at("a2").x - at("a1").x).toBe(PITCH);
  });
});

describe("mini breadboard (170 tie points)", () => {
  it("has 17 columns of two 5-hole strips and no rails", () => {
    const bb = BREADBOARD_MINI;
    expect(bb.holes.length).toBe(170);
    expect(bb.strips.length).toBe(34);
    expect([...stripOf(bb, "j17")!].sort()).toEqual(["f17", "g17", "h17", "i17", "j17"]);
    expect(bb.holes.some((h) => h.name.startsWith("t"))).toBe(false);
  });
});

describe("a part leg plugged into a hole", () => {
  const bb = BREADBOARD_FULL;
  const a1 = bb.holes.find((h) => h.name === "a1")!;
  const board = { x: 100, y: 200, rotation: 0 as const };

  it("plugs in when the leg is within the catch distance of a hole centre", () => {
    expect(holeAt(bb, board, [100 + a1.x, 200 + a1.y])).toBe("a1");
    expect(holeAt(bb, board, [100 + a1.x + LEG_CATCH, 200 + a1.y - LEG_CATCH])).toBe("a1");
    expect(holeAt(bb, board, [100 + a1.x + LEG_CATCH + 0.1, 200 + a1.y])).toBeUndefined();
    expect(holeAt(bb, board, [0, 0])).toBeUndefined();
  });

  it("follows the board's rotation about its centre", () => {
    // Board 650 × 190 at the origin, turned 90°: a1 at local (20, 40) → (380, -210) by hand.
    expect([bb.width, bb.height, a1.x, a1.y]).toEqual([650, 190, 20, 40]);
    expect(holeAt(bb, { x: 0, y: 0, rotation: 90 }, [380, -210])).toBe("a1");
    expect(holeAt(bb, { x: 0, y: 0, rotation: 90 }, [20, 40])).toBeUndefined();
  });

  it("follows 180 and 270 degree rotations too (centre 325, 95; a1 offset -305, -55)", () => {
    // 180°: (x, y) → (325 + 305, 95 + 55). 270°: (325 + dy, 95 - dx) = (270, 400).
    expect(holeAt(bb, { x: 0, y: 0, rotation: 180 }, [630, 150])).toBe("a1");
    expect(holeAt(bb, { x: 0, y: 0, rotation: 270 }, [270, 400])).toBe("a1");
    // j63 at local (640, 150): offset (315, 55). 180° → (10, 40); 270° → (380, -220).
    expect(holeAt(bb, { x: 0, y: 0, rotation: 180 }, [10, 40])).toBe("j63");
    expect(holeAt(bb, { x: 0, y: 0, rotation: 270 }, [380, -220])).toBe("j63");
    expect(holeAt(bb, { x: 0, y: 0, rotation: 270 }, [20, 40])).toBeUndefined();
  });

  it("maps each leg to its hole and leaves legs off the board out", () => {
    const legs = [
      { key: "led1:A", at: [100 + a1.x, 200 + a1.y] as [number, number] },
      { key: "led1:C", at: [100 + a1.x + PITCH, 200 + a1.y] as [number, number] },
      { key: "r1:1", at: [5, 5] as [number, number] },
    ];
    expect(pluggedLegs(bb, board, legs)).toEqual(
      new Map([
        ["led1:A", "a1"],
        ["led1:C", "a2"],
      ]),
    );
  });
});
