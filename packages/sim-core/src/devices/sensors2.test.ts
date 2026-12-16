import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Ds3231 } from "./ds3231";
import { Gps, nmeaAngle, nmeaBurst, nmeaChecksum } from "./gps";
import { attachModel } from "./models";
import { type PhotodiodeModule, photodiodeVolts } from "./photodiode";

const lines = (out: string) => out.trim().split(/\r?\n/);

describe("photodiode module", () => {
  it("gives a voltage proportional to light, from the BPW34 responsivity", () => {
    expect(photodiodeVolts(1000)).toBeCloseTo(2.35, 2);
    expect(photodiodeVolts(500)).toBeCloseTo(1.175, 2);
    expect(photodiodeVolts(0)).toBeCloseTo(0, 3); // dark current only
    expect(photodiodeVolts(5000)).toBe(4.5); // saturated
  });

  it("drives AO and DO for the sketch, and follows the light set on the canvas", () => {
    const runner = runFixture("photodiode");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "photodiode-module", {
      pins: { VCC: "high", GND: "low", AO: "A0", DO: "D2" },
      props: { lux: 1000, threshold: 1 },
    })!;
    expect(instance.drives).toEqual(["D2", "A0"]);
    runner.runFor(50);
    const [bright] = lines(out());
    expect(bright).toBe(`${Math.round((2.35 / 5) * 1023)} bright`);
    instance.input!("lux", 100);
    runner.runFor(100);
    const value = Number(lines(out()).at(-1)!.split(" ")[0]);
    expect(value).toBe(Math.round((photodiodeVolts(100) / 5) * 1023));
    expect(lines(out()).at(-1)).toMatch(/dark$/);
    expect((instance.device as PhotodiodeModule).triggered).toBe(false);
    expect(instance.view!()).toEqual({ ledPower: true, ledSignal: false });
  });
});

describe("GPS NEO-6M (NMEA 0183)", () => {
  it("formats angles and checksums as u-blox receivers do", () => {
    expect(nmeaAngle(48.85837, false)).toEqual(["4851.50220", "N"]);
    expect(nmeaAngle(-33.8688, false)).toEqual(["3352.12800", "S"]);
    expect(nmeaAngle(2.294481, true)).toEqual(["00217.66886", "E"]);
    expect(nmeaAngle(-151.2093, true)).toEqual(["15112.55800", "W"]);
    // The NMEA 0183 example sentence from the u-blox 6 receiver description.
    expect(nmeaChecksum("GPGLL,4717.11364,N,00833.91565,E,092321.00,A,A")).toBe("60");
  });

  it("sends RMC, VTG, GGA, GSA, GSV and GLL each second, every one with a valid checksum", () => {
    const fix = {
      latitude: 10.5,
      longitude: -66.9,
      altitude: 900,
      speed: 18.52,
      course: 90,
      satellites: 6,
      fix: true,
    };
    const burst = nmeaBurst(fix, new Date("2026-12-16T09:05:07Z")).trim().split("\r\n");
    expect(burst.map((s) => s.slice(1, 6))).toEqual([
      "GPRMC",
      "GPVTG",
      "GPGGA",
      "GPGSA",
      "GPGSV",
      "GPGSV",
      "GPGLL",
    ]);
    for (const s of burst) {
      const [body, sum] = s.slice(1).split("*");
      expect(nmeaChecksum(body!)).toBe(sum);
    }
    expect(burst[0]).toMatch(
      /^\$GPRMC,090507\.00,A,1030\.00000,N,06654\.00000,W,10\.000,90\.00,161226,,,A\*/,
    );
    expect(burst[2]).toMatch(
      /^\$GPGGA,090507\.00,1030\.00000,N,06654\.00000,W,1,06,0\.83,900\.0,M/,
    );
    const noFix = nmeaBurst({ ...fix, fix: false }, new Date("2026-12-16T09:05:07Z"));
    expect(noFix).toContain("$GPRMC,090507.00,V,");
    expect(noFix).toContain("$GPGGA,090507.00,,,,,0,00,");
  });

  it("feeds the board's RX pin so the sketch prints the position, and follows changes", () => {
    const runner = runFixture("gps");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "gps-neo6m", {
      pins: { VCC: "high", GND: "low", TX: "D0", RX: "D1" },
      props: {
        latitude: 48.85837,
        longitude: 2.294481,
        altitude: 35,
        time: "2026-12-16T12:00:00Z",
      },
    })!;
    // The sketch's float maths keeps about 7 significant digits.
    const fix = (line: string) => {
      const m = /^Lat: (\S+) Lon: (\S+) Alt: (\S+) m Sats: (\d+) UTC: (\S+)$/.exec(line);
      if (!m) throw new Error(`not a fix: ${line}`);
      return { lat: Number(m[1]), lon: Number(m[2]), alt: m[3], sats: m[4], utc: m[5] };
    };
    runner.runFor(1700);
    const [waiting, first] = lines(out());
    expect(waiting).toBe("Waiting for GPS");
    const a = fix(first!);
    expect(a.lat).toBeCloseTo(48.85837, 4);
    expect(a.lon).toBeCloseTo(2.294481, 4);
    expect([a.alt, a.sats, a.utc]).toEqual(["35.0", "8", "120001.00"]);
    instance.input!("latitude", -33.8688);
    instance.input!("longitude", 151.2093);
    runner.runFor(1000);
    const b = fix(lines(out()).at(-1)!);
    expect(b.lat).toBeCloseTo(-33.8688, 4);
    expect(b.lon).toBeCloseTo(151.2093, 3);
    expect(b.utc).toBe("120002.00");
    instance.input!("fix", false);
    runner.runFor(1000);
    expect(lines(out()).at(-1)).toBe("No fix");
    expect((instance.device as Gps).bursts).toBe(3);
  });

  it("bit-bangs 8N1 at 9600 baud on a pin with no UART", () => {
    const runner = runFixture("busy_loop");
    const gps = new Gps(runner, "D4", new Date("2026-12-16T12:00:00Z"));
    // Sample PD4 in the middle of each bit of the first byte ('$' = 0x24) after the burst.
    const pin = () => ((runner.cpu.data[runner.ports.D.portConfig.PIN] ?? 0) >> 4) & 1;
    expect(pin()).toBe(1); // idle high
    runner.runFor(1000);
    const bit = 1000 / 9600;
    const bits: number[] = [];
    for (let i = 0; i < 10; i++) {
      runner.runFor(i === 0 ? bit / 2 : bit);
      bits.push(pin());
    }
    expect(bits).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    expect(gps.bursts).toBe(1);
  });
});

describe("DS3231 (RTClib)", () => {
  it("keeps time, reports its temperature and fires alarm 1 on INT/SQW", () => {
    const runner = runFixture("ds3231");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "ds3231", {
      pins: { GND: "low", VCC: "high", SDA: "A4", SCL: "A5", SQW: "D2" },
      props: { initTime: "none", temperature: 21.3 },
    })!;
    expect(instance.drives).toEqual(["D2"]);
    runner.runFor(2200);
    const first = lines(out());
    expect(first[0]).toBe("ready");
    // initTime "none": a fresh chip without a battery. OSF is set (datasheet: the first time power
    // is applied), so lostPower() is true and the sketch sets 2026-01-01 00:00:00, clearing OSF.
    expect(first.slice(1, 4)).toEqual(["00:00:00 T=21.25", "00:00:01 T=21.25", "00:00:02 T=21.25"]);
    const rtc = instance.device as Ds3231;
    expect(rtc.registers[0x0f]! & 0x80).toBe(0);
    instance.input!("temperature", 30.6);
    runner.runFor(4000);
    const all = lines(out());
    expect(all).toContain("00:00:05 T=30.50");
    // Alarm 1 matches seconds = :05, so it fires once, right after 00:00:05.
    expect(all.filter((l) => l === "Alarm!")).toHaveLength(1);
    expect(all.indexOf("Alarm!")).toBeGreaterThan(all.indexOf("00:00:04 T=30.50"));
    expect(rtc.interrupt).toBe(false);
    // Below zero the MSB is two's complement (datasheet: -3.5 °C is 0xFC, 0x80). RTClib 2.1.4
    // reads it as unsigned, so sketches print 252.50 for that.
    rtc.temperature = -3.6;
    rtc.connect(true);
    expect([rtc.registers[0x11], rtc.registers[0x12]]).toEqual([0xfc, 0x80]);
  });

  it("a fresh chip (no battery) powers up with OSF set and the time registers at 2000-01-01 00:00:00", () => {
    const runner = runFixture("busy_loop");
    const rtc = attachModel(runner, "ds3231", {
      pins: { GND: "low", VCC: "high", SDA: "A4", SCL: "A5" },
      props: { initTime: "none" },
    })!.device as Ds3231;
    const reg = (r: number) => {
      rtc.connect(true);
      rtc.write(r);
      rtc.connect(false);
      return rtc.read();
    };
    expect(reg(0x0f) & 0x80).toBe(0x80);
    // Datasheet reset values: seconds to year 00 00 00 01 01 01 00.
    expect([0, 1, 2, 3, 4, 5, 6].map(reg)).toEqual([0x00, 0x00, 0x00, 0x01, 0x01, 0x01, 0x00]);
    const status = reg(0x0f);
    rtc.connect(true);
    rtc.write(0x0f);
    rtc.write(status & 0x7f); // writing 0 to OSF clears it
    expect(reg(0x0f) & 0x80).toBe(0);
  });

  it("a module whose battery kept the time starts from initTime with OSF clear", () => {
    const runner = runFixture("busy_loop");
    const rtc = attachModel(runner, "ds3231", {
      pins: { GND: "low", VCC: "high", SDA: "A4", SCL: "A5" },
      props: { initTime: "2026-12-16T08:30:00" },
    })!.device as Ds3231;
    rtc.connect(true);
    rtc.write(0x0f);
    rtc.connect(false);
    expect(rtc.read() & 0x80).toBe(0);
    expect(rtc.now().getHours()).toBe(8);
  });

  it("with a kept time the RTClib sketch does not adjust: it prints the time from initTime", () => {
    const runner = runFixture("ds3231");
    const out = collectSerial(runner);
    attachModel(runner, "ds3231", {
      pins: { GND: "low", VCC: "high", SDA: "A4", SCL: "A5", SQW: "D2" },
      props: { initTime: "2026-12-16T08:30:00", temperature: 21.3 },
    });
    runner.runFor(1200);
    expect(lines(out()).slice(0, 2)).toEqual(["ready", "08:30:00 T=21.25"]);
  });

  it("EOSC on VCC power does not stop the oscillator, so it does not set OSF", () => {
    const runner = runFixture("busy_loop");
    const rtc = new Ds3231(runner, undefined, new Date(2026, 0, 1, 10, 0, 0));
    const reg = (r: number) => {
      rtc.connect(true);
      rtc.write(r);
      rtc.connect(false);
      return rtc.read();
    };
    const write = (r: number, v: number) => {
      rtc.connect(true);
      rtc.write(r);
      rtc.write(v);
    };
    write(0x0f, reg(0x0f) & 0x7f); // clear OSF
    write(0x0e, reg(0x0e) | 0x80); // EOSC = 1
    runner.runFor(2100);
    expect(reg(0x0f) & 0x80).toBe(0);
    expect(rtc.now().getSeconds()).toBe(2); // still ticking
  });

  it("matches alarm 2 once a minute on minutes, and keeps flags until cleared", () => {
    const runner = runFixture("busy_loop");
    const rtc = new Ds3231(runner, undefined, new Date(2026, 0, 1, 10, 14, 58));
    const write = (reg: number, ...bytes: number[]) => {
      rtc.connect(true);
      rtc.write(reg);
      for (const b of bytes) rtc.write(b);
      rtc.stop();
    };
    // Alarm 2 at minute 15, any hour and date (A2M2 = 0, A2M3 = A2M4 = 1); interrupt enabled.
    write(0x0b, 0x15, 0x80, 0x80);
    write(0x0e, 0x1c | 0x02);
    runner.runFor(1010);
    expect(rtc.registers[0x0f]! & 0x02).toBe(0);
    runner.runFor(1000); // 10:15:00
    expect(rtc.registers[0x0f]! & 0x02).toBe(0x02);
    expect(rtc.interrupt).toBe(true);
    runner.runFor(3000);
    expect(rtc.interrupt).toBe(true);
    write(0x0f, 0x00);
    expect(rtc.interrupt).toBe(false);
    expect(rtc.now()).toEqual(new Date(2026, 0, 1, 10, 15, 3));
  });

  it("writes the century and 12-hour time, and outputs a 1 Hz square wave with INTCN clear", () => {
    const runner = runFixture("busy_loop");
    const rtc = new Ds3231(runner, "D2", new Date(2099, 11, 31, 23, 59, 59));
    runner.runFor(1001);
    expect(rtc.registers[5]).toBe(0x80 | 0x01); // January with the century bit
    expect(rtc.registers[6]).toBe(0x00);
    expect(rtc.now()).toEqual(new Date(2100, 0, 1, 0, 0, 0));
    // 12-hour mode, 2:30:00 PM
    rtc.connect(true);
    rtc.write(0x00);
    rtc.write(0x00);
    rtc.write(0x30);
    rtc.write(0x40 | 0x20 | 0x02);
    rtc.stop();
    expect(rtc.now().getHours()).toBe(14);
    // INTCN = 0, RS = 00: 1 Hz on SQW.
    rtc.connect(true);
    rtc.write(0x0e);
    rtc.write(0x00);
    rtc.stop();
    const pin = () => ((runner.cpu.data[runner.ports.D.portConfig.PIN] ?? 0) >> 2) & 1;
    const levels: number[] = [];
    runner.runFor(250);
    for (let i = 0; i < 4; i++) {
      levels.push(pin());
      runner.runFor(500);
    }
    // Half a period apart, so every sample is the opposite level of the one before.
    expect(levels).toEqual([0, 1, 0, 1].map((v) => v ^ levels[0]!));
  });
});
