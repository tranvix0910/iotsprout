import { describe, expect, it } from "vitest";
import {
  DashboardBody,
  STARTER_WIDGETS,
  gaugeFraction,
  parseWidgets,
  payloadNumber,
} from "./dashboard";

describe("dashboard widgets", () => {
  it("accepts the starter dashboard and fills defaults", () => {
    expect(parseWidgets(STARTER_WIDGETS)).toEqual(STARTER_WIDGETS);
    expect(parseWidgets([{ id: "g", kind: "gauge", title: "T", topic: "a/b" }])).toEqual([
      { id: "g", kind: "gauge", title: "T", topic: "a/b", min: 0, max: 100, unit: "" },
    ]);
  });

  it.each([
    [{ id: "g", kind: "gauge", title: "T", topic: "a/+" }],
    [{ id: "g", kind: "gauge", title: "T", topic: "a/#" }],
    [{ id: "g", kind: "gauge", title: "T", topic: "/a" }],
    [{ id: "g", kind: "gauge", title: "T", topic: "a//b" }],
    [{ id: "g", kind: "gauge", title: "", topic: "a" }],
    [{ id: "g", kind: "gauge", title: "T", topic: "a", min: 5, max: 5 }],
    [{ id: "bad id", kind: "text", title: "T", topic: "a" }],
    [{ id: "g", kind: "map", title: "T", topic: "a" }],
  ])("refuses %j", (w) => expect(parseWidgets([w])).toBeUndefined());

  it("refuses duplicate ids and too many widgets", () => {
    const w = { id: "a", kind: "text", title: "T", topic: "t" };
    expect(DashboardBody.safeParse({ widgets: [w, w] }).success).toBe(false);
    const many = Array.from({ length: 25 }, (_, i) => ({ ...w, id: `w${i}` }));
    expect(DashboardBody.safeParse({ widgets: many }).success).toBe(false);
    expect(DashboardBody.safeParse({ widgets: many.slice(0, 24) }).success).toBe(true);
  });

  it("reads numbers from payloads", () => {
    expect(payloadNumber("23.5")).toBe(23.5);
    expect(payloadNumber(" 42 %")).toBe(42);
    expect(payloadNumber("-1e3")).toBe(-1000);
    expect(payloadNumber("on")).toBeUndefined();
    expect(payloadNumber("")).toBeUndefined();
  });

  it("clamps the gauge needle", () => {
    expect(gaugeFraction(50, 0, 100)).toBe(0.5);
    expect(gaugeFraction(-5, 0, 100)).toBe(0);
    expect(gaugeFraction(500, 0, 100)).toBe(1);
  });
});
