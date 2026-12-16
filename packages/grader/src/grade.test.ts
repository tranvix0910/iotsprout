import { readFileSync } from "node:fs";
import { parseCheckpoints, type Project } from "@iotsprout/circuit";
import { blinkCircuit, circuit } from "@iotsprout/circuit/testing";
import { describe, expect, it } from "vitest";
import { grade } from "./grade";

const hex = (name: string) =>
  readFileSync(new URL(`../test/fixtures/${name}.hex`, import.meta.url), "utf8");

const blinkLesson = parseCheckpoints({
  runMs: 2500,
  rules: [
    { type: "partConnected", part: "led1", pin: "A", toNet: "uno:13" },
    { type: "partConnected", part: "led1", pin: "C", toNet: "GND" },
    { type: "pinToggles", pin: "D13", minTimes: 2, withinMs: 1100 },
    { type: "pinStateAfter", pin: "D13", high: true, afterMs: 250 },
    { type: "pinStateAfter", pin: "D13", high: false, afterMs: 750 },
    { type: "partState", part: "led1", lit: true },
    { type: "partState", part: "led1", lit: false, afterMs: 750 },
  ],
});

const buttonCircuit = () =>
  circuit(
    [
      { id: "btn", type: "pushbutton" },
      { id: "r1", type: "resistor", props: { resistance: 220 } },
      { id: "led1", type: "led" },
    ],
    ["uno:2 btn:1.l", "btn:2.r uno:GND.1", "uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.2"],
  );

const buttonLesson = parseCheckpoints({
  runMs: 600,
  inputs: [
    { atMs: 300, part: "btn", props: { pressed: true } },
    { atMs: 500, part: "btn", props: { pressed: false } },
  ],
  rules: [
    { type: "partState", part: "led1", lit: false, afterMs: 200, label: "LED off when released" },
    { type: "partState", part: "led1", lit: true, afterMs: 400, label: "LED on when pressed" },
    { type: "partState", part: "led1", lit: false, afterMs: 600 },
  ],
});

const failures = (r: ReturnType<typeof grade>) =>
  r.results.filter((x) => !x.passed).map((x) => [x.rule.type, x.reason]);

describe("grade: Blink", () => {
  it("passes the correct solution", () => {
    const r = grade(blinkCircuit(), hex("blink"), blinkLesson);
    expect(failures(r)).toEqual([]);
    expect(r.passed).toBe(true);
    expect(r.results[2]!.reason).toMatch(/^D13 toggled \d+ times within 1100 ms$/);
  });

  it("fails a sketch that blinks the wrong pin, explaining why", () => {
    const r = grade(blinkCircuit(), hex("blink_wrong_pin"), blinkLesson);
    expect(r.passed).toBe(false);
    const byType = Object.fromEntries(r.results.map((x) => [x.description, x]));
    expect(byType["led1 pin A is connected to uno:13"]!.passed).toBe(true);
    expect(byType["D13 toggles at least 2 times within 1100 ms"]!.reason).toContain(
      "D13 never changed as an output",
    );
    expect(byType["D13 is HIGH after 250 ms"]!.reason).toContain("not an output");
    expect(byType["led1 is lit"]!.reason).toContain("was never lit");
  });

  it("fails a sketch without pinMode(OUTPUT)", () => {
    const r = grade(blinkCircuit(), hex("blink_no_pinmode"), blinkLesson);
    expect(r.passed).toBe(false);
    expect(failures(r).map(([t]) => t)).toEqual([
      "pinToggles",
      "pinStateAfter",
      "pinStateAfter",
      "partState",
    ]);
  });

  it("fails a correct sketch with the LED wired to the wrong pin", () => {
    const wrong = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:12 r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
    );
    const r = grade(wrong, hex("blink"), blinkLesson);
    expect(failures(r)).toEqual([
      ["partConnected", "led1 pin A is not connected to uno:13. Check your wires."],
      ["partState", "led1 was never lit during the 2500 ms run. Check its wiring and code."],
    ]);
  });

  it("fails when the blink is too slow for the window", () => {
    const strict = parseCheckpoints({
      runMs: 2000,
      rules: [{ type: "pinToggles", pin: "D13", minTimes: 5, withinMs: 900 }],
    });
    const [res] = grade(blinkCircuit(), hex("blink"), strict).results;
    expect(res!.passed).toBe(false);
    expect(res!.reason).toBe(
      "D13 toggled only 2 times within 900 ms (needs 5). Check your delay() values.",
    );
  });

  it("is deterministic", () => {
    const a = grade(blinkCircuit(), hex("blink"), blinkLesson);
    const b = grade(blinkCircuit(), hex("blink"), blinkLesson);
    expect(a).toEqual(b);
  });
});

describe("grade: button", () => {
  it("passes the INPUT_PULLUP solution", () => {
    const r = grade(buttonCircuit(), hex("button"), buttonLesson);
    expect(failures(r)).toEqual([]);
  });

  it("fails a sketch without a pull-up: the LED is on while the button is released", () => {
    const r = grade(buttonCircuit(), hex("button_no_pullup"), buttonLesson);
    expect(r.passed).toBe(false);
    expect(r.results.find((x) => x.description === "LED off when released")!.passed).toBe(false);
    expect(r.results.find((x) => x.description === "LED on when pressed")!.passed).toBe(true);
  });

  // An external pull-up holds D2 HIGH while released. (Pressed is not checked: the level model
  // in resolve() cannot yet tell a pull-up to a pressed button apart from a 5V-GND short.)
  it("an external pull-up resistor fixes the released state for an INPUT sketch", () => {
    const withPullup: Project = circuit(
      [
        { id: "btn", type: "pushbutton" },
        { id: "rp", type: "resistor", props: { resistance: 10000 } },
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      [
        "uno:2 btn:1.l",
        "btn:2.r uno:GND.1",
        "uno:5V rp:1",
        "rp:2 uno:2",
        "uno:13 r1:1",
        "r1:2 led1:A",
        "led1:C uno:GND.2",
      ],
    );
    const released = parseCheckpoints({
      runMs: 300,
      rules: [{ type: "partState", part: "led1", lit: false, afterMs: 200 }],
    });
    expect(grade(withPullup, hex("button_no_pullup"), released).passed).toBe(true);
  });
});

describe("grade: PWM", () => {
  // analogWrite(9, 0 / 64 / 128) for 100 ms each: the timer drives D9 without touching PORTB.
  const pwm = readFileSync(
    new URL("../../sim-core/test/fixtures/pwm_levels.hex", import.meta.url),
    "utf8",
  );
  const led9 = circuit(
    [
      { id: "r1", type: "resistor" },
      { id: "led1", type: "led" },
    ],
    ["uno:9 r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
  );

  it("sees an LED driven by analogWrite light up", () => {
    const cp = parseCheckpoints({
      runMs: 199,
      rules: [
        { type: "partState", part: "led1", lit: false, afterMs: 50 },
        { type: "partState", part: "led1", lit: true },
        { type: "pinToggles", pin: "D9", minTimes: 10, withinMs: 100 },
      ],
    });
    expect(failures(grade(led9, pwm, cp))).toEqual([]);
  });
});

describe("grade: serial", () => {
  const lesson = parseCheckpoints({
    runMs: 200,
    rules: [{ type: "serialContains", text: "Hello, world!", withinMs: 100 }],
  });

  it("passes when the text is printed in time", () => {
    const [res] = grade(blinkCircuit(), hex("hello"), lesson).results;
    expect(res!.passed).toBe(true);
    expect(res!.reason).toMatch(/^"Hello, world!" was printed at \d+ ms$/);
  });

  it("fails a typo and shows what was printed", () => {
    const [res] = grade(blinkCircuit(), hex("hello_typo"), lesson).results;
    expect(res!.reason).toBe(
      'Serial output does not contain "Hello, world!". It printed: "Helo, world!"',
    );
  });

  it("fails a sketch that prints nothing", () => {
    const [res] = grade(blinkCircuit(), hex("blink"), lesson).results;
    expect(res!.reason).toContain("Nothing was printed to Serial");
  });

  it("fails when the text comes too late", () => {
    const late = parseCheckpoints({
      runMs: 200,
      rules: [{ type: "serialContains", text: "Hello, world!", withinMs: 1 }],
    });
    expect(grade(blinkCircuit(), hex("hello"), late).results[0]!.reason).toMatch(/later than 1 ms/);
  });
});

describe("grade: bad references", () => {
  it("explains missing parts and pins instead of throwing", () => {
    const cp = parseCheckpoints({
      runMs: 10,
      rules: [
        { type: "partConnected", part: "led9", pin: "A", toNet: "13" },
        { type: "partConnected", part: "led1", pin: "X", toNet: "13" },
        { type: "partConnected", part: "led1", pin: "A", toNet: "nope:1" },
        { type: "partState", part: "led9", lit: true },
      ],
    });
    expect(failures(grade(blinkCircuit(), hex("blink"), cp)).map(([, r]) => r)).toEqual([
      'There is no part "led9" in the circuit',
      'led1 has no pin "X"',
      'Cannot find "nope:1" in the circuit',
      'There is no part "led9" in the circuit',
    ]);
  });

  it("rejects inputs for a part that is not in the circuit", () => {
    const cp = parseCheckpoints({
      runMs: 10,
      inputs: [{ atMs: 1, part: "btn", props: { pressed: true } }],
      rules: [{ type: "serialContains", text: "x" }],
    });
    expect(() => grade(blinkCircuit(), hex("blink"), cp)).toThrow('unknown part "btn"');
  });
});

describe("grade: timing-tolerant rules", () => {
  const blinkAny = (min: number, max: number, cycles = 2) =>
    parseCheckpoints({
      runMs: 3500,
      rules: [{ type: "pinPeriod", pin: "D13", minMs: min, maxMs: max, cycles }],
    });

  it("pinPeriod accepts a blink period inside the range", () => {
    const [res] = grade(blinkCircuit(), hex("blink"), blinkAny(200, 3000)).results;
    expect(res!.passed).toBe(true);
    expect(res!.reason).toMatch(/^D13 repeated every 100\d ms$/);
  });

  it("pinPeriod explains a period outside the range", () => {
    const [res] = grade(blinkCircuit(), hex("blink"), blinkAny(100, 400)).results;
    expect(res!.passed).toBe(false);
    expect(res!.reason).toMatch(/repeats every 100\d ms, but it should be every 100 ms–400 ms/);
  });

  it("pinPeriod explains a pin that never switches", () => {
    const [res] = grade(blinkCircuit(), hex("blink_no_pinmode"), blinkAny(200, 3000)).results;
    expect(res!.reason).toContain("never switched on as an output");
  });

  it("pinPeriod needs enough cycles", () => {
    const [res] = grade(blinkCircuit(), hex("blink"), blinkAny(200, 3000, 5)).results;
    expect(res!.passed).toBe(false);
    expect(res!.reason).toContain("only 3 times in a row (needs 5)");
  });

  const on = { parts: { led1: { lit: true } } };
  const off = { parts: { led1: { lit: false } } };
  const seq = (steps: unknown[], runMs = 3000) =>
    parseCheckpoints({ runMs, rules: [{ type: "sequence", steps }] });

  it("sequence passes on, off, on with durations in range", () => {
    const r = grade(
      blinkCircuit(),
      hex("blink"),
      seq([
        { ...on, minMs: 200, maxMs: 2000 },
        { ...off, minMs: 200, maxMs: 2000 },
        { ...on, minMs: 200, maxMs: 2000 },
      ]),
    );
    expect(failures(r)).toEqual([]);
    expect(r.results[0]!.description).toBe(
      "led1 lit (200–2000 ms), then led1 off (200–2000 ms), then led1 lit (200–2000 ms)",
    );
  });

  it("sequence names the step that is too short or too long", () => {
    const short = grade(
      blinkCircuit(),
      hex("blink"),
      seq([on, { ...off, name: "LED off", minMs: 800 }, on]),
    );
    expect(short.results[0]!.reason).toMatch(
      /^"LED off" lasted only 50\d ms, it should last at least 800 ms/,
    );
    const long = grade(blinkCircuit(), hex("blink"), seq([on, { ...off, maxMs: 300 }, on]));
    expect(long.results[0]!.reason).toContain('"led1 off" lasted longer than 300 ms');
  });

  it("sequence explains a state that never comes", () => {
    const r = grade(blinkCircuit(), hex("blink_no_pinmode"), seq([on, off]));
    expect(r.results[0]!.reason).toBe('"led1 lit" never happened during the 3000 ms run.');
    const tooFew = grade(blinkCircuit(), hex("blink"), seq([on, off, on, off, on, off, on], 2000));
    expect(tooFew.results[0]!.reason).toMatch(
      /^The run ended in "led1 \w+"; "led1 \w+" never came/,
    );
  });

  it("sequence reports a wrong next state", () => {
    const two = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
        { id: "r2", type: "resistor" },
        { id: "led2", type: "led" },
      ],
      [
        "uno:13 r1:1",
        "r1:2 led1:A",
        "led1:C uno:GND.1",
        "uno:12 r2:1",
        "r2:2 led2:A",
        "led2:C uno:GND.2",
      ],
    );
    const r = grade(
      two,
      hex("blink"),
      seq([on, { parts: { led1: { lit: false }, led2: { lit: true } } }]),
    );
    expect(r.results[0]!.reason).toMatch(
      /^After "led1 lit" \(\d+ ms\), the next state should be "led1 off, led2 lit", but at \d+ ms it was neither\.$/,
    );
  });

  it("sequence tells PWM and tone() apart from steady levels", () => {
    const pwm = readFileSync(
      new URL("../../sim-core/test/fixtures/pwm_levels.hex", import.meta.url),
      "utf8",
    );
    const cp = parseCheckpoints({
      runMs: 450,
      rules: [
        {
          type: "sequence",
          steps: [
            { pins: { D9: "low" }, minMs: 80, maxMs: 120 },
            { pins: { D9: "toggling" }, minMs: 180, maxMs: 220 },
            { pins: { D9: "high" }, minMs: 50 },
          ],
        },
      ],
    });
    expect(failures(grade(blinkCircuit(), pwm, cp))).toEqual([]);
  });

  it("wiring-only checkpoints grade without firmware", () => {
    const cp = parseCheckpoints({
      runMs: 10,
      rules: [{ type: "partConnected", part: "led1", pin: "A", toNet: "uno:13" }],
    });
    expect(grade(blinkCircuit(), undefined, cp).passed).toBe(true);
    expect(() => grade(blinkCircuit(), undefined, blinkAny(1, 2))).toThrow("compiled sketch");
  });
});
