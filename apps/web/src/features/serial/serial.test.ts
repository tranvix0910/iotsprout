import { describe, expect, it } from "vitest";
import { parsePlotLine, PlotData, SerialLog } from "./serial";

describe("SerialLog", () => {
  it("joins chunks into lines and keeps the open last line", () => {
    const log = new SerialLog();
    expect(log.append("hel")).toEqual([]);
    expect(log.append("lo\r\nwor")).toEqual(["hello"]);
    expect(log.partial).toBe("wor");
    expect(log.text()).toBe("hello\nwor");
    log.append("ld\n");
    expect(log.lines).toEqual(["hello", "world"]);
  });

  it("handles a CRLF split across chunks", () => {
    const log = new SerialLog();
    log.append("a\r");
    log.append("\nb\n");
    expect(log.lines).toEqual(["a", "b"]);
  });

  it("drops the oldest lines past the limit but keeps counting", () => {
    const log = new SerialLog(3);
    for (let i = 0; i < 5; i++) log.append(`${i}\n`);
    expect(log.lines).toEqual(["2", "3", "4"]);
    expect(log.count).toBe(5);
    log.clear();
    expect([log.lines, log.count, log.text()]).toEqual([[], 0, ""]);
  });

  it("takes 10,000 lines quickly", () => {
    const log = new SerialLog();
    const t = performance.now();
    for (let i = 0; i < 10_000; i++) log.append(`line ${i}\n`);
    expect(log.lines).toHaveLength(10_000);
    expect(performance.now() - t).toBeLessThan(200);
  });
});

describe("parsePlotLine", () => {
  it("reads comma, space and tab separated numbers", () => {
    expect(parsePlotLine("1,2.5, -3")).toEqual([
      { name: "1", value: 1 },
      { name: "2", value: 2.5 },
      { name: "3", value: -3 },
    ]);
    expect(parsePlotLine("4\t5 6")?.map((v) => v.value)).toEqual([4, 5, 6]);
  });

  it("reads named values", () => {
    expect(parsePlotLine("temp:21.5,hum:40")).toEqual([
      { name: "temp", value: 21.5 },
      { name: "hum", value: 40 },
    ]);
  });

  it("ignores text and empty lines", () => {
    expect(parsePlotLine("Hello")).toBeUndefined();
    expect(parsePlotLine("count = 3")).toBeUndefined();
    expect(parsePlotLine("")).toBeUndefined();
  });
});

describe("PlotData", () => {
  it("keeps series aligned and windowed", () => {
    const d = new PlotData(3);
    d.add([{ name: "a", value: 1 }]);
    d.add([
      { name: "a", value: 2 },
      { name: "b", value: 10 },
    ]);
    expect(d.series.get("b")).toEqual([Number.NaN, 10]);
    d.add([{ name: "a", value: 3 }]);
    d.add([{ name: "a", value: 4 }]);
    expect(d.series.get("a")).toEqual([2, 3, 4]);
    expect(d.series.get("b")).toEqual([10, Number.NaN, Number.NaN]);
    expect(d.samples).toBe(4);
  });

  it("pads the value range", () => {
    const d = new PlotData();
    expect(d.range()).toEqual([0, 1]);
    d.add([{ name: "a", value: 5 }]);
    expect(d.range()).toEqual([4, 6]);
    d.add([{ name: "a", value: 15 }]);
    expect(d.range()).toEqual([4.5, 15.5]);
  });
});
