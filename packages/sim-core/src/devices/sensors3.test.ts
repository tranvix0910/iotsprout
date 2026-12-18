import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Dht11, dht11Frame } from "./dht22";
import { DS18B20_CONVERSION_MS, Ds18b20, crc8, ds18b20Raw } from "./ds18b20";
import { attachModel } from "./models";
import { soilVolts, type LineSensor, type Ttp223 } from "./simpleSensors";

const lines = (out: string) => out.trim().split(/\r?\n/);

describe("DHT11 (DHT sensor library)", () => {
  it("sends whole % RH and °C with zero decimal bytes and a checksum", () => {
    expect(dht11Frame(23.6, 56.4)).toEqual([56, 0, 24, 0, 80]);
    // Clamped to the DHT11's 20–90 % RH and 0–50 °C range.
    expect(dht11Frame(-5, 5)).toEqual([20, 0, 0, 0, 20]);
    expect(dht11Frame(70, 99)).toEqual([90, 0, 50, 0, 140]);
  });

  it("is read by the library as whole numbers, and follows changed values", () => {
    const runner = runFixture("dht11");
    const out = collectSerial(runner);
    const dht = new Dht11(runner, "D2");
    dht.temperature = 23.4;
    dht.humidity = 56.7;
    runner.runFor(500);
    expect(out()).toBe("T=23.0 H=57.0\r\n");
    dht.temperature = 31;
    dht.humidity = 35;
    runner.runFor(2000);
    expect(lines(out()).at(-1)).toBe("T=31.0 H=35.0");
  });

  it("ignores a start pulse shorter than the DHT11's 18 ms", () => {
    // The DHT22 sketch pulls the line low for 1.1 ms only, so a DHT11 stays silent.
    const runner = runFixture("dht22");
    const out = collectSerial(runner);
    new Dht11(runner, "D2");
    runner.runFor(500);
    expect(out()).toBe("T=nan H=nan\r\n");
  });

  it("binds to its DATA pin", () => {
    const runner = runFixture("dht11");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "dht11", {
      pins: { VCC: "high", DATA: "D2", GND: "low" },
      props: { temperature: 18, humidity: 70 },
    })!;
    expect(instance.drives).toEqual(["D2"]);
    runner.runFor(500);
    expect(out()).toBe("T=18.0 H=70.0\r\n");
  });
});

describe("DS18B20 (1-Wire)", () => {
  it("computes the Dallas CRC8 of the datasheet's example ROM", () => {
    // Maxim application note 27: ROM 02 1C B8 01 00 00 00 has CRC A2.
    expect(crc8([0x02, 0x1c, 0xb8, 0x01, 0x00, 0x00, 0x00])).toBe(0xa2);
    const d = new Ds18b20(runFixture("ds18b20"), "D2", 7);
    expect(d.rom[0]).toBe(0x28);
    expect(crc8(d.rom)).toBe(0); // the CRC of the bytes and their CRC is 0
    expect(crc8(d.scratchpad)).toBe(0);
  });

  it("encodes temperatures as in the datasheet's Table 1, by resolution", () => {
    expect(ds18b20Raw(125, 12)).toBe(0x07d0);
    expect(ds18b20Raw(25.0625, 12)).toBe(0x0191);
    expect(ds18b20Raw(10.125, 12)).toBe(0x00a2);
    expect(ds18b20Raw(0.5, 12)).toBe(0x0008);
    expect(ds18b20Raw(-0.5, 12)).toBe(0xfff8);
    expect(ds18b20Raw(-10.125, 12)).toBe(0xff5e);
    expect(ds18b20Raw(-25.0625, 12)).toBe(0xfe6f);
    expect(ds18b20Raw(-55, 12)).toBe(0xfc90);
    // At 9 bits the three low bits are 0: 0.5 °C steps.
    expect(ds18b20Raw(25.0625, 9)).toBe(0x0190);
    expect(ds18b20Raw(25.3, 9) & 7).toBe(0);
    expect(DS18B20_CONVERSION_MS[9]).toBe(93.75);
  });

  it("is found by SEARCH ROM, read by MATCH and SKIP ROM, at 12 and 9 bits", () => {
    const runner = runFixture("ds18b20");
    const out = collectSerial(runner);
    // Serial 2 is found first: the ROM is searched LSB first, taking the 0 branch first, and
    // serial bytes 0x02 and 0x01 first differ in bit 0.
    const a = new Ds18b20(runner, "D2", 2);
    const b = new Ds18b20(runner, "D2", 1);
    a.temperature = 21.3;
    b.temperature = -7.8;
    runner.runFor(2500);
    const got = lines(out());
    expect(got[0]).toBe("count=2");
    const hex = (r: number[]) =>
      r.map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join("");
    expect(got[1]).toBe(`${hex(a.rom)} ${hex(b.rom)}`);
    expect(got[2]).toBe("res=12,9");
    expect(got[3]).toBe("parasite=0");
    expect(b.resolution).toBe(9);
    // The library polls read slots, so the wait is the longest conversion: 750 ms at 12 bits.
    const reading = got.find((l) => l.startsWith("ms="))!;
    const [, ms, ta, tb, i0] = /ms=(\d+) a=(\S+) b=(\S+) i0=(\S+)/.exec(reading)!;
    expect(Number(ms)).toBeGreaterThanOrEqual(749);
    expect(Number(ms)).toBeLessThan(800);
    expect(Number(ta)).toBe(21.3125); // 1/16 °C steps
    expect(Number(tb)).toBe(-8); // 0.5 °C steps at 9 bits
    expect(Number(i0)).toBe(21.3125);
  });

  it("is 85 °C until the first conversion and keeps a CRC-valid scratchpad", () => {
    const d = new Ds18b20(runFixture("ds18b20"), "D2");
    expect(d.scratchpad.slice(0, 2)).toEqual([0x50, 0x05]); // +85 °C power-on value
    expect(d.resolution).toBe(12);
  });

  it("binds to its DQ pin and reads nothing when unwired", () => {
    const runner = runFixture("ds18b20");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "ds18b20", {
      pins: { GND: "low", DQ: undefined, VDD: "high" },
      props: { temperature: 30 },
    })!;
    expect(instance.drives).toEqual([]);
    runner.runFor(300);
    expect(out()).toBe("count=0\r\nno sensors\r\n");
  });
});

describe("capacitive soil moisture sensor", () => {
  it("falls from about 3.0 V dry to 1.2 V wet", () => {
    expect(soilVolts(0)).toBeCloseTo(3.0);
    expect(soilVolts(50)).toBeCloseTo(2.1);
    expect(soilVolts(100)).toBeCloseTo(1.2);
    expect(soilVolts(150)).toBeCloseTo(1.2);
  });

  it("drives AOUT for analogRead and follows the moisture slider", () => {
    const runner = runFixture("analog_read");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "soil-moisture", {
      pins: { AOUT: "A0", VCC: "high", GND: "low" },
      props: { moisture: 0 },
    })!;
    expect(instance.drives).toEqual(["A0"]);
    runner.runFor(50);
    expect(Number(lines(out()).at(-1))).toBe(Math.round((3.0 / 5) * 1023));
    instance.input!("moisture", 100);
    runner.runFor(50);
    expect(Number(lines(out()).at(-1))).toBe(Math.round((1.2 / 5) * 1023));
  });
});

describe("TTP223 touch module", () => {
  it("drives SIG HIGH while touched (direct mode, active high)", () => {
    const runner = runFixture("ttp223");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "ttp223", {
      pins: { GND: "low", VCC: "high", SIG: "D2" },
      props: {},
    })!;
    runner.runFor(10);
    instance.input!("touched", true);
    runner.runFor(100);
    expect(runner.readPin("D13")).toBe(true);
    instance.input!("touched", false);
    runner.runFor(10);
    expect(out()).toBe("release\r\ntouch\r\nrelease\r\n");
    expect(instance.view!()).toEqual({ ledSignal: false });
  });

  it("toggles on each touch with jumper B closed, and inverts with jumper A", () => {
    const runner = runFixture("ttp223");
    const instance = attachModel(runner, "ttp223", {
      pins: { SIG: "D2" },
      props: { toggle: true, activeLow: true },
    })!;
    const t = instance.device as Ttp223;
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(true); // inactive = HIGH when active low
    t.touched = true;
    t.touched = false;
    runner.runFor(100);
    expect(t.active).toBe(true);
    expect(runner.readPin("D13")).toBe(false);
    t.touched = true;
    t.touched = false;
    runner.runFor(100);
    expect(runner.readPin("D13")).toBe(true);
  });

  it("holds a quick tap on SIG for the chip's 60 ms response time", () => {
    const runner = runFixture("ttp223");
    const out = collectSerial(runner);
    const t = attachModel(runner, "ttp223", { pins: { SIG: "D2" }, props: {} })!.device as Ttp223;
    runner.runFor(5);
    t.touched = true;
    t.touched = false;
    expect(t.touched).toBe(true);
    runner.runFor(50);
    expect(runner.readPin("D13")).toBe(true);
    runner.runFor(20);
    expect(t.touched).toBe(false);
    expect(out()).toBe("release\r\ntouch\r\nrelease\r\n");
  });
});

describe("IR line-tracking sensor (TCRT5000)", () => {
  it("drives each channel HIGH over a black line and LOW over white ground", () => {
    const runner = runFixture("line_sensor");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "line-sensor", {
      pins: { VCC: "high", GND: "low", OUT1: "D2", OUT2: "D3", OUT3: "D4" },
      props: { line2: true },
    })!;
    expect(instance.drives).toEqual(["D2", "D3", "D4"]);
    runner.runFor(30);
    expect(lines(out()).at(-1)).toBe("010");
    instance.input!("line1", true);
    instance.input!("line2", false);
    runner.runFor(30);
    expect(lines(out()).at(-1)).toBe("100");
    expect(instance.view!()).toEqual({
      ledPower: true,
      ledSignal1: false,
      ledSignal2: true,
      ledSignal3: true,
    });
    instance.input!("line9", true); // no such channel: ignored
    expect((instance.device as LineSensor).onLine(2)).toBe(false);
  });
});
