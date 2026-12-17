import type { Esp32Client } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { ESP32_GPIOS, esp32Sim, fromEsp32Pin, toEsp32Pin } from "./esp32";

describe("ESP32 canvas adapter", () => {
  it("maps the circuit's Dn names to GPIOn and back", () => {
    expect(toEsp32Pin("D2")).toBe("GPIO2");
    expect(toEsp32Pin("D39")).toBe("GPIO39");
    expect(toEsp32Pin("D40")).toBeUndefined();
    expect(toEsp32Pin("A0")).toBeUndefined();
    expect(toEsp32Pin("GPIO2")).toBeUndefined();
    expect(fromEsp32Pin("GPIO34")).toBe("D34");
    // The S3 has GPIO 0–48 and the C3 GPIO 0–21 (their RGB LEDs are GPIO 48 and 8).
    expect(toEsp32Pin("D48", ESP32_GPIOS["esp32:esp32:esp32s3"])).toBe("GPIO48");
    expect(toEsp32Pin("D49", ESP32_GPIOS["esp32:esp32:esp32s3"])).toBeUndefined();
    expect(toEsp32Pin("D21", ESP32_GPIOS["esp32:esp32:esp32c3"])).toBe("GPIO21");
    expect(toEsp32Pin("D22", ESP32_GPIOS["esp32:esp32:esp32c3"])).toBeUndefined();
  });

  it("forwards pins, scales analog volts to 3.3 V and drops pins it cannot name", () => {
    const sent: unknown[][] = [];
    const rec =
      (name: string) =>
      (...args: unknown[]) =>
        void sent.push([name, ...args]);
    const client = {
      setPin: rec("setPin"),
      releasePin: rec("releasePin"),
      setAnalog: rec("setAnalog"),
      writeSerial: rec("writeSerial"),
      dispose: rec("dispose"),
    } as unknown as Esp32Client;
    const sim = esp32Sim(client);
    sim.setPin("D4", true);
    sim.setPin("A0", true);
    sim.releasePin("D4");
    sim.setAnalog("D34", 2.5);
    sim.setAnalog("D35", 9);
    sim.writeSerial("hi");
    sim.input();
    sim.dispose();
    expect(sent).toEqual([
      ["setPin", "GPIO4", true],
      ["releasePin", "GPIO4"],
      ["setAnalog", "GPIO34", 1.65],
      ["setAnalog", "GPIO35", 3.3],
      ["writeSerial", "hi"],
      ["dispose"],
    ]);
  });
});
