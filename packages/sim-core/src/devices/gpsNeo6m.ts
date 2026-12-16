import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";
import { UartTx } from "./uartTx";

/** Default baud rate of the NEO-6M's UART (u-blox 6 receiver description). */
export const NEO6M_BAUD = 9600;
const KMH_PER_KNOT = 1.852;

/** The NMEA checksum of the text between `$` and `*`: XOR of its bytes, two hex digits. */
export function nmeaChecksum(body: string): string {
  let x = 0;
  for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i) & 0xff;
  return x.toString(16).toUpperCase().padStart(2, "0");
}

const sentence = (body: string) => `$${body}*${nmeaChecksum(body)}\r\n`;
const two = (n: number) => String(n).padStart(2, "0");

/** Degrees as NMEA (d)ddmm.mmmmm with a hemisphere letter, as u-blox 6 prints it. */
function coordinate(value: number, degreeDigits: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  let deg = Math.floor(abs);
  let minutes = ((abs - deg) * 60).toFixed(5);
  if (minutes === "60.00000") {
    deg += 1;
    minutes = "0.00000";
  }
  const text = String(deg).padStart(degreeDigits, "0") + minutes.padStart(8, "0");
  return `${text},${value < 0 ? neg : pos}`;
}

/**
 * A u-blox NEO-6M GPS module. Its TX pin sends the receiver's default NMEA output at 9600 baud,
 * once a second: RMC, VTG, GGA, GSA, GSV and GLL, each with a valid checksum, in the field
 * formats of the u-blox 6 protocol specification. Set the position, altitude (above mean sea
 * level), speed, course, satellite count and HDOP; `fix = false` sends the no-fix forms.
 * UTC time starts at `start` and runs with simulated time; the first output comes one second
 * after power-up.
 * shortcut: the module's RX pin (UBX configuration) is not modelled, the geoid separation is
 * 0 m, the GSV satellite positions are made up, and VDOP/PDOP are derived from HDOP.
 */
export class GpsNeo6m {
  latitude = 0;
  longitude = 0;
  /** Metres above mean sea level. */
  altitude = 0;
  speedKmh = 0;
  /** Course over ground, degrees true. */
  course = 0;
  satellites = 8;
  hdop = 1;
  fix = true;
  private readonly uart: UartTx;
  private seconds = 0;

  constructor(
    runner: AvrRunner,
    tx: ArduinoPin | undefined,
    private readonly start: Date = new Date(),
  ) {
    this.uart = new UartTx(runner, tx, NEO6M_BAUD);
    const tick = () => {
      this.seconds++;
      // Skip a burst rather than queue without bound if the line is still busy.
      if (this.uart.pending === 0) for (const s of this.sentences()) this.uart.send(s);
      runner.cpu.addClockEvent(tick, CLOCK_HZ);
    };
    runner.cpu.addClockEvent(tick, CLOCK_HZ);
  }

  /** Current UTC time of the receiver. */
  get time(): Date {
    return new Date(this.start.getTime() + this.seconds * 1000);
  }

  /** One second's output, in the order the receiver sends it. */
  sentences(): string[] {
    const t = this.time;
    const hms = `${two(t.getUTCHours())}${two(t.getUTCMinutes())}${two(t.getUTCSeconds())}.00`;
    const date = `${two(t.getUTCDate())}${two(t.getUTCMonth() + 1)}${two(t.getUTCFullYear() % 100)}`;
    const sats = this.fix ? Math.max(0, Math.min(12, Math.round(this.satellites))) : 0;
    const prns = Array.from({ length: sats }, (_, i) => 1 + 3 * i);
    const out: string[] = [];
    if (this.fix) {
      const lat = coordinate(this.latitude, 2, "N", "S");
      const lon = coordinate(this.longitude, 3, "E", "W");
      const knots = (Math.max(0, this.speedKmh) / KMH_PER_KNOT).toFixed(3);
      const kmh = Math.max(0, this.speedKmh).toFixed(3);
      const course = (((this.course % 360) + 360) % 360).toFixed(2);
      const hdop = this.hdop;
      const vdop = hdop * 1.2;
      const pdop = Math.hypot(hdop, vdop);
      const ids = [...prns.map(two), ...Array<string>(12 - sats).fill("")].join(",");
      out.push(
        sentence(`GPRMC,${hms},A,${lat},${lon},${knots},${course},${date},,,A`),
        sentence(`GPVTG,${course},T,,M,${knots},N,${kmh},K,A`),
        sentence(
          `GPGGA,${hms},${lat},${lon},1,${two(sats)},${hdop.toFixed(2)},${this.altitude.toFixed(1)},M,0.0,M,,`,
        ),
        sentence(`GPGSA,A,3,${ids},${pdop.toFixed(2)},${hdop.toFixed(2)},${vdop.toFixed(2)}`),
      );
    } else {
      out.push(
        sentence(`GPRMC,${hms},V,,,,,,,${date},,,N`),
        sentence("GPVTG,,,,,,,,,N"),
        sentence(`GPGGA,${hms},,,,,0,00,99.99,,,,,,`),
        sentence(`GPGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99`),
      );
    }
    // GSV: four satellites per message; with none in view one empty message is sent.
    const messages = Math.max(1, Math.ceil(sats / 4));
    for (let m = 0; m < messages; m++) {
      const fields = prns.slice(m * 4, m * 4 + 4).map((prn, i) => {
        const k = m * 4 + i;
        const elevation = two(15 + ((k * 37) % 70));
        const azimuth = String((k * 83) % 360).padStart(3, "0");
        return `${two(prn)},${elevation},${azimuth},${two(30 + ((k * 7) % 16))}`;
      });
      out.push(sentence(["GPGSV", messages, m + 1, two(sats), ...fields].join(",")));
    }
    if (this.fix) {
      const lat = coordinate(this.latitude, 2, "N", "S");
      const lon = coordinate(this.longitude, 3, "E", "W");
      out.push(sentence(`GPGLL,${lat},${lon},${hms},A,A`));
    } else out.push(sentence(`GPGLL,,,,,${hms},V,N`));
    return out;
  }
}
