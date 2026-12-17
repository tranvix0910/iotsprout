import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";
import { UartRx, UartTx } from "./uart";

/*
 * Slamtec RPLIDAR A1 serial protocol, from the vendor's published "RPLIDAR Interface Protocol
 * and Application Notes" (LR001). 115200 baud, 8N1.
 *   Request:  0xA5, command [, payload size, payload..., checksum]
 *   Response: descriptor 0xA5 0x5A, 30-bit length + 2-bit send mode (little endian), data type,
 *             then the data (once, or repeatedly for scans).
 */
export const LIDAR_BAUD = 115200;
export const LIDAR_CMD = {
  STOP: 0x25,
  RESET: 0x40,
  SCAN: 0x20,
  FORCE_SCAN: 0x21,
  EXPRESS_SCAN: 0x82,
  GET_INFO: 0x50,
  GET_HEALTH: 0x52,
  GET_SAMPLERATE: 0x59,
} as const;

/** Scan rotation of an A1 at its default motor speed, Hz (datasheet: 5.5 Hz typical). */
export const LIDAR_SCAN_HZ = 5.5;
/** Standard scan: one sample every 500 µs (2000 samples a second, datasheet). */
export const LIDAR_SAMPLE_US = 500;
/** Measuring range of an A1, m (datasheet: 0.15–12 m). */
export const LIDAR_RANGE = { min: 0.15, max: 12 };

/** A response descriptor: length (30 bits), send mode (0 single, 1 multiple) and data type. */
export function descriptor(length: number, mode: 0 | 1, type: number): number[] {
  const v = (length & 0x3fffffff) | (mode << 30);
  return [0xa5, 0x5a, v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff, type];
}

/**
 * One 5-byte standard scan sample: quality (6 bits) with the start flag S and its inverse,
 * the angle in 1/64 degree with the check bit C = 1, and the distance in 1/4 mm.
 */
export function scanSample(
  angleDeg: number,
  distanceMm: number,
  quality: number,
  start: boolean,
): number[] {
  const q6 = Math.round((((angleDeg % 360) + 360) % 360) * 64) & 0x7fff;
  const d4 = Math.max(0, Math.min(0xffff, Math.round(distanceMm * 4)));
  const s = start ? 1 : 0;
  return [
    ((quality & 0x3f) << 2) | ((1 - s) << 1) | s,
    ((q6 & 0x7f) << 1) | 1,
    q6 >> 7,
    d4 & 0xff,
    d4 >> 8,
  ];
}

/** Parses scan samples from a byte stream, as a sketch would; for tests. */
export function parseSamples(
  bytes: readonly number[],
): { angle: number; distance: number; start: boolean; quality: number }[] {
  const out = [];
  for (let i = 0; i + 4 < bytes.length; i += 5) {
    const b = bytes.slice(i, i + 5) as [number, number, number, number, number];
    out.push({
      start: (b[0] & 1) === 1,
      quality: b[0] >> 2,
      angle: ((b[1] >> 1) | (b[2] << 7)) / 64,
      distance: (b[3] | (b[4] << 8)) / 4,
    });
  }
  return out;
}

/**
 * A Slamtec RPLIDAR A1 360° laser scanner on a UART. It answers GET_INFO (model 0x18,
 * firmware 1.29, hardware 7, a serial number), GET_HEALTH (good), GET_SAMPLERATE (500 µs
 * standard, 250 µs express) and starts streaming standard scan samples on SCAN or FORCE_SCAN
 * until STOP or RESET. Each sample is taken at the head's current angle: `range(angleDeg)`
 * returns the distance in metres along that bearing (clockwise from the front, seen from above,
 * as the A1 counts), or Infinity for no return. A return outside 0.15–12 m is sent with
 * distance 0 and quality 0, as the A1 marks invalid points.
 *
 * MOTOCTL: on the A1's adapter board this pin enables the motor (PWM sets its speed). Unwired,
 * or HIGH at any time in the last 50 ms (PWM), the motor turns; held LOW it stops and no
 * samples are sent.
 *
 * Known limits: express scan (0x82) answers with standard samples, not cabins; the scan speed is
 * fixed at 5.5 Hz whatever the PWM duty; quality is 47 for every valid point; the motor starts
 * and stops instantly.
 */
export class Lidar {
  /** Distance in m along a bearing (degrees clockwise from the front); set by the sandbox. */
  range: (angleDeg: number) => number = () => Infinity;
  /** Scan rotation, Hz. */
  readonly scanHz = LIDAR_SCAN_HZ;
  scanning = false;
  /** Samples sent so far. */
  samples = 0;
  private readonly tx: UartTx;
  private request: number[] = [];
  private angle = 0;
  private lastMotorHigh = -Infinity;
  private timer: (() => void) | undefined;

  constructor(
    private readonly runner: ModelRunner,
    tx: ArduinoPin | undefined,
    rx: ArduinoPin | undefined,
    private readonly motoctl?: ArduinoPin,
  ) {
    this.tx = new UartTx(runner, tx, LIDAR_BAUD);
    new UartRx(runner, rx, LIDAR_BAUD, (b) => this.receive(b));
    if (motoctl)
      runner.onArduinoPin((p, high) => {
        if (p === motoctl && high) this.lastMotorHigh = runner.millis;
      });
  }

  get motorOn(): boolean {
    const m = this.motoctl;
    if (!m || !this.runner.isOutput(m)) return true;
    return this.runner.readPin(m) || this.runner.millis - this.lastMotorHigh < 50;
  }

  /** Feeds one byte the sketch sent (exposed for tests and the sandbox). */
  receive(byte: number): void {
    const r = this.request;
    if (r.length === 0 && byte !== 0xa5) return;
    r.push(byte);
    if (r.length < 2) return;
    const cmd = r[1]!;
    if (cmd & 0x80) {
      // Commands with a payload: size, payload, checksum (XOR of all bytes before it).
      if (r.length < 3 || r.length < 4 + r[2]!) return;
    }
    this.request = [];
    this.command(cmd);
  }

  private command(cmd: number): void {
    const C = LIDAR_CMD;
    if (cmd === C.STOP || cmd === C.RESET) {
      this.stopScan();
      if (cmd === C.RESET) this.tx.send("RP LIDAR System.\r\nFirmware Ver 1.29\r\n");
      return;
    }
    if (cmd === C.GET_INFO) {
      const serial = Array.from({ length: 16 }, (_, i) => (0x10 + i * 7) & 0xff);
      this.tx.send([...descriptor(20, 0, 0x04), 0x18, 29, 1, 7, ...serial]);
    } else if (cmd === C.GET_HEALTH) {
      this.tx.send([...descriptor(3, 0, 0x06), 0, 0, 0]);
    } else if (cmd === C.GET_SAMPLERATE) {
      this.tx.send([...descriptor(4, 0, 0x15), 0xf4, 0x01, 0xfa, 0x00]);
    } else if (cmd === C.SCAN || cmd === C.FORCE_SCAN || cmd === C.EXPRESS_SCAN) {
      this.stopScan();
      this.tx.send(descriptor(5, 1, 0x81));
      this.scanning = true;
      const period = (LIDAR_SAMPLE_US * CLOCK_HZ) / 1e6;
      const tick = () => {
        this.runner.cpu.addClockEvent(tick, period);
        this.sample();
      };
      this.timer = tick;
      this.runner.cpu.addClockEvent(tick, period);
    }
  }

  private stopScan(): void {
    this.scanning = false;
    if (this.timer) this.runner.cpu.clearClockEvent(this.timer);
    this.timer = undefined;
  }

  private sample(): void {
    if (!this.motorOn) return;
    // Do not let the queue grow if the sketch's UART is slower than the sample rate.
    if (this.tx.pending > 50) return;
    const step = 360 * this.scanHz * (LIDAR_SAMPLE_US / 1e6);
    const prev = this.angle;
    this.angle = (this.angle + step) % 360;
    const start = this.angle < prev;
    const d = this.range(this.angle);
    const valid = Number.isFinite(d) && d >= LIDAR_RANGE.min && d <= LIDAR_RANGE.max;
    this.samples++;
    this.tx.send(scanSample(this.angle, valid ? d * 1000 : 0, valid ? 47 : 0, start));
  }
}
