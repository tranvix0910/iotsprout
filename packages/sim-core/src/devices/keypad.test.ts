import { describe, expect, it } from "vitest";
import { runFixture } from "../avr/fixture";
import { attachModel } from "./models";

describe("membrane keypad model", () => {
  it("the Keypad library reads the keys held on the model", () => {
    const runner = runFixture("keypad");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const pins = { R1: "D9", R2: "D8", R3: "D7", R4: "D6", C1: "D5", C2: "D4", C3: "D3", C4: "D2" };
    const pad = attachModel(runner, "membrane-keypad", { pins, props: { columns: "4" } })!;
    expect(pad.drives).toHaveLength(8);
    for (const key of ["5", "#", "D", "1"]) {
      pad.input!("pressed", key);
      runner.runFor(100);
      pad.input!("pressed", "");
      runner.runFor(100);
    }
    expect(serial.trim().split(/\r?\n/)).toEqual(["5", "#", "D", "1"]);
  });
});
