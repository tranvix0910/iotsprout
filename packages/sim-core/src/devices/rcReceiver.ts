import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";
import { UartTx } from "./uart";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** PPM: 8 channels in a 22.5 ms frame, each starting with a 300 µs separator pulse. */
export const PPM_FRAME_US = 22500;
export const PPM_SEPARATOR_US = 300;
/** SBUS: 25-byte frames at 100 000 baud, 8E2, every 14 ms (FrSky normal speed). */
export const SBUS_BAUD = 100_000;
export const SBUS_PERIOD_MS = 14;

/** SBUS channel value (11 bits, 172–1811) for a pulse width in µs (FrSky: 1500 µs is 992). */
export function sbusValue(micros: number): number {
  return clamp(Math.round(((micros - 1500) * 8) / 5 + 992), 0, 2047);
}

/** Pulse width in µs for an SBUS value: the inverse of sbusValue. */
export function sbusMicros(value: number): number {
  return ((value - 992) * 5) / 8 + 1500;
}

/**
 * One SBUS frame: header 0x0F, 16 channels of 11 bits packed LSB first into 22 bytes, a flags
 * byte (bit 0 channel 17, bit 1 channel 18, bit 2 frame lost, bit 3 failsafe) and the end byte
 * 0x00. As FrSky and Futaba receivers send it (Futaba S.BUS protocol).
 */
export function sbusFrame(
  micros: readonly number[],
  flags = { lost: false, failsafe: false },
): number[] {
  const frame = new Array<number>(25).fill(0);
  frame[0] = 0x0f;
  let bit = 0;
  for (let ch = 0; ch < 16; ch++) {
    const v = sbusValue(micros[ch] ?? 1500);
    for (let i = 0; i < 11; i++, bit++) if ((v >> i) & 1) frame[1 + (bit >> 3)]! |= 1 << (bit & 7);
  }
  frame[23] = (flags.lost ? 0x04 : 0) | (flags.failsafe ? 0x08 : 0);
  frame[24] = 0x00;
  return frame;
}

/**
 * A hobby RC receiver with PPM and SBUS outputs (as on FrSky, FlySky and RadioMaster
 * receivers), driven by the sticks of the page's gamepad or the channel sliders.
 *
 * PPM (pin PPM): a positive-going train, idle HIGH. Every 22.5 ms frame sends 8 channels; each
 * channel starts with a 300 µs LOW separator and lasts its pulse width (1000–2000 µs), then a
 * sync gap fills the rest of the frame. The time between successive falling (or rising) edges is
 * the channel's width, and a gap longer than 3 ms marks the start of a frame.
 *
 * SBUS (pin SBUS): sbusFrame() every 14 ms at 100 000 baud 8E2. Real SBUS is inverted; set
 * `inverted` false for the uninverted pad many receivers also have (or an inverter), which a
 * board's hardware RX can read.
 *
 * `connected` false is a lost link: PPM stops and SBUS sends the frame-lost and failsafe flags
 * with the channels held, as receivers in "no pulses" / "hold" failsafe do.
 *
 * Known limits: the radio link has no latency or packet loss; channels 9–16 of SBUS mirror the
 * page's extra channels (1500 µs by default); the receiver's own failsafe settings are not
 * configurable.
 */
export class RcReceiver {
  /** Pulse width of each channel, µs (channel 1 first). */
  readonly channels = [
    1500, 1500, 1000, 1500, 1000, 1000, 1000, 1000, 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500,
  ];
  connected = true;
  /** PPM frames and SBUS frames sent so far. */
  frames = 0;
  private readonly sbus: UartTx | undefined;

  constructor(
    private readonly runner: ModelRunner,
    private readonly ppm: ArduinoPin | undefined,
    sbusPin: ArduinoPin | undefined,
    inverted = true,
  ) {
    if (ppm) {
      runner.setPin(ppm, true);
      const frame = () => {
        runner.cpu.addClockEvent(frame, us(PPM_FRAME_US));
        if (!this.connected) return;
        this.frames++;
        this.ppmFrame();
      };
      runner.cpu.addClockEvent(frame, us(PPM_FRAME_US));
    }
    if (sbusPin) {
      this.sbus = new UartTx(runner, sbusPin, SBUS_BAUD, { parity: "even", stopBits: 2, inverted });
      const send = () => {
        runner.cpu.addClockEvent(send, (SBUS_PERIOD_MS * CLOCK_HZ) / 1000);
        const lost = !this.connected;
        this.frames++;
        this.sbus!.send(sbusFrame(this.channels, { lost, failsafe: lost }));
      };
      runner.cpu.addClockEvent(send, (SBUS_PERIOD_MS * CLOCK_HZ) / 1000);
    }
  }

  get drives(): ArduinoPin[] {
    return [this.ppm].filter((p): p is ArduinoPin => p !== undefined);
  }

  /** Sets channel `n` (1-based) to `micros`, clamped to 800–2200 µs. */
  set(n: number, micros: number): void {
    if (n >= 1 && n <= 16 && Number.isFinite(micros))
      this.channels[n - 1] = clamp(micros, 800, 2200);
  }

  private ppmFrame(): void {
    const pin = this.ppm!;
    const edges: [boolean, number][] = [];
    for (let ch = 0; ch < 8; ch++) {
      const width = clamp(this.channels[ch]!, 800, 2200);
      edges.push([false, PPM_SEPARATOR_US], [true, width - PPM_SEPARATOR_US]);
    }
    edges.push([false, PPM_SEPARATOR_US]); // closes the last channel; the sync gap follows
    const next = () => {
      const e = edges.shift();
      if (!e) {
        this.runner.setPin(pin, true);
        return;
      }
      this.runner.setPin(pin, e[0]);
      this.runner.cpu.addClockEvent(next, us(e[1]));
    };
    next();
  }
}
