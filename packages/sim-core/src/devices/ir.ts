import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// NEC protocol timings in µs (a "mark" is a 38 kHz burst, a "space" is silence).
const LEADER_MARK = 9000;
const LEADER_SPACE = 4500;
const REPEAT_SPACE = 2250;
const BIT_MARK = 562.5;
const ZERO_SPACE = 562.5;
const ONE_SPACE = 1687.5;
const FRAME_PERIOD = 108_000; // a frame or repeat code starts every 108 ms while a key is held

/**
 * Mark/space durations (µs) of an NEC frame: leader, then address, ~address, command,
 * ~command (each LSB first), then a stop mark. Addresses above 0xFF use extended NEC, where
 * the 16-bit address replaces the address and its inverse.
 */
export function necFrame(address: number, command: number): number[] {
  const a = address & 0xffff;
  const addr16 = a > 0xff ? a : a | ((~a & 0xff) << 8);
  const c = command & 0xff;
  const bits = addr16 | (c << 16) | ((~c & 0xff) << 24);
  const out = [LEADER_MARK, LEADER_SPACE];
  for (let i = 0; i < 32; i++) out.push(BIT_MARK, (bits >>> i) & 1 ? ONE_SPACE : ZERO_SPACE);
  out.push(BIT_MARK);
  return out;
}

/** The NEC repeat code a remote sends every 108 ms while a key stays pressed. */
export const NEC_REPEAT = [LEADER_MARK, REPEAT_SPACE, BIT_MARK];

/** IR receivers in range of a remote, per simulated board. */
const receivers = new WeakMap<ModelRunner, Set<IrReceiver>>();

/**
 * A 38 kHz IR receiver module (TSOP38238 / VS1838B style). It demodulates the carrier, so DAT
 * idles HIGH and goes LOW for every mark it sees. The sketch decodes the pulse train, e.g.
 * with IRremote.
 */
export class IrReceiver {
  private queue: number[][] = [];
  private busy = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly dat: ArduinoPin | undefined,
  ) {
    if (dat) runner.setPin(dat, true);
    let set = receivers.get(runner);
    if (!set) receivers.set(runner, (set = new Set()));
    set.add(this);
  }

  /** Output a mark/space train (µs, starting with a mark). Trains queue up if one is playing. */
  receive(train: number[]): void {
    this.queue.push(train);
    if (!this.busy) this.next();
  }

  private next(): void {
    const train = this.queue.shift();
    if (!train || !this.dat) {
      this.busy = false;
      return;
    }
    this.busy = true;
    const pin = this.dat;
    const step = (i: number) => {
      const width = train[i];
      if (width === undefined) {
        this.runner.setPin(pin, true);
        this.next();
        return;
      }
      this.runner.setPin(pin, i % 2 === 1); // even entries are marks: output LOW
      this.runner.cpu.addClockEvent(() => step(i + 1), us(width));
    };
    step(0);
  }
}

/**
 * A handheld NEC remote. `press` sends one frame to every IR receiver on the same board and,
 * until `release`, a repeat code every 108 ms, as a real remote does while a key is held.
 */
export class IrRemote {
  /** NEC address the remote sends (0x00 for the common 21-key remotes). */
  address = 0;
  /** Command of the key currently held, if any. */
  held: number | undefined;
  private generation = 0;

  constructor(private readonly runner: ModelRunner) {}

  /** Press a key; `command` is its NEC command byte. */
  press(command: number): void {
    const generation = ++this.generation;
    this.held = command & 0xff;
    this.send(necFrame(this.address, this.held));
    const repeat = () => {
      if (generation !== this.generation || this.held === undefined) return;
      this.send(NEC_REPEAT);
      this.runner.cpu.addClockEvent(repeat, us(FRAME_PERIOD));
    };
    this.runner.cpu.addClockEvent(repeat, us(FRAME_PERIOD));
  }

  release(): void {
    this.generation++;
    this.held = undefined;
  }

  private send(train: number[]): void {
    for (const rx of receivers.get(this.runner) ?? []) rx.receive(train);
  }
}
