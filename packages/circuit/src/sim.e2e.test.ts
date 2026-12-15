import { readFileSync } from "node:fs";
import { AvrRunner, loadHex, pinOf, type ArduinoPin } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { resolve, type BoardState } from "./resolve";
import type { Project } from "./schema";
import { blinkCircuit, circuit } from "./testing";

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

/** Glue the canvas will use: board outputs → circuit → part states and board inputs. */
function step(runner: AvrRunner, project: Project) {
  const pins: ArduinoPin[] = ["D2", "D7", "D8", "D9", "D13", "A0", "A1"];
  const board: BoardState = { outputs: {} };
  for (const p of pins) {
    const { port, bit } = pinOf(p);
    const ddr = runner.cpu.data[runner.ports[port].portConfig.DDR] ?? 0;
    if ((ddr & (1 << bit)) !== 0) board.outputs[p] = runner.readPin(p);
  }
  const res = resolve(project, board);
  for (const [pin, high] of Object.entries(res.inputs))
    if (high !== undefined) runner.setPin(pin as ArduinoPin, high);
  for (const [pin, volts] of Object.entries(res.analog))
    if (volts !== undefined) runner.setAnalog(pin as ArduinoPin, volts);
  return res;
}

describe("circuit + simulator", () => {
  it("Blink lights the LED through the resistor about half the time", () => {
    const runner = fixture("blink");
    const project = blinkCircuit();
    let on = 0;
    let samples = 0;
    for (let ms = 0; ms < 1000; ms += 5) {
      runner.runFor(5);
      if (step(runner, project).parts.led1?.lit) on++;
      samples++;
    }
    expect(on / samples).toBeGreaterThan(0.4);
    expect(on / samples).toBeLessThan(0.6);
  });

  it("pressing a wired button turns on the LED in the button sketch", () => {
    const runner = fixture("button");
    const wiring = (pressed: boolean) =>
      circuit(
        [
          { id: "btn", type: "pushbutton", props: { pressed } },
          { id: "r1", type: "resistor" },
          { id: "led1", type: "led" },
        ],
        ["uno:2 btn:1.l", "btn:2.r uno:GND.1", "uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.2"],
      );
    runner.runFor(5);
    step(runner, wiring(false));
    runner.runFor(5);
    expect(step(runner, wiring(false)).parts.led1?.lit).toBe(false);
    step(runner, wiring(true));
    runner.runFor(5);
    expect(step(runner, wiring(true)).parts.led1?.lit).toBe(true);
  });

  it("the potentiometer's position reaches analogRead", () => {
    const runner = fixture("analog_read");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit(
      [{ id: "pot", type: "potentiometer", props: { value: 300 } }],
      ["uno:5V pot:VCC", "pot:GND uno:GND.1", "pot:SIG uno:A0"],
    );
    step(runner, project);
    runner.runFor(100);
    const last = Number(serial.trim().split(/\r?\n/).at(-1));
    expect(Math.abs(last - 300)).toBeLessThanOrEqual(1023 * 0.02);
  });
});
