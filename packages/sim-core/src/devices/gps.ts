import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

/** NMEA checksum: XOR of every character between `$` and `*`, as two hex digits. */
export function nmeaChecksum(body: string): string {
  let x = 0;
  for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i);
  return x.toString(16).toUpperCase().padStart(2, "0");
}

const sentence = (body: string) => `$${body}*${nmeaChecksum(body)}\r\n`;
const pad = (n: number, width: number) => String(Math.trunc(n)).padStart(width, "0");

/** Degrees as NMEA (d)ddmm.mmmmm and a hemisphere letter, as u-blox 6 receivers print them. */
export function nmeaAngle(deg: number, lon: boolean): [string, string] {
  const hemisphere = lon ? (deg < 0 ? "W" : "E") : deg < 0 ? "S" : "N";
  const a = Math.abs(deg);
  let whole = Math.floor(a);
  let minutes = Math.round((a - whole) * 60 * 100000) / 100000;
  if (minutes >= 60) {
    whole++;
    minutes -= 60;
  }
  return [`${pad(whole, lon ? 3 : 2)}${minutes.toFixed(5).padStart(8, "0")}`, hemisphere];
}

/** What the receiver reports. Speed in km/h, course in degrees true, altitude in metres. */
export interface GpsFix {
  latitude: number;
  longitude: number;
  altitude: number;
  speed: number;
  course: number;
  satellites: number;
  fix: boolean;
}

/**
 * The NMEA sentences a NEO-6M sends each second with its default configuration (u-blox 6
 * receiver description, NMEA 2.3): RMC, VTG, GGA, GSA, GSV and GLL, in that order.
 */
export function nmeaBurst(f: GpsFix, time: Date): string {
  const hhmmss = `${pad(time.getUTCHours(), 2)}${pad(time.getUTCMinutes(), 2)}${pad(time.getUTCSeconds(), 2)}.00`;
  const ddmmyy = `${pad(time.getUTCDate(), 2)}${pad(time.getUTCMonth() + 1, 2)}${pad(time.getUTCFullYear() % 100, 2)}`;
  const sats = f.fix ? Math.max(3, Math.min(12, Math.round(f.satellites))) : 0;
  const prns = Array.from({ length: 12 }, (_, i) => (i < sats ? pad(i * 3 + 2, 2) : ""));
  const hdop = sats ? (5 / sats).toFixed(2) : "99.99";
  const gsv: string[] = [];
  const inView = Math.max(sats, 0);
  const messages = Math.max(1, Math.ceil(inView / 4));
  for (let m = 0; m < messages; m++) {
    const sv = prns
      .slice(m * 4, m * 4 + 4)
      .filter(Boolean)
      .map(
        (prn, i) =>
          `${prn},${pad(20 + (((m * 4 + i) * 7) % 60), 2)},${pad(((m * 4 + i) * 47) % 360, 3)},${30 + ((m * 4 + i) % 5) * 3}`,
      );
    gsv.push(sentence(["GPGSV", messages, m + 1, pad(inView, 2), ...sv].join(",")));
  }
  if (!f.fix)
    return [
      sentence(`GPRMC,${hhmmss},V,,,,,,,${ddmmyy},,,N`),
      sentence("GPVTG,,,,,,,,,N"),
      sentence(`GPGGA,${hhmmss},,,,,0,00,99.99,,,,,,`),
      sentence("GPGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99"),
      ...gsv,
      sentence(`GPGLL,,,,,${hhmmss},V,N`),
    ].join("");
  const [lat, ns] = nmeaAngle(f.latitude, false);
  const [lon, ew] = nmeaAngle(f.longitude, true);
  const knots = (f.speed / 1.852).toFixed(3);
  const kmh = f.speed.toFixed(3);
  const course = f.speed > 0 ? f.course.toFixed(2) : "";
  return [
    sentence(`GPRMC,${hhmmss},A,${lat},${ns},${lon},${ew},${knots},${course},${ddmmyy},,,A`),
    sentence(`GPVTG,${course},T,,M,${knots},N,${kmh},K,A`),
    sentence(
      `GPGGA,${hhmmss},${lat},${ns},${lon},${ew},1,${pad(sats, 2)},${hdop},${f.altitude.toFixed(1)},M,0.0,M,,`,
    ),
    sentence(
      `GPGSA,A,3,${prns.join(",")},${(Number(hdop) * 1.6).toFixed(2)},${hdop},${(Number(hdop) * 1.3).toFixed(2)}`,
    ),
    ...gsv,
    sentence(`GPGLL,${lat},${ns},${lon},${ew},${hhmmss},A,A`),
  ].join("");
}

/** Board pins wired to a hardware UART's RX, by board: Serial (0) and the Mega's Serial1–3. */
const UART_RX: Record<string, Record<string, number>> = {
  uno: { D0: 0 },
  nano: { D0: 0 },
  mega: { D0: 0, D19: 1, D17: 2, D15: 3 },
  // Serial1 (UART0) receives on GPIO 1, the Pico's GP1 and the Nano RP2040 Connect's RX.
  rp2040: { D1: 0 },
};

/**
 * A u-blox NEO-6M GPS module (GY-NEO6MV2). Once a second it sends the NMEA burst for the set
 * position from TX at `baud` (9600 by default, 8N1). Wired to a board's hardware RX pin the
 * bytes go to that UART; on any other pin TX is driven bit by bit, as SoftwareSerial expects.
 * UTC time starts at `start` and runs with simulated time.
 *
 * shortcut: the RX pin (UBX and PUBX configuration messages) is not read, and the fix never
 * drifts; set `fix` false to send the no-fix sentences.
 */
export class Gps implements GpsFix {
  latitude = 48.85837;
  longitude = 2.294481;
  altitude = 35;
  speed = 0;
  course = 0;
  satellites = 8;
  fix = true;
  /** Bursts sent so far. */
  bursts = 0;
  private readonly uart: number | undefined;
  private queue: number[] = [];
  private sending = false;
  private readonly bitCycles: number;

  constructor(
    private readonly runner: ModelRunner,
    private readonly tx: ArduinoPin | undefined,
    private readonly start: Date = new Date(),
    baud = 9600,
  ) {
    this.bitCycles = CLOCK_HZ / baud;
    this.uart = tx ? UART_RX[runner.board.id]?.[tx] : undefined;
    if (tx && this.uart === undefined) runner.setPin(tx, true); // UART idle level
    const period = CLOCK_HZ;
    const tick = () => {
      this.send(nmeaBurst(this, this.time()));
      this.bursts++;
      runner.cpu.addClockEvent(tick, period);
    };
    runner.cpu.addClockEvent(tick, period);
  }

  /** UTC time of the next burst: whole seconds since `start`. */
  time(): Date {
    return new Date(this.start.getTime() + Math.floor(this.runner.millis / 1000) * 1000);
  }

  private send(text: string): void {
    if (!this.tx) return;
    if (this.uart !== undefined) {
      this.runner.writeSerial(text, this.uart);
      return;
    }
    for (let i = 0; i < text.length; i++) this.queue.push(text.charCodeAt(i) & 0xff);
    if (!this.sending) this.nextByte();
  }

  /** Bit-bang one byte: start bit, 8 data bits LSB first, stop bit. */
  private nextByte(): void {
    const byte = this.queue.shift();
    const tx = this.tx!;
    if (byte === undefined) {
      this.sending = false;
      return;
    }
    this.sending = true;
    const levels = [false, ...Array.from({ length: 8 }, (_, i) => ((byte >> i) & 1) === 1), true];
    const t0 = this.runner.cpu.cycles;
    let bit = 0;
    const step = () => {
      this.runner.setPin(tx, levels[bit]!);
      bit++;
      const next = t0 + Math.round(bit * this.bitCycles) - this.runner.cpu.cycles;
      if (bit < levels.length) this.runner.cpu.addClockEvent(step, Math.max(1, next));
      else this.runner.cpu.addClockEvent(() => this.nextByte(), Math.max(1, next));
    };
    step();
  }
}
