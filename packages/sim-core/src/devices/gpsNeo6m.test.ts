import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { GpsNeo6m, nmeaChecksum } from "./gpsNeo6m";

vi.setConfig({ testTimeout: 30_000 });

describe("NMEA sentences (NMEA 0183, u-blox 6 protocol specification)", () => {
  it("checksums are the XOR of the characters between $ and *", () => {
    // The textbook GGA example, published with checksum 47.
    expect(nmeaChecksum("GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,")).toBe(
      "47",
    );
  });

  it("formats RMC and GGA with a fix, and with no fix", () => {
    const gps = new GpsNeo6m(
      runFixture("blink"),
      undefined,
      new Date(Date.UTC(1994, 2, 23, 12, 35, 19)),
    );
    gps.latitude = 48.1173;
    gps.longitude = 11.5166667;
    gps.speedKmh = 41.4848; // 22.4 knots
    gps.course = 84.4;
    gps.altitude = 545.4;
    gps.satellites = 8;
    gps.hdop = 0.9;
    const burst = gps.sentences();
    // Expected text and checksums worked out by hand from the specification.
    expect(burst[0]).toBe(
      "$GPRMC,123519.00,A,4807.03800,N,01131.00000,E,22.400,84.40,230394,,,A*62\r\n",
    );
    expect(burst).toContain(
      "$GPGGA,123519.00,4807.03800,N,01131.00000,E,1,08,0.90,545.4,M,0.0,M,,*62\r\n",
    );
    // u-blox 6 default output: RMC, VTG, GGA, GSA, GSV (4 satellites per message), GLL.
    expect(burst.map((s) => s.slice(3, 6))).toEqual([
      "RMC",
      "VTG",
      "GGA",
      "GSA",
      "GSV",
      "GSV",
      "GLL",
    ]);
    gps.fix = false;
    expect(gps.sentences()[0]).toBe("$GPRMC,123519.00,V,,,,,,,230394,,,N*7F\r\n");
  });

  it("writes southern and western coordinates with S and W", () => {
    const gps = new GpsNeo6m(runFixture("blink"), undefined, new Date(Date.UTC(2026, 0, 1)));
    gps.latitude = -33.8568;
    gps.longitude = -151.2153;
    // 0.8568° = 51.40800', 0.2153° = 12.91800'
    expect(gps.sentences()[0]).toContain(",3351.40800,S,15112.91800,W,");
  });
});

describe("GPS NEO-6M with TinyGPSPlus over SoftwareSerial", () => {
  it("reports the set position once a second, with valid checksums", () => {
    const runner = runFixture("gps_neo6m");
    const out = collectSerial(runner);
    const gps = new GpsNeo6m(runner, "D4", new Date(Date.UTC(2026, 11, 16, 8, 0, 0)));
    gps.latitude = 10.762622;
    gps.longitude = 106.660172;
    gps.altitude = 19.5;
    gps.speedKmh = 36;
    gps.course = 90;
    gps.satellites = 8;
    runner.runFor(1800);
    gps.latitude = 21.028511;
    gps.longitude = 105.804817;
    runner.runFor(1000);
    const lines = out().trim().split(/\r?\n/);
    expect(lines[0]).toBe("ready");
    const rows = lines.slice(1).map((l) => l.split(" "));
    // After the first GGA: time 08:00:01 (the first output is one second after power-up).
    const first = rows.find((r) => r[4] === "19.5")!;
    // AVR doubles are 32-bit floats: about 7.6e-6 apart near 106°, so compare coordinates
    // within 1e-5.
    const near = (text: string | undefined, value: number) =>
      expect(Math.abs(Number(text) - value)).toBeLessThan(1e-5);
    near(first[2], 10.762622);
    near(first[3], 106.660172);
    expect([...first.slice(0, 2), ...first.slice(4, 8)]).toEqual([
      "2026-12-16",
      "08:00:01",
      "19.5",
      "36.0", // 19.438 knots back to km/h
      "90.0",
      "8",
    ]);
    const last = rows.at(-1)!;
    expect(last[1]).toBe("08:00:02");
    near(last[2], 21.028511);
    near(last[3], 105.804817);
    expect(Number(last[8])).toBeGreaterThanOrEqual(10); // sentences that passed the checksum
    expect(last[9]).toBe("0"); // failed checksums
  });

  it("without a fix TinyGPSPlus gets no location", () => {
    const runner = runFixture("gps_neo6m");
    const out = collectSerial(runner);
    const gps = new GpsNeo6m(runner, "D4", new Date(Date.UTC(2026, 11, 16)));
    gps.fix = false;
    runner.runFor(2500);
    expect(out().trim()).toBe("ready");
  });
});
