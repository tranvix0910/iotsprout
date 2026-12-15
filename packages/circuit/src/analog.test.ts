import { describe, expect, it } from "vitest";
import { ldrRatio } from "./parts";
import { resolve } from "./resolve";
import { circuit } from "./testing";

const toCount = (v: number) => Math.round((v / 5) * 1023);

describe("analog approximation (T3.6: ideal dividers, not SPICE)", () => {
  const pot = (value: number) =>
    circuit(
      [{ id: "pot", type: "potentiometer", props: { value } }],
      ["uno:5V pot:VCC", "pot:GND uno:GND.1", "pot:SIG uno:A0"],
    );

  it.each([0, 256, 512, 767, 1023])("potentiometer at %i reads %i ± 2%", (value) => {
    const read = toCount(resolve(pot(value), { outputs: {} }).analog.A0 ?? -1);
    expect(Math.abs(read - value)).toBeLessThanOrEqual(1023 * 0.02);
  });

  it("an unpowered potentiometer reads 0", () => {
    const p = circuit(
      [{ id: "pot", type: "potentiometer", props: { value: 800 } }],
      ["pot:SIG uno:A0"],
    );
    expect(resolve(p, { outputs: {} }).analog.A0).toBe(0);
  });

  it.each([10, 100, 1000])("photoresistor at %i lux matches its divider ± 2%", (lux) => {
    const p = circuit(
      [{ id: "ldr", type: "photoresistor", props: { lux } }],
      ["uno:5V ldr:VCC", "ldr:GND uno:GND.1", "ldr:AO uno:A1"],
    );
    const read = toCount(resolve(p, { outputs: {} }).analog.A1 ?? -1);
    expect(Math.abs(read - Math.round(ldrRatio(lux) * 1023))).toBeLessThanOrEqual(1023 * 0.02);
  });
});
