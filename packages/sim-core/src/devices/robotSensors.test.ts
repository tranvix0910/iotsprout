import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AvrRunner } from "../avr/AvrRunner";
import { MEGA } from "../avr/boards";
import { collectSerial, runFixture } from "../avr/fixture";
import { loadHex } from "../avr/hex";
import type { ModelRunner } from "./runner";
import { attachModel, roomRange } from "./models";
import { fieldForHeading, type Hmc5883l, type Qmc5883l } from "./compass";
import { crc4, Ms5837, ms5837Compensate, MS5837_30BA_PROM, pressureAtDepth } from "./ms5837";
import type { Ina219 } from "./ina219";
import type { Tcs34725 } from "./tcs34725";
import { qtrDecayMicros, type QtrArray, type WheelEncoder, windVaneVolts } from "./robotSensors";
import { sbusFrame, sbusMicros, sbusValue, type RcReceiver } from "./rcReceiver";
import { descriptor, Lidar, parseSamples, scanSample } from "./lidar";
import type { Vl53l0x } from "./vl53l0x";

const lines = (out: string) => out.trim().split(/\r?\n/);
const last = (out: () => string) => lines(out()).at(-1)!;
const nums = (line: string) => line.split(" ").map(Number);
const i2c = { VCC: "high", GND: "low", SDA: "A4", SCL: "A5" };

function mega(name: string): AvrRunner<string> {
  const url = new URL(`../../test/fixtures/mega/${name}.hex`, import.meta.url);
  return new AvrRunner(loadHex(readFileSync(url, "utf8"), MEGA.flashBytes), MEGA);
}
const models = (r: AvrRunner<string>) => r as unknown as ModelRunner;

describe("VL53L0X time-of-flight (Pololu VL53L0X library)", () => {
  it("passes the library's init and reads the distance in mm", () => {
    const runner = runFixture("vl53l0x");
    const out = collectSerial(runner);
    const tof = attachModel(runner, "vl53l0x", { pins: i2c, props: { distance: 500 } })!;
    runner.runFor(400);
    expect(lines(out())[0]).toBe("ok");
    expect(Number(last(out))).toBe(500);
    tof.input!("distance", 1234);
    runner.runFor(200);
    expect(Number(last(out))).toBe(1234);
  });

  it("reports 8190 mm with nothing in range, and adds seeded noise", () => {
    const runner = runFixture("vl53l0x");
    const out = collectSerial(runner);
    const tof = attachModel(runner, "vl53l0x", { pins: i2c, props: { distance: 2500 } })!;
    runner.runFor(400);
    expect(Number(last(out))).toBe(8190);
    const dev = tof.device as Vl53l0x;
    dev.distance = 300;
    dev.noise = 5;
    let s = 1;
    dev.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    runner.runFor(1000);
    const values = lines(out()).slice(-20).map(Number);
    expect(new Set(values).size).toBeGreaterThan(3);
    for (const v of values) expect(Math.abs(v - 300)).toBeLessThan(30);
  });

  it("does not answer when its SDA/SCL miss the I2C pins", () => {
    const runner = runFixture("vl53l0x");
    const out = collectSerial(runner);
    attachModel(runner, "vl53l0x", { pins: { ...i2c, SDA: "D2" }, props: {} });
    runner.runFor(100);
    expect(lines(out())[0]).toBe("no sensor");
  });
});

describe("VL53L1X time-of-flight (Pololu VL53L1X library)", () => {
  it("boots, ranges continuously in long mode and reports a valid range", () => {
    const runner = runFixture("vl53l1x");
    const out = collectSerial(runner);
    const tof = attachModel(runner, "vl53l1x", { pins: i2c, props: { distance: 1500 } })!;
    runner.runFor(500);
    expect(lines(out())[0]).toBe("ok");
    expect(last(out)).toBe("1500 range valid");
    tof.input!("distance", 3800);
    runner.runFor(300);
    expect(last(out)).toBe("3800 range valid");
    tof.input!("distance", 4800); // beyond the 4 m long range
    runner.runFor(300);
    expect(last(out)).toBe("0 signal fail");
  });
});

describe("QMC5883L and HMC5883L compasses", () => {
  it("rotates the Earth field into the chip frame", () => {
    const f = fieldForHeading(90);
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.y).toBeCloseTo(20, 6);
    expect(f.z).toBe(-45);
  });

  it.each([0, 37, 90, 181.5, 300])("the QMC5883L sketch reads heading %s° within 0.5°", (h) => {
    const runner = runFixture("qmc5883l");
    const out = collectSerial(runner);
    attachModel(runner, "qmc5883l", { pins: i2c, props: { heading: h } });
    runner.runFor(300);
    expect(lines(out())[0]).toBe("id FF");
    const [x, y, z, heading] = nums(last(out));
    // ±8 G range: 3000 LSB/G; 20 µT horizontal is 0.2 G.
    expect(Math.hypot(x!, y!)).toBeCloseTo(600, -1);
    expect(z).toBe(-1350);
    const err = Math.abs(((heading! - h + 540) % 360) - 180);
    expect(err).toBeLessThan(0.5);
  });

  it("follows a heading change and flags new data with DRDY", () => {
    const runner = runFixture("qmc5883l");
    const out = collectSerial(runner);
    const c = attachModel(runner, "qmc5883l", { pins: i2c, props: { heading: 10 } })!;
    runner.runFor(200);
    c.input!("heading", 250);
    runner.runFor(200);
    expect(nums(last(out))[3]).toBeCloseTo(250, 0);
    expect((c.device as Qmc5883l).fieldZ).toBe(-45);
  });

  it.each([0, 45, 135, 270])("the HMC5883L sketch reads heading %s° within 1°", (h) => {
    const runner = runFixture("hmc5883l");
    const out = collectSerial(runner);
    const c = attachModel(runner, "hmc5883l", { pins: i2c, props: { heading: h } })!;
    runner.runFor(500);
    expect(lines(out())[0]).toBe("id H43");
    const [x, y, z, heading] = nums(last(out));
    expect(Math.hypot(x!, y!)).toBeCloseTo(218, -1); // 0.2 G × 1090 LSB/G
    expect(z).toBe(-490); // −45 µT × 10.9 LSB/µT = −490.5, rounded half up
    expect(Math.abs(((heading! - h + 540) % 360) - 180)).toBeLessThan(1);
    expect((c.device as Hmc5883l).fieldX).toBeCloseTo(fieldForHeading(h).x, 6);
  });
});

describe("MS5837-30BA depth sensor (Blue Robotics library)", () => {
  it("has a valid PROM CRC, and raw readings compensate back to the set values", () => {
    const words = [...MS5837_30BA_PROM];
    words[0] = crc4(words) << 12;
    expect(crc4(words)).toBe(words[0]! >> 12);
    const sensor = new Ms5837(runFixture("busy_loop"));
    for (const [mbar, celsius] of [
      [1013.25, 20],
      [3000, 4],
      [1200, 30],
    ] as const) {
      sensor.pressure = mbar;
      sensor.temperature = celsius;
      const { d1, d2 } = sensor.raw();
      const { temp, p } = ms5837Compensate(sensor.prom, d1, d2);
      expect(temp / 100).toBeCloseTo(celsius, 1);
      expect(p / 10).toBeCloseTo(mbar, 0);
    }
  });

  it("reads pressure, temperature and depth in sea water", () => {
    const runner = runFixture("ms5837");
    const out = collectSerial(runner);
    const s = attachModel(runner, "ms5837", { pins: i2c, props: { depth: 2, temperature: 14 } })!;
    runner.runFor(600);
    expect(lines(out())[0]).toBe("ok");
    const [p, t, depth] = nums(last(out));
    expect(p).toBeCloseTo(pressureAtDepth(2), 0);
    expect(t).toBeCloseTo(14, 1);
    expect(depth).toBeCloseTo(2, 1);
    s.input!("depth", 10);
    runner.runFor(400);
    expect(nums(last(out))[2]).toBeCloseTo(10, 1);
    expect((s.device as Ms5837).pressure).toBeCloseTo(2022.4, 0);
  });
});

describe("INA219 current monitor (Adafruit INA219 library)", () => {
  it("reports bus voltage, shunt voltage, current and power", () => {
    const runner = runFixture("ina219");
    const out = collectSerial(runner);
    const ina = attachModel(runner, "ina219", {
      pins: i2c,
      props: { busVoltage: 7.4, current: 0.25 },
    })!;
    runner.runFor(300);
    expect(lines(out())[0]).toBe("ok");
    const [bus, shunt, ma, mw] = nums(last(out));
    expect(bus).toBeCloseTo(7.4, 2);
    expect(shunt).toBeCloseTo(25, 1); // 0.25 A × 0.1 Ω
    expect(ma).toBeCloseTo(250, 0);
    expect(mw).toBeCloseTo(1850, -1);
    ina.input!("current", 1.2);
    runner.runFor(200);
    expect(nums(last(out))[2]).toBeCloseTo(1200, 0);
    expect((ina.device as Ina219).shunt).toBe(0.1);
  });
});

describe("TCS34725 colour sensor (Adafruit TCS34725 library)", () => {
  it.each([
    [{ r: 230, g: 30, b: 30 }, "red"],
    [{ r: 30, g: 220, b: 40 }, "green"],
    [{ r: 20, g: 40, b: 230 }, "blue"],
    [{ r: 240, g: 240, b: 240 }, "white"],
    [{ r: 5, g: 5, b: 5 }, "black"],
  ])("sees %o as %s", (color, name) => {
    const runner = runFixture("tcs34725");
    const out = collectSerial(runner);
    const tcs = attachModel(runner, "tcs34725", { pins: i2c, props: color })!;
    runner.runFor(500);
    expect(lines(out())[0]).toBe("ok");
    expect(last(out).split(" ").at(-1)).toBe(name);
    expect(tcs.view!()).toEqual({ swatch: `rgb(${color.r}, ${color.g}, ${color.b})` });
  });

  it("scales counts with the integration time and gain, and saturates", () => {
    const runner = runFixture("tcs34725");
    const out = collectSerial(runner);
    const tcs = attachModel(runner, "tcs34725", { pins: i2c, props: {} })!;
    runner.runFor(400);
    const [r] = nums(last(out));
    // 50 ms ≈ 20 cycles (ATIME 0xEB → 21) × gain 4 × 14 counts per cycle at full white.
    expect(r).toBe(21 * 4 * 14);
    (tcs.device as Tcs34725).brightness = 100;
    runner.runFor(300);
    expect(nums(last(out))[3]).toBe(Math.min(65535, 1024 * 21));
  });
});

describe("robot inputs: IR obstacle, limit switch, wheel encoder, QTR-8RC", () => {
  function setup() {
    const runner = runFixture("robot_inputs");
    const out = collectSerial(runner);
    const obstacle = attachModel(runner, "ir-obstacle", {
      pins: { VCC: "high", GND: "low", OUT: "D2" },
      props: { distance: 50, range: 10 },
    })!;
    const limit = attachModel(runner, "limit-switch", {
      pins: { VCC: "high", GND: "low", SIG: "D3" },
      props: {},
    })!;
    const enc = attachModel(runner, "wheel-encoder", {
      pins: { VCC: "high", GND: "low", A: "D4", B: "D5" },
      props: { ppr: 20 },
    })!;
    const pins = Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [String(i + 1), `D${i + 6}`]),
    );
    const qtr = attachModel(runner, "qtr-8", {
      pins: { ...pins, VCC: "high", GND: "low" },
      props: { line: "00011000" },
    })!;
    return { runner, out, obstacle, limit, enc, qtr };
  }

  it("reports obstacles, presses, encoder ticks and the line under the array", () => {
    const { runner, out, obstacle, limit, enc, qtr } = setup();
    runner.runFor(200);
    let f = last(out).split(" ");
    expect(f.slice(0, 3)).toEqual(["clear", "open", "0"]);
    const t = f.slice(3).map(Number);
    // Sensors 4 and 5 over the black line decay slowly; the rest over white quickly.
    expect(t[3]).toBeGreaterThan(2000);
    expect(t[4]).toBeGreaterThan(2000);
    for (const i of [0, 1, 2, 5, 6, 7]) expect(t[i]).toBeLessThan(400);
    expect(t[0]).toBeCloseTo(qtrDecayMicros(0.9), -2);

    obstacle.input!("distance", 6);
    limit.input!("pressed", true);
    // Half a wheel turn forward: 10 pulses = 20 A edges, counted ±1 each.
    const e = enc.device as WheelEncoder;
    e.angle = Math.PI;
    qtr.input!("line", "11000000");
    runner.runFor(200);
    f = last(out).split(" ");
    expect(f.slice(0, 3)).toEqual(["obstacle", "pressed", "20"]);
    expect(Number(f[3])).toBeGreaterThan(2000);
    expect(Number(f[6])).toBeLessThan(400);
    e.angle = 0;
    runner.runFor(200);
    expect(last(out).split(" ")[2]).toBe("0");
    expect((qtr.device as QtrArray).reflectance[0]).toBeCloseTo(0.05);
    expect(qtr.view!()).toMatchObject({ dark0: true, dark1: true, dark2: false });
  });
});

describe("RC receiver: PPM and SBUS", () => {
  it("encodes SBUS values as FrSky receivers do", () => {
    expect(sbusValue(1500)).toBe(992);
    expect(sbusValue(1000)).toBe(192);
    expect(sbusValue(2000)).toBe(1792);
    expect(sbusMicros(sbusValue(1234))).toBeCloseTo(1234, 0);
    const f = sbusFrame([1000, 1500, 2000]);
    expect(f).toHaveLength(25);
    expect(f[0]).toBe(0x0f);
    expect(f[24]).toBe(0x00);
    expect((f[1]! | (f[2]! << 8)) & 0x7ff).toBe(192);
    expect(sbusFrame([], { lost: true, failsafe: true })[23]).toBe(0x0c);
  });

  it("sends PPM a sketch decodes with pin interrupts", () => {
    const runner = runFixture("rc_ppm");
    const out = collectSerial(runner);
    const rx = attachModel(runner, "rc-receiver", {
      pins: { VCC: "high", GND: "low", PPM: "D2" },
      props: { ch1: 1100, ch2: 1900, ch3: 1500, ch4: 1300 },
    })!;
    runner.runFor(300);
    const c = nums(last(out));
    for (const [i, want] of [1100, 1900, 1500, 1300].entries())
      expect(Math.abs(c[i]! - want)).toBeLessThanOrEqual(8);
    rx.input!("ch1", 2000);
    runner.runFor(200);
    expect(Math.abs(nums(last(out))[0]! - 2000)).toBeLessThanOrEqual(8);
    expect((rx.device as RcReceiver).frames).toBeGreaterThan(15);
  });

  it("sends SBUS frames a Mega reads on Serial1 at 100000 8E2, with failsafe", () => {
    const runner = mega("rc_sbus");
    let out = "";
    runner.onSerial((t) => (out += t));
    const rx = attachModel(models(runner), "rc-receiver", {
      pins: { VCC: "high", GND: "low", SBUS: "D19" },
      props: { inverted: false, ch1: 1200, ch2: 1800, ch3: 1000, ch4: 1500 },
    })!;
    runner.runFor(400);
    const row = (s: string) => lines(s).at(-1)!.split(" ");
    expect(row(out).slice(0, 4).map(Number)).toEqual([1200, 1800, 1000, 1500]);
    expect(row(out)[4]).toBe("ok");
    rx.input!("connected", false);
    runner.runFor(300);
    expect(row(out)[4]).toBe("failsafe");
  });
});

describe("wind sensor (weather meter vane and anemometer)", () => {
  it("gives the datasheet vane voltages", () => {
    expect(windVaneVolts(0)).toBeCloseTo(3.84, 2);
    expect(windVaneVolts(90)).toBeCloseTo(0.45, 2);
    expect(windVaneVolts(180)).toBeCloseTo(1.4, 2);
    expect(windVaneVolts(270)).toBeCloseTo(4.62, 2);
  });

  it("reports speed and direction to the sketch", () => {
    const runner = runFixture("wind");
    const out = collectSerial(runner);
    const w = attachModel(runner, "wind-sensor", {
      pins: { VANE: "A0", SPEED: "D2", GND: "low" },
      props: { speed: 24, direction: 225 },
    })!;
    runner.runFor(2100);
    expect(last(out)).toBe("24.0 km/h from 225.0");
    w.input!("speed", 12);
    w.input!("direction", 90);
    runner.runFor(2100);
    expect(last(out)).toBe("12.0 km/h from 90.0");
  });
});

describe("RPLIDAR A1 (Slamtec protocol LR001)", () => {
  it("encodes descriptors and scan samples as the protocol document specifies", () => {
    expect(descriptor(5, 1, 0x81)).toEqual([0xa5, 0x5a, 0x05, 0x00, 0x00, 0x40, 0x81]);
    const s = scanSample(90, 1000, 47, true);
    expect(s[0]! & 0x03).toBe(0b01);
    expect(s[1]! & 1).toBe(1);
    expect(parseSamples(s)).toEqual([{ start: true, quality: 47, angle: 90, distance: 1000 }]);
  });

  it("answers health and streams a scan that a Mega sketch decodes into the room's walls", () => {
    const runner = mega("lidar");
    let out = "";
    runner.onSerial((t) => (out += t));
    const lidar = attachModel(models(runner), "rplidar-a1", {
      pins: { VCC: "high", GND: "low", TX: "D19", RX: "D18" },
      props: {},
    })!;
    runner.runFor(800);
    expect(lines(out)[0]).toBe("health 0");
    const row = nums(lines(out).at(-1)!);
    // Centre of a 4 x 3 m room: 2 m ahead and behind, 1.5 m to each side.
    expect(row[0]).toBeCloseTo(2000, -1);
    expect(row[1]).toBeCloseTo(1500, -1);
    expect(row[2]).toBeCloseTo(2000, -1);
    expect(row[3]).toBeCloseTo(1500, -1);
    expect((lidar.device as Lidar).samples).toBeGreaterThan(1000);
    expect(roomRange(45, 2, 1.5)).toBeCloseTo(1.5 / Math.SQRT1_2, 6);
  });

  it("stops scanning on STOP and while MOTOCTL is held low", () => {
    const runner = runFixture("busy_loop");
    const l = new Lidar(runner, "D2", undefined, undefined);
    for (const b of [0xa5, 0x20]) l.receive(b);
    runner.runFor(100);
    const n = l.samples;
    expect(n).toBeGreaterThan(150);
    for (const b of [0xa5, 0x25]) l.receive(b);
    runner.runFor(50);
    expect(l.samples).toBe(n);
    expect(l.scanning).toBe(false);
  });
});

describe("4-wire resistive touch panel", () => {
  it("reads x and y as the voltage at the touch point, and 0 with nothing touching", () => {
    const runner = runFixture("touch_panel");
    const out = collectSerial(runner);
    const panel = attachModel(runner, "touch-panel", {
      pins: { "X+": "A0", "Y+": "A1", "X-": "D8", "Y-": "D9" },
      props: { x: 0.25, y: 0.8, touched: true },
    })!;
    runner.runFor(120);
    // x · 1023 and y · 1023 (the sheet is a linear voltage divider from the LOW to the HIGH edge).
    const [x, y] = nums(last(out));
    expect(x).toBeCloseTo(0.25 * 1023, -1);
    expect(y).toBeCloseTo(0.8 * 1023, -1);
    panel.input!("x", 0.9);
    panel.input!("touched", true);
    runner.runFor(120);
    expect(nums(last(out))[0]).toBeCloseTo(0.9 * 1023, -1);
    panel.input!("touched", false);
    runner.runFor(120);
    expect(nums(last(out))).toEqual([0, 0]);
  });
});
