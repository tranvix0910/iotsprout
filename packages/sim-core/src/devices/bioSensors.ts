import type { ArduinoPin } from "../avr/pins";
import type { ModelRunner } from "./runner";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * A MyoWare-style EMG muscle sensor (X5 exoskeleton, X6 prosthetic hand). Electrodes on the
 * skin pick up the muscle's electrical activity; the board amplifies, rectifies and smooths it,
 * so its SIG output is the signal's envelope: about `rest` volts with the muscle relaxed, rising
 * in proportion to the muscle's activation up to `rest + gain` volts at a full contraction
 * (MyoWare 2.0 datasheet: envelope output 0 to VCC; gain set by the on-board trimmer). The
 * envelope carries a little noise, about 2 % of full scale, which a sketch must filter or set
 * its threshold above.
 *
 * `activation` (0–1) is set from the canvas slider, or by the 3D world from the wearer's scripted
 * muscle (packages/world humanArm and the EMG sensor mount).
 *
 * Known limits: no raw EMG signal (only the envelope), no motion artefacts, electrode placement
 * or skin impedance; the noise is white, drawn per analogRead from a deterministic generator,
 * not the 20–500 Hz band of real EMG.
 */
export class EmgSensor {
  /** Muscle activation 0–1. */
  activation = 0;
  /** Envelope with the muscle relaxed, V. */
  rest = 0.3;
  /** Envelope rise at full activation, V. */
  gain = 3.2;
  /** Noise, V (standard deviation). */
  noise = 0.06;
  private seed = 0x9e3779b9;

  constructor(
    private readonly runner: ModelRunner,
    readonly sig: ArduinoPin | undefined,
  ) {
    if (sig && runner.adcChannel(sig) !== undefined) runner.setAnalog(sig, () => this.volts());
  }

  /** SIG in volts, as analogRead samples it. */
  volts(): number {
    return clamp(
      this.rest + this.gain * clamp(this.activation, 0, 1) + this.noise * this.normal(),
      0,
      5,
    );
  }

  get drives(): ArduinoPin[] {
    return this.sig ? [this.sig] : [];
  }

  /** A standard normal draw (Box–Muller on a xorshift32), deterministic per run. */
  private normal(): number {
    const u = 1 - this.next(),
      v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  private next(): number {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 2 ** 32;
  }
}

/**
 * An Interlink FSR 402 force-sensing resistor in a voltage divider with a fixed resistor to
 * ground, read on an analog pin. The FSR's resistance falls roughly as 1/F above its ~0.1 N
 * turn-on force (FSR 400 series integration guide, fig. 2, read on log-log axes: about 6 kΩ at 1 N;
 * this fit gives 600 Ω at 10 N), so with the divider
 *
 *   V_out = V_cc · R_m / (R_m + R_fsr),   R_fsr = k / F
 *
 * the output rises steeply at light touch and flattens toward VCC at high force. `force` (N) is
 * set from the canvas or by the 3D world from the contact force on the pad (sensor mount "fsr").
 *
 * Known limits: no hysteresis, drift or creep (real FSRs read 10–20 % differently loading and
 * unloading); the 1/F law with k = 6 kΩ·N is one fit to the guide's curve; below 0.1 N the FSR is
 * open (above 10 MΩ).
 */
export class Fsr {
  /** Force on the pad, N. */
  force = 0;
  /** Divider resistor to ground, Ω. */
  divider = 10_000;

  constructor(
    private readonly runner: ModelRunner,
    readonly out: ArduinoPin | undefined,
  ) {
    if (out && runner.adcChannel(out) !== undefined) runner.setAnalog(out, () => this.volts());
  }

  get drives(): ArduinoPin[] {
    return this.out ? [this.out] : [];
  }

  /** Resistance at `force` N, Ω. */
  static resistance(force: number): number {
    return force < 0.1 ? 1e7 : 6000 / force;
  }

  volts(): number {
    return (5 * this.divider) / (this.divider + Fsr.resistance(this.force));
  }
}
