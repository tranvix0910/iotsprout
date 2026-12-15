import { describe, expect, it } from "vitest";
import { buildNetlist } from "./netlist";
import { partDef } from "./parts";
import { circuit } from "./testing";

const same = (n: ReturnType<typeof buildNetlist>, a: string, b: string) =>
  n.netOf.get(a) === n.netOf.get(b);

describe("netlist", () => {
  it("joins a chain of wires into one net", () => {
    const p = circuit(
      [
        { id: "a", type: "led" },
        { id: "b", type: "led" },
      ],
      ["uno:13 a:A", "a:A b:A"],
    );
    const n = buildNetlist(p);
    expect(same(n, "uno:13", "b:A")).toBe(true);
  });

  it("joins branches from one pin", () => {
    const p = circuit(
      [
        { id: "a", type: "led" },
        { id: "b", type: "led" },
      ],
      ["uno:GND.1 a:C", "uno:GND.1 b:C"],
    );
    const n = buildNetlist(p);
    expect(same(n, "a:C", "b:C")).toBe(true);
    expect(same(n, "a:A", "b:A")).toBe(false);
  });

  it("gives every unconnected pin its own net", () => {
    const p = circuit([{ id: "a", type: "led" }], []);
    const n = buildNetlist(p);
    expect(n.netOf.size).toBe(partDef("arduino-uno").pins.length + 2);
    expect(n.nets).toHaveLength(n.netOf.size - 2); // the three GND pins share one net
    expect(same(n, "a:A", "a:C")).toBe(false);
  });

  it("ties the board's GND pins together", () => {
    const n = buildNetlist(circuit([], []));
    expect(same(n, "uno:GND.1", "uno:GND.3")).toBe(true);
  });

  it("joins part-internal links only when asked", () => {
    const p = circuit([{ id: "r", type: "resistor" }], []);
    expect(same(buildNetlist(p), "r:1", "r:2")).toBe(false);
    expect(
      same(
        buildNetlist(p, () => true),
        "r:1",
        "r:2",
      ),
    ).toBe(true);
  });
});
