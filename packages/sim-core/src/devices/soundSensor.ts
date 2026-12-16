import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const BIAS = 2.5; // V: the electret preamp output sits mid-supply in silence
const MAX_SWING = 2.5; // V: loudest sound swings rail to rail

/**
 * A microphone module (KY-037 / KY-038 style): an electret mic, a preamp and an LM393
 * comparator. AOUT is the audio waveform, a sine of `frequency` Hz around 2.5 V whose swing is
 * `level` × 2.5 V. DOUT is the comparator output: HIGH while AOUT is above `threshold` volts (the
 * trimmer), so a loud enough sound makes it pulse at the sound's frequency, as on the module.
 * analogRead samples the waveform at the moment of conversion.
 */
export class SoundSensor {
  private amplitude = 0;
  private hz = 1000;
  private limit: number;
  private readonly toggle = () => this.reschedule(true);

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: { aout?: ArduinoPin; dout?: ArduinoPin },
    threshold = 3,
  ) {
    this.limit = threshold;
    if (pins.aout) runner.setAnalog(pins.aout, () => this.voltsAt(runner.cpu.cycles));
    this.reschedule();
  }

  /** Loudness, 0 (silence) to 1 (full swing). */
  get level(): number {
    return this.amplitude;
  }
  set level(v: number) {
    this.amplitude = Math.min(1, Math.max(0, v));
    this.reschedule();
  }

  /** Tone frequency in Hz. */
  get frequency(): number {
    return this.hz;
  }
  set frequency(v: number) {
    // Bounded to the audio band: DOUT schedules two events per period.
    this.hz = Math.min(20_000, Math.max(1, v));
    this.reschedule();
  }

  /** Comparator reference in volts. */
  get threshold(): number {
    return this.limit;
  }
  set threshold(v: number) {
    this.limit = v;
    this.reschedule();
  }

  /** AOUT at a CPU cycle count. */
  voltsAt(cycles: number): number {
    const t = cycles / CLOCK_HZ;
    return BIAS + this.amplitude * MAX_SWING * Math.sin(2 * Math.PI * this.hz * t);
  }

  // DOUT is HIGH for the part of each period where the sine is above the threshold. Rather than
  // poll, schedule an event at each crossing. Levels are taken just after "now" so an event that
  // lands on a crossing (rounded to a whole cycle) sees the new side.
  private reschedule(firing = false): void {
    const cpu = this.runner.cpu;
    // Clearing the event that is firing corrupts avr8js's event list, so only clear from setters.
    if (!firing) cpu.clearClockEvent(this.toggle);
    const swing = this.amplitude * MAX_SWING;
    const x = swing > 0 ? (this.limit - BIAS) / swing : Infinity;
    const period = CLOCK_HZ / this.hz;
    const guard = period * 1e-3;
    if (x >= 1 || x <= -1) return this.set(x <= -1);
    this.set(this.voltsAt(cpu.cycles + guard) > this.limit);
    const rise = Math.asin(x) / (2 * Math.PI); // phase (0–1) where the rising sine passes x
    const phase = (cpu.cycles + guard) / period;
    const ahead = (c: number) => (((c - phase) % 1) + 1) % 1;
    const next = Math.min(ahead(rise), ahead(0.5 - rise)) * period + guard;
    cpu.addClockEvent(this.toggle, Math.max(1, Math.round(next)));
  }

  private set(high: boolean): void {
    if (this.pins.dout) this.runner.setPin(this.pins.dout, high);
  }
}
