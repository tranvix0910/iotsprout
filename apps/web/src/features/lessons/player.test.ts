import { parseCheckpoints } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { reachable } from "./LessonPlayer";

describe("step unlocking", () => {
  const checks = parseCheckpoints({ rules: [{ type: "serialContains", text: "x" }] });
  const steps = [
    { number: 1, checks },
    { number: 2, checks: undefined },
    { number: 3, checks },
    { number: 4, checks: undefined },
  ];
  it("stops at the first step whose checks have not passed", () => {
    expect(reachable(steps, new Set())).toBe(1);
    expect(reachable(steps, new Set([1]))).toBe(3);
    expect(reachable(steps, new Set([1, 3]))).toBe(4);
    expect(reachable([{ number: 1, checks: undefined }], new Set())).toBe(1);
  });
});
