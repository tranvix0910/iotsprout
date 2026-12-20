import { describe, expect, it } from "vitest";
import { CLONE_COLS, predict, train, type Sample } from "./cloning";

/** A frame with one-pixel lines at `left` and `right` on the band's rows. */
function frame(left: number, right: number): Uint8Array {
  const f = new Uint8Array(32 * 24).fill(60);
  for (let r = 15; r <= 22; r++) {
    f[r * CLONE_COLS + left] = 245;
    f[r * CLONE_COLS + right] = 245;
  }
  return f;
}
const teacher = (l: number, r: number) => 7 * ((l + r) / 2 - 15.5);

describe("behaviour cloning", () => {
  it("learns the teacher's steering from line positions and generalises to new ones", () => {
    const samples: Sample[] = [];
    for (let l = 2; l < 14; l += 2)
      for (let r = 18; r < 30; r += 2) samples.push({ frame: frame(l, r), turn: teacher(l, r) });
    const m = train(samples, 0.01);
    // Odd columns were never seen together in training.
    for (const [l, r] of [
      [4, 22],
      [10, 26],
      [6, 28],
    ] as const)
      expect(predict(m, frame(l, r))).toBeCloseTo(teacher(l, r), 0);
  });

  it("predicts the mean steering when it has learned nothing", () => {
    const m = train([{ frame: frame(5, 25), turn: 3 }]);
    expect(predict(m, frame(5, 25))).toBeCloseTo(3, 5);
  });

  it("refuses to train on nothing", () => {
    expect(() => train([])).toThrow(/Record/);
  });
});
