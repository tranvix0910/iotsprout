/**
 * Compiles every starter example with the real compiler service and runs it in the simulator
 * with its circuit, checking what the learner should see. Needs COMPILER_URL (see
 * docs/SETUP.md); skipped without it.
 */
import { modelBindings, partDef, type BoardDef, type Project } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type ModelView } from "@iotsprout/sim-core";
import { beforeAll, describe, expect, it } from "vitest";
import { inputCommands, liveFrame, PinTracker, type LiveFrame } from "../canvas/live";
import { exampleById, EXAMPLES } from "./examples";

const URL_ = process.env.COMPILER_URL;
const firmware = new Map<string, { hex?: string; bin?: string }>();

/** Runs firmware against a circuit the way the playground does, on a fake 16 ms clock. */
function simulate(fw: { hex?: string; bin?: string }, getProject: () => Project) {
  const tracker = new PinTracker();
  let t = 0;
  let serial = "";
  let devices: Record<string, ModelView> = {};
  const queue: (() => void)[] = [];
  let last: LiveFrame | undefined;
  const host: SimulationHost = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "serial") serial += m.text;
      if (m.type === "devices") devices = m.views;
      if (m.type === "error") throw new Error(m.message);
      if (m.type === "modes") tracker.setModes(m);
      if (m.type !== "pins") return;
      tracker.apply(m.changes, m.ms);
      const frame = liveFrame(getProject(), tracker);
      for (const cmd of inputCommands(last?.resolution, frame.resolution)) host.handle(cmd);
      last = frame;
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
  );
  const p = getProject();
  host.handle({
    type: "load",
    ...fw,
    board: partDef(p.board).board!.engine as Exclude<BoardDef["engine"], "esp32">,
    models: modelBindings(p),
  });
  return {
    /** Advances by about `ms` simulated milliseconds and returns the latest frame. */
    run(ms: number) {
      for (let i = 0; i < Math.ceil(ms / 16); i++) {
        t += 16;
        queue.shift()?.();
      }
      return last!;
    },
    get serial() {
      return serial;
    },
    send: (text: string) => host.handle({ type: "serialIn", text }),
    input: (part: string, name: string, value: string | number | boolean) =>
      host.handle({ type: "input", part, name, value }),
    get devices() {
      return devices;
    },
    tracker,
  };
}

const project = (id: string) => structuredClone(exampleById(id)!.project);
const sim = (id: string, p = project(id)) => simulate(firmware.get(id)!, () => p);

// Each test simulates several seconds of the board, which takes longer than that on slow CI.
describe.skipIf(!URL_)("starter examples compile and run", { timeout: 60_000 }, () => {
  beforeAll(async () => {
    // One at a time: the CI compiler has 2 slots and turns away requests that queue too long.
    for (const e of EXAMPLES) {
      const res = await fetch(new URL("/compile", URL_), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: e.project.code,
          board: partDef(e.project.board).board!.fqbn,
        }),
      });
      const body = (await res.json()) as { ok: boolean; hex?: string; bin?: string; log: string };
      if (!body.ok || !(body.hex || body.bin))
        throw new Error(
          `${e.id} failed to compile (HTTP ${res.status}):\n${body.log ?? JSON.stringify(body)}`,
        );
      firmware.set(e.id, { hex: body.hex ?? undefined, bin: body.bin ?? undefined });
    }
  }, 300_000);

  it("Blink turns the LED on and off once a second", () => {
    const s = sim("blink");
    expect(s.run(500).props.led1?.value).toBe(true);
    expect(s.run(1000).props.led1?.value).toBe(false);
    expect(s.run(1000).props.led1?.value).toBe(true);
  });

  it("Button lights the LED only while pressed", () => {
    const p = project("button");
    const s = sim("button", p);
    expect(s.run(100).props.led1?.value).toBe(false);
    p.parts = p.parts.map((x) =>
      x.id === "btn1" ? { ...x, props: { ...x.props, pressed: true } } : x,
    );
    expect(s.run(100).props.led1?.value).toBe(true);
  });

  it("Fade lights the LED with a PWM duty that rises and falls", () => {
    const s = sim("fade");
    const widths: number[] = [];
    for (let i = 0; i < 30; i++) {
      const f = s.run(100);
      const w = s.tracker.pulseWidth("D9");
      if (w !== undefined && f.props.led1?.value) widths.push(w);
    }
    // ~490 Hz PWM: a ~2 ms period, so the HIGH pulse runs from near 0 to near 2 ms.
    expect(Math.min(...widths)).toBeLessThan(0.6);
    expect(Math.max(...widths)).toBeGreaterThan(1.4);
  });

  it("Serial prints a greeting and a counter, and echoes input", () => {
    const s = sim("serial");
    s.run(1200);
    expect(s.serial).toContain("Hello from IoTSprout!");
    expect(s.serial).toMatch(/count = 0\r\ncount = 1\r\n/);
    s.send("hi\n");
    s.run(1500);
    expect(s.serial).toContain("You sent: hi");
  });

  it("Potentiometer prints the knob position", () => {
    const p = project("potentiometer");
    const s = sim("potentiometer", p);
    s.run(300);
    const last = () => Number(s.serial.trim().split(/\r?\n/).at(-1));
    expect(Math.abs(last() - 512)).toBeLessThan(25);
    p.parts = p.parts.map((x) => (x.id === "pot1" ? { ...x, props: { value: 100 } } : x));
    s.run(300);
    expect(Math.abs(last() - 100)).toBeLessThan(25);
  });

  it("Servo sweeps across its range", () => {
    const s = sim("servo");
    const angles: number[] = [];
    for (let i = 0; i < 50; i++) {
      const a = s.run(100).props.servo1?.angle;
      if (typeof a === "number") angles.push(a);
    }
    expect(Math.min(...angles)).toBeLessThan(20);
    expect(Math.max(...angles)).toBeGreaterThan(160);
  });

  it("Buzzer melody plays several different notes", () => {
    const s = sim("melody");
    const notes = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const hz = s.run(100).tones.bz1;
      if (hz) notes.add(Math.round(hz / 10) * 10);
    }
    // C4, G4, A4, F4, E4, D4 (rounded to 10 Hz)
    expect(notes.size).toBeGreaterThanOrEqual(5);
    for (const hz of [260, 390, 440]) expect(notes).toContain(hz);
  });

  it("Traffic light shows green, then yellow, then red, one at a time", () => {
    const s = sim("traffic-light");
    const lit = () => {
      const f = s.run(0);
      return ["led1", "led2", "led3"].filter((id) => f.props[id]?.value);
    };
    s.run(1500);
    expect(lit()).toEqual(["led3"]); // green on pin 11
    s.run(2000);
    expect(lit()).toEqual(["led2"]); // yellow on pin 12
    s.run(1000);
    expect(lit()).toEqual(["led1"]); // red on pin 13
  });

  const text = (chars: unknown, cols: number, row: number) =>
    String.fromCharCode(...(chars as Uint8Array).slice(row * cols, row * cols + cols));

  it("LCD shows the greeting and counts the uptime", () => {
    const s = sim("lcd");
    s.run(1500);
    const lcd = s.devices.lcd1!;
    expect(lcd.backlight).toBe(true);
    expect(text(lcd.characters, 16, 0)).toBe("Hello, IoTSprout");
    expect(text(lcd.characters, 16, 1)).toMatch(/^Uptime: 1 s/);
  });

  it("OLED draws text and shapes", () => {
    const s = sim("oled");
    s.run(1500);
    expect(s.serial).toContain("Drawn");
    const px = s.devices.oled1!.pixels as Uint8Array;
    const at = (x: number, y: number) => px[y * 128 + x];
    expect(at(96, 40)).toBe(1); // centre of the filled circle
    expect(at(0, 24)).toBe(1); // corner of the rectangle
    expect(at(30, 40)).toBe(0); // inside the rectangle's outline
    expect(px.reduce((a, b) => a + b, 0)).toBeGreaterThan(500);
  });

  it("Keypad prints the keys pressed on the canvas", () => {
    const p = project("keypad");
    const s = sim("keypad", p);
    s.run(200);
    for (const key of ["7", "#", "A"]) {
      s.input("kp1", "pressed", key);
      s.run(150);
      s.input("kp1", "pressed", "");
      s.run(150);
    }
    expect(s.serial).toMatch(/Key: 7\r\nKey: #\r\nKey: A\r\n/);
  });

  it("IR remote buttons arrive as NEC commands", () => {
    const s = sim("ir-remote");
    s.run(200);
    s.input("remote1", "press", 0xa2); // the remote's power key
    s.run(150);
    s.input("remote1", "press", -1);
    s.run(150);
    s.input("remote1", "press", 0x30); // key 1
    s.run(150);
    s.input("remote1", "press", -1);
    s.run(150);
    expect(s.serial).toMatch(/Command: 0xA2\r\nCommand: 0x30\r\n/);
  });

  it("DHT22 reads the values set on the sensor", () => {
    const s = sim("dht22");
    s.run(2600);
    expect(s.serial).toContain("Temperature: 24.0 C  Humidity: 40.0 %");
    s.input("dht1", "temperature", -5.5);
    s.input("dht1", "humidity", 87);
    s.run(2200);
    expect(s.serial).toContain("Temperature: -5.5 C  Humidity: 87.0 %");
  });

  it("DHT11 reads whole degrees and percent", () => {
    const s = sim("dht11");
    s.run(2600);
    expect(s.serial).toContain("Temperature: 24 C  Humidity: 40 %");
    s.input("dht1", "temperature", 31.4);
    s.input("dht1", "humidity", 66.6);
    s.run(2200);
    expect(s.serial).toContain("Temperature: 31 C  Humidity: 67 %");
  });

  it("DS18B20 is found on the 1-Wire bus and reads the temperature set on it", () => {
    const s = sim("ds18b20");
    s.run(2000);
    expect(s.serial).toContain("Sensors found: 1");
    expect(s.serial).toContain("Temperature: 22.00 C");
    s.input("ds1", "temperature", -10.125);
    s.run(2000);
    expect(s.serial).toContain("Temperature: -10.13 C");
  });

  it("Soil moisture prints the percentage and asks for water when dry", () => {
    const s = sim("soil-moisture");
    s.run(600);
    expect(s.serial).toMatch(/Moisture: (29|30|31) % \(raw \d+\)\r\n/);
    s.input("soil1", "moisture", 10);
    s.run(600);
    expect(s.serial).toMatch(/Moisture: (9|10|11) % \(raw \d+\) water me!/);
    expect(s.tracker.board().outputs.D13).toBe(true);
  });

  it("Touch toggles the LED on each tap", () => {
    const s = sim("ttp223");
    s.run(100);
    s.input("touch1", "touched", true);
    s.run(100);
    s.input("touch1", "touched", false);
    s.run(100);
    expect(s.serial).toBe("Touched: LED on\r\n");
    s.input("touch1", "touched", true);
    s.run(100);
    expect(s.serial).toContain("Touched: LED off");
  });

  it("Line tracker steers toward the line", () => {
    const s = sim("line-sensor");
    s.run(400);
    expect(s.serial).toContain("010 straight");
    s.input("line1", "line2", false);
    s.input("line1", "line3", true);
    s.run(400);
    expect(s.serial.trim().split(/\r?\n/).at(-1)).toBe("001 turn right");
  });

  it("Ultrasonic prints the distance set on the sensor", () => {
    const s = sim("ultrasonic");
    s.run(600);
    // Whole microseconds and printing rounded to the cm: allow 1 cm either way.
    const last = () =>
      Number(/Distance: (\d+) cm/.exec(s.serial.trim().split(/\r?\n/).at(-1)!)?.[1]);
    expect(Math.abs(last() - 100)).toBeLessThanOrEqual(1);
    s.input("sonar1", "distance", 37);
    s.run(600);
    expect(Math.abs(last() - 37)).toBeLessThanOrEqual(1);
  });

  it("NeoPixel ring shows a rainbow that moves", () => {
    const s = sim("neopixel");
    s.run(300);
    const colours = () =>
      (s.devices.ring1!.pixels as { r: number; g: number; b: number }[]).map(
        (p) => `${p.r.toFixed(2)},${p.g.toFixed(2)},${p.b.toFixed(2)}`,
      );
    const a = colours();
    expect(a).toHaveLength(16);
    expect(new Set(a).size).toBeGreaterThan(8); // many hues at once
    s.run(300);
    expect(colours()).not.toEqual(a);
  });

  it("Stepper turns one way, then back", () => {
    const s = sim("stepper");
    const angles: number[] = [];
    for (let i = 0; i < 50; i++) {
      s.run(100);
      angles.push(Number(s.devices.motor1!.angle));
    }
    // 200 steps at 60 rpm take 1 s, so 100 ms samples land about 36° apart, and the shaft
    // returns to 0° between turns. Going up means clockwise, down counter-clockwise.
    for (const quarter of [90, 180, 270])
      expect(angles.some((a) => Math.abs(a - quarter) < 25)).toBe(true);
    const moves = angles.slice(1).map((a, i) => a - angles[i]!);
    expect(moves.some((d) => d > 30 && d < 42)).toBe(true);
    expect(moves.some((d) => d < -30 && d > -42)).toBe(true);
    expect(s.serial).toMatch(/clockwise\r\ncounter-clockwise\r\n/);
  });

  it("DC motor follows the L293D: full and half speed, backward, braked", () => {
    const s = sim("dc-motor");
    const speeds: string[] = [];
    for (let i = 0; i < 70; i++) {
      s.run(100);
      const v = String(s.devices.motor1?.speed ?? "");
      if (speeds.at(-1) !== v) speeds.push(v);
    }
    expect(speeds).toContain("+200 rpm");
    expect(speeds).toContain("-200 rpm");
    expect(speeds.some((v) => /^\+(9\d|10\d) rpm$/.test(v))).toBe(true); // PWM 128 ≈ half
    expect(speeds).toContain("0 rpm");
    expect(s.serial).toMatch(/forward 255\r\nforward 128\r\nbackward 255\r\nbrake/);
  });

  it("L298N runs motor A at the ENA duty and motor B full speed through its jumper", () => {
    const s = sim("l298n");
    s.run(800);
    expect(Number(String(s.devices.motorA!.speed).replace(" rpm", ""))).toBeCloseTo(50, -1);
    expect(s.devices.motorB!.speed).toBe("+200 rpm");
    s.run(1500);
    expect(s.devices.motorA!.speed).toBe("+200 rpm");
    s.run(1500);
    expect(s.devices.motorA!.speed).toBe("-200 rpm");
    expect(s.devices.motorB!.speed).toBe("-200 rpm");
    expect(s.devices.drv1).toEqual({ power: true });
  });

  it("TB6612FNG runs both motors forward, B at half speed, then spins and stands by", () => {
    const s = sim("tb6612");
    s.run(1000);
    expect(s.devices.motorA!.speed).toBe("+200 rpm");
    expect(Number(String(s.devices.motorB!.speed).replace(" rpm", ""))).toBeCloseTo(100, -1);
    expect(s.devices.tb1).toMatchObject({ standby: false, speedA: "+100%" });
    s.run(1500);
    expect(s.devices.motorB!.speed).toBe("-200 rpm");
    s.run(1000);
    expect(s.devices.tb1).toMatchObject({ standby: true, speedA: "0%" });
    expect(s.serial).toContain("standby");
  });

  it("PCA9685 sets two servos' angles over I2C at 50 Hz", () => {
    const s = sim("pca9685");
    s.run(1400);
    expect(s.devices.pca1).toMatchObject({ frequency: "50 Hz", led0: true, led1: true });
    expect(s.serial).toContain("servo 0 at 90");
    // 90° and its mirror, within the 12-bit count's rounding.
    expect(Math.abs(Number(s.devices.servo0!.angle) - 90)).toBeLessThanOrEqual(1);
    expect(Math.abs(Number(s.devices.servo1!.angle) - 90)).toBeLessThanOrEqual(1);
    s.run(400);
    expect(Number(s.devices.servo0!.angle)).toBeGreaterThan(115);
    expect(Number(s.devices.servo1!.angle)).toBeLessThan(65);
  });

  it("the ESC arms at minimum throttle and then follows the pulse width", () => {
    const s = sim("esc");
    s.run(1000);
    expect(s.devices.esc1).toMatchObject({ state: "disarmed", throttle: "0%" });
    s.run(1400);
    expect(s.serial).toContain("armed");
    expect(s.devices.esc1).toMatchObject({ state: "armed" });
    s.run(2400);
    expect(s.serial).toContain("throttle 30%");
    expect(String(s.devices.esc1!.throttle)).toMatch(/^(30|40)%$/);
  });

  it("28BYJ-48 turns a quarter turn in 1.5 s at 10 rpm, with two coil LEDs lit", () => {
    const s = sim("uln2003");
    s.run(1500);
    const v = s.devices.step1!;
    expect(Number(v.angle)).toBeGreaterThan(80);
    expect(Number(v.angle)).toBeLessThan(100);
    expect([v.ledA, v.ledB, v.ledC, v.ledD].filter(Boolean)).toHaveLength(2);
    expect(s.serial).toContain("full steps: one turn forward");
  });

  // Pixel codes: 0 black, 1 white, 2 red, 3 green, 4 blue, 5 yellow, 6 orange.
  it.each([
    [
      "epaper-213-bwr",
      122,
      [
        [61, 125, 0],
        [61, 30, 2],
        [5, 5, 1],
      ],
    ],
    [
      "epaper-290-bwr",
      128,
      [
        [64, 148, 0],
        [64, 30, 2],
        [5, 5, 1],
      ],
    ],
    [
      "epaper-420",
      400,
      [
        [200, 150, 0],
        [200, 0, 0],
        [5, 5, 1],
      ],
    ],
    [
      "epaper-750",
      800,
      [
        [400, 240, 0],
        [100, 100, 1],
      ],
    ],
    [
      "epaper-565",
      600,
      [
        [30, 200, 0],
        [190, 200, 3],
        [270, 200, 4],
        [350, 200, 2],
        [430, 200, 5],
        [510, 200, 6],
        [10, 10, 1],
      ],
    ],
  ] as const)("%s shows its picture once it refreshes", (id, width, expected) => {
    const s = sim(id);
    for (let i = 0; i < 30 && !s.serial.includes("Refreshing"); i++) s.run(500);
    s.run(100);
    expect(s.serial).toContain("Refreshing");
    const pixels = (s.devices.epd1 as { pixels: Uint8Array }).pixels;
    for (const [x, y, code] of expected) expect(pixels[y * width + x], `${x},${y}`).toBe(code);
  });

  it("Pico blink runs on the RP2040 and blinks both LEDs", () => {
    const s = sim("pico-blink");
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const f = s.run(100);
      seen.add(`${f.props.led1?.value}/${f.props.uno?.ledBuiltIn}`);
    }
    expect(seen).toEqual(new Set(["true/true", "false/false"]));
    expect(s.serial).toMatch(/on\r\noff\r\n/);
  });

  it("LED matrix draws the smiley with LedControl", () => {
    const s = sim("max7219-matrix");
    for (let i = 0; i < 20 && !s.serial.includes("smiley"); i++) s.run(100);
    s.run(100);
    const px = (s.devices.mx1 as { pixels: Uint8Array }).pixels;
    const rows = Array.from({ length: 8 }, (_, r) =>
      Array.from(px.subarray(r * 8, r * 8 + 8), (v) => (v ? "#" : ".")).join(""),
    );
    expect(rows[0]).toBe("..####..");
    expect(rows[2]).toBe("#.#..#.#");
    expect(px[2]).toBe(9); // intensity 8
  });

  it("LED matrix 4-in-1 scrolls the text across all four modules", () => {
    const s = sim("max7219-matrix-4");
    const lit = () => {
      const px = (s.devices.mx1 as { pixels: Uint8Array }).pixels;
      const cols = new Set<number>();
      px.forEach((v, i) => v && cols.add(i % 32));
      return [...cols];
    };
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      s.run(100);
      for (const c of lit()) seen.add(Math.floor(c / 8));
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]));
  });

  it("TM1637 shows mm:ss with the colon blinking", () => {
    const s = sim("tm1637");
    const colons = new Set<boolean>();
    for (let i = 0; i < 25; i++)
      colons.add(s.run(100) && (s.devices.disp1 as { colon: boolean }).colon);
    expect(colons).toEqual(new Set([true, false]));
    expect(s.serial).toContain("time 2\r\n");
    // 00:0x: the first digit is a zero, all of a–f lit and g dark.
    const v = s.devices.disp1 as Record<string, boolean>;
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => v[`s0${k}`])).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it("RFID reader prints the card's UID and block 4 once the card is presented", () => {
    const p = project("mfrc522");
    const s = sim("mfrc522", p);
    s.run(800);
    expect(s.serial).toContain("Present a card");
    expect(s.serial).not.toContain("Card UID");
    s.input("rfid1", "card", true);
    s.run(800);
    expect(s.serial).toContain("Card UID: DE AD BE EF\r\nBlock 4: Hello, IoT!\r\n");
  });

  const lastLine = (s: { serial: string }) => s.serial.trim().split(/\r?\n/).at(-1)!;

  it("VL53L0X and VL53L1X print the distance the canvas sets", () => {
    const a = sim("vl53l0x");
    a.run(500);
    expect(lastLine(a)).toBe("500");
    a.input("tof1", "distance", 812);
    a.run(300);
    expect(lastLine(a)).toBe("812");
    const b = sim("vl53l1x");
    b.run(600);
    expect(lastLine(b)).toBe("1500 range valid");
  });

  it.each(["qmc5883l", "hmc5883l"])("%s prints the heading set on the canvas", (id) => {
    const s = sim(id);
    s.run(500);
    expect(Number(lastLine(s).split(" ")[3])).toBeCloseTo(30, 0);
    s.input("mag1", "heading", 200);
    s.run(400);
    expect(Number(lastLine(s).split(" ")[3])).toBeCloseTo(200, 0);
  });

  it("MS5837 prints the depth, INA219 the battery, TCS34725 the colour", () => {
    const d = sim("ms5837");
    d.run(800);
    expect(Number(lastLine(d).split(" ")[2])).toBeCloseTo(1.5, 1);
    const p = sim("ina219");
    p.run(400);
    const [v, , ma] = lastLine(p).split(" ").map(Number);
    expect(v).toBeCloseTo(7.4, 1);
    expect(ma).toBeCloseTo(350, -1);
    const c = sim("tcs34725");
    c.run(600);
    expect(lastLine(c).split(" ").at(-1)).toBe("red");
    expect(c.devices.rgb1).toEqual({ swatch: "rgb(220, 30, 30)" });
  });

  it("robot inputs: obstacle, bumper, encoder turns and the QTR line", () => {
    const s = sim("robot-inputs");
    s.run(400);
    let f = lastLine(s).split(" ");
    expect(f.slice(0, 3)).toEqual(["clear", "open", "0"]);
    expect(Number(f[6])).toBeGreaterThan(2000); // sensor 4 over the line
    expect(Number(f[3])).toBeLessThan(400);
    s.input("ir1", "distance", 5);
    s.input("bump1", "pressed", true);
    s.input("enc1", "turn", 1);
    s.run(400);
    f = lastLine(s).split(" ");
    expect(f.slice(0, 3)).toEqual(["obstacle", "pressed", "40"]);
  });

  it("RC receiver: PPM on the Uno, SBUS with failsafe on the Mega", () => {
    const a = sim("rc-ppm");
    a.run(400);
    const c = lastLine(a).split(" ").map(Number);
    expect(Math.abs(c[0]! - 1200)).toBeLessThanOrEqual(8);
    expect(Math.abs(c[1]! - 1800)).toBeLessThanOrEqual(8);
    const b = sim("rc-sbus");
    b.run(400);
    expect(lastLine(b)).toBe("1500 1500 1000 1500 ok");
    b.input("rx1", "connected", false);
    b.run(300);
    expect(lastLine(b)).toMatch(/failsafe$/);
  });

  it("wind sensor and lidar", () => {
    const w = sim("wind-sensor");
    w.run(2200);
    // 24 km/h is 10 closures a second; speeds between steps of 2.4 km/h alias (whole counts).
    expect(lastLine(w)).toBe("24.0 km/h from 225.0");
    const l = sim("rplidar");
    l.run(800);
    expect(l.serial).toContain("health 0");
    const r = lastLine(l).split(" ").map(Number);
    expect(r[0]).toBeCloseTo(2000, -1);
    expect(r[1]).toBeCloseTo(1500, -1);
  });

  it.each(["arduino-nano", "arduino-mega"] as const)(
    "the beginner examples run unchanged on the %s",
    async (board) => {
      for (const id of ["blink", "button", "potentiometer", "traffic-light"]) {
        const p = project(id);
        p.board = board;
        p.parts = p.parts.map((x) => (x.id === "uno" ? { ...x, type: board } : x));
        const req = () =>
          fetch(new URL("/compile", URL_), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ code: p.code, board: partDef(board).board!.fqbn }),
          });
        // The tests before this one block the event loop for minutes, so the pooled keep-alive
        // socket can be one the compiler already closed ("other side closed"): retry once.
        const res = await req().catch(req);
        const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
        expect(body.ok, body.log).toBe(true);
        const s = simulate({ hex: body.hex }, () => p);
        if (id === "blink") {
          expect(s.run(500).props.led1?.value).toBe(true);
          expect(s.run(1000).props.led1?.value).toBe(false);
        } else if (id === "button") {
          expect(s.run(100).props.led1?.value).toBe(false);
          p.parts = p.parts.map((x) =>
            x.id === "btn1" ? { ...x, props: { ...x.props, pressed: true } } : x,
          );
          expect(s.run(100).props.led1?.value).toBe(true);
        } else if (id === "potentiometer") {
          s.run(300);
          // The last complete line: at 9600 baud the next one may be half sent.
          const lines = s.serial.split("\r\n").slice(0, -1);
          expect(Math.abs(Number(lines.at(-1)) - 512)).toBeLessThan(25);
        } else {
          s.run(1500);
          expect(["led1", "led2", "led3"].filter((x) => s.run(0).props[x]?.value)).toEqual([
            "led3",
          ]);
        }
      }
    },
  );
});
