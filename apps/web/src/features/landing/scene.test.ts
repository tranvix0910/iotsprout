import { expect, test } from "vitest";
import { distance, drawScene, LAP, LOOP, position, speed, status } from "./scene";

test("the loop closes: one lap driven, at the same speed it starts with", () => {
  expect(position(0)).toBe(0);
  expect(position(LOOP)).toBeCloseTo(LAP);
  expect(speed(LOOP)).toBe(speed(0));
});

test("the car stands still at the red light and at the box, and drives in between", () => {
  expect(status(5).text).toBe("Red light. Waiting.");
  expect(position(5.9)).toBeCloseTo(position(4.1));
  expect(distance(5)).toBeGreaterThan(0);
  expect(position(8)).toBeGreaterThan(position(6.4));
  expect(position(12.3)).toBeCloseTo(position(9.5));
  expect(distance(10)).toBeGreaterThan(0);
  expect(distance(13)).toBeUndefined();
});

test("every frame draws finite rectangles", () => {
  const bad: number[][] = [];
  const g = {
    fillRect: (...a: number[]) => !a.every((n) => Number.isFinite(n) && n > -1e4) && bad.push(a),
  } as unknown as CanvasRenderingContext2D;
  for (let t = 0; t <= LOOP; t += 0.05) drawScene(g, t);
  expect(bad).toEqual([]);
});
