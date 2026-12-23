import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * An FC-51 style IR obstacle module: an IR LED, a photodiode and an LM393 comparator. OUT goes
 * LOW (and the module's green LED lights) while an object is closer than `range` cm, the
 * distance set with the module's trimmer (2–30 cm per the module's spec sheet, 10 cm here by
 * default).
 *
 * Known limits: the reflectance of the object (black objects are seen much closer) and ambient
 * IR (sunlight) are not modelled; the switch point has no hysteresis.
 */
export class IrObstacleSensor {
  /** Distance to the nearest object in front, cm (Infinity: nothing). */
  private distanceCm = Infinity;
  private rangeCm = 10;

  constructor(
    private readonly runner: ModelRunner,
    private readonly out: ArduinoPin | undefined,
  ) {
    this.apply();
  }

  get distance(): number {
    return this.distanceCm;
  }
  set distance(cm: number) {
    this.distanceCm = Number.isNaN(cm) ? Infinity : Math.max(0, cm);
    this.apply();
  }

  get range(): number {
    return this.rangeCm;
  }
  set range(cm: number) {
    this.rangeCm = clamp(cm, 2, 30);
    this.apply();
  }

  get detected(): boolean {
    return this.distanceCm <= this.rangeCm;
  }

  private apply(): void {
    if (this.out) this.runner.setPin(this.out, !this.detected);
  }
}

/** Sensors on a Pololu QTR-8 array, 9.525 mm (0.375") apart. */
export const QTR_PITCH_M = 0.009525;
// QTR-8RC: the output capacitor discharges through the phototransistor. Pololu's product page:
// "as low as several dozen microseconds" on white and up to "a few milliseconds" on black.
const QTR_WHITE_US = 80;
const QTR_BLACK_US = 2500;

/** Decay time of a QTR-RC channel for a reflectance 0 (black) to 1 (white), µs. */
export function qtrDecayMicros(reflectance: number): number {
  const r = clamp(reflectance, 0, 1);
  return QTR_BLACK_US - (QTR_BLACK_US - QTR_WHITE_US) * r;
}

/** QTR-A output for a reflectance 0 (black) to 1 (white), V at 5 V supply. */
export function qtrAnalogVolts(reflectance: number): number {
  return 0.25 + 4.5 * (1 - clamp(reflectance, 0, 1));
}

/**
 * A Pololu QTR-8RC or QTR-8A reflectance sensor array (8 IR emitter/phototransistor pairs).
 *
 * RC version: each channel is read by timing. The sketch drives the pin HIGH for about 10 µs
 * (charging the output capacitor), switches it to an input, and times how long it takes to read
 * LOW: a short time over white, a long one over black. The model keeps the line HIGH for
 * qtrDecayMicros(reflectance) after the pin becomes an input, then pulls it LOW.
 *
 * A version: each channel is an analog voltage, high over black and low over white.
 *
 * With LEDON wired to a pin held LOW the emitters are off and every channel reads as black.
 *
 * Known limits: decay time is linear in reflectance (the real curve is closer to logarithmic);
 * no ambient light, no sensor-to-sensor spread, and no dependence on the height above the floor
 * other than what the sandbox passes in as reflectance.
 */
export class QtrArray {
  /** Reflectance under each sensor, 0 (black) to 1 (white). */
  readonly reflectance = new Float64Array(8).fill(1);
  private readonly charged: (number | undefined)[] = [];
  private readonly timers: ((() => void) | undefined)[] = [];

  constructor(
    private readonly runner: ModelRunner,
    readonly pins: (ArduinoPin | undefined)[],
    readonly kind: "rc" | "analog",
    private readonly ledOn?: ArduinoPin,
  ) {
    if (kind === "analog") {
      pins.forEach((p, i) => p && runner.setAnalog(p, () => qtrAnalogVolts(this.seen(i))));
      return;
    }
    // A port listener sees pinMode changes too, which is when a reading starts.
    runner.onPortWrite(() => {
      pins.forEach((p, i) => {
        if (!p) return;
        if (runner.isOutput(p)) {
          if (runner.readPin(p)) this.charged[i] = runner.cpu.cycles;
          const t = this.timers[i];
          if (t) runner.cpu.clearClockEvent(t);
          this.timers[i] = undefined;
          return;
        }
        if (this.charged[i] === undefined || this.timers[i]) return;
        this.charged[i] = undefined;
        runner.setPin(p, true);
        const done = () => {
          this.timers[i] = undefined;
          runner.setPin(p, false);
        };
        this.timers[i] = done;
        runner.cpu.addClockEvent(done, us(qtrDecayMicros(this.seen(i))));
      });
    });
  }

  /** Board pins the array drives (RC pins only while they are inputs). */
  get drives(): ArduinoPin[] {
    return this.pins.filter((p): p is ArduinoPin => p !== undefined);
  }

  /** Reflectance a channel reports, black when the emitters are switched off. */
  private seen(i: number): number {
    const off =
      this.ledOn !== undefined &&
      this.runner.isOutput(this.ledOn) &&
      !this.runner.readPin(this.ledOn);
    return off ? 0 : (this.reflectance[i] ?? 1);
  }
}

/**
 * A wheel encoder: the LM393 slotted optical "speed sensor" module with a 20-slot disc (OUTA
 * only), or a Hall quadrature encoder on a gear motor (OUTA and OUTB, B a quarter period behind
 * A when turning forward). `ppr` is pulses per wheel revolution on each channel.
 *
 * The sandbox sets `angle` (radians of wheel rotation, forward positive) every millisecond;
 * the edges between the previous angle and the new one are spread evenly over the next
 * millisecond, so a fast wheel still gives clean, evenly spaced pulses.
 *
 * Known limits: no contact bounce or slot-edge jitter; at most 50 edges per millisecond per
 * channel are produced (25 kHz), beyond that edges are dropped as a real module would blur them.
 */
export class WheelEncoder {
  /** Pulses per revolution on each channel. */
  ppr = 20;
  /** Edges counted so far on A (rising and falling), forward positive. */
  count = 0;
  private quarter = 0;
  private angleRad = 0;
  private queue: [boolean, boolean][] = [];
  private stepping = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly a: ArduinoPin | undefined,
    private readonly b: ArduinoPin | undefined,
  ) {
    this.drive(...this.levels(0));
  }

  get drives(): ArduinoPin[] {
    return [this.a, this.b].filter((p): p is ArduinoPin => p !== undefined);
  }

  get angle(): number {
    return this.angleRad;
  }
  set angle(rad: number) {
    if (!Number.isFinite(rad)) return;
    this.angleRad = rad;
    // Quarter periods: A and B each change once every two quarters.
    const target = Math.floor((rad / (2 * Math.PI)) * this.ppr * 4);
    let n = target - this.quarter;
    const dir = Math.sign(n);
    n = Math.min(Math.abs(n), 100);
    for (let i = 0; i < n; i++) {
      this.quarter += dir;
      this.queue.push(this.levels(this.quarter));
    }
    this.quarter = target;
    if (!this.stepping) this.next(n);
  }

  /** A and B for a quarter-period index: A leads B by a quarter period going forward. */
  private levels(q: number): [boolean, boolean] {
    const phase = ((q % 4) + 4) % 4;
    return [phase === 0 || phase === 1, phase === 1 || phase === 2];
  }

  private drive(a: boolean, b: boolean): void {
    if (this.a) this.runner.setPin(this.a, a);
    if (this.b) this.runner.setPin(this.b, b);
  }

  private next(batch: number): void {
    const level = this.queue.shift();
    if (!level) {
      this.stepping = false;
      return;
    }
    this.stepping = true;
    const wasA = this.a ? this.runner.readPin(this.a) : undefined;
    this.drive(...level);
    if (wasA !== undefined && wasA !== level[0]) this.count++;
    const gap = Math.max(1, Math.floor(CLOCK_HZ / 1000 / Math.max(1, batch)));
    this.runner.cpu.addClockEvent(() => this.next(batch), gap);
  }
}

/**
 * A limit switch or bumper module (KW12-3 microswitch on a breakout with a pull-up and an LED):
 * SIG is pulled HIGH, and reads LOW while the lever is pressed. The sandbox presses it while the
 * switch's contact area touches anything.
 */
export class LimitSwitch {
  private down = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly sig: ArduinoPin | undefined,
  ) {
    this.apply();
  }

  get pressed(): boolean {
    return this.down;
  }
  set pressed(v: boolean) {
    if (v === this.down) return;
    this.down = v;
    this.apply();
  }

  private apply(): void {
    if (this.sig) this.runner.setPin(this.sig, !this.down);
  }
}

/**
 * Argent Data Systems / SparkFun weather meter wind vane: a reed switch per direction closes a
 * resistor to ground; with the datasheet's 10 kΩ pull-up the voltage tells the direction.
 * Resistances for the 16 directions (degrees clockwise from the vane's north mark), from the
 * weather meter datasheet.
 */
export const WIND_VANE_OHMS: [number, number][] = [
  [0, 33000],
  [22.5, 6570],
  [45, 8200],
  [67.5, 891],
  [90, 1000],
  [112.5, 688],
  [135, 2200],
  [157.5, 1410],
  [180, 3900],
  [202.5, 3140],
  [225, 16000],
  [247.5, 14120],
  [270, 120000],
  [292.5, 42120],
  [315, 64900],
  [337.5, 21880],
];
/** Anemometer: one switch closure per second is 2.4 km/h (weather meter datasheet). */
export const ANEMOMETER_KMH_PER_HZ = 2.4;

/** Vane voltage with a 10 kΩ pull-up to 5 V for a wind from `deg` (nearest of 16 positions). */
export function windVaneVolts(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  const i = Math.round(d / 22.5) % 16;
  const r = WIND_VANE_OHMS[i]![1];
  return (5 * r) / (r + 10000);
}

/**
 * The weather meter's wind sensors: the vane on an analog pin (VANE, through the 10 kΩ pull-up
 * on the module) and the anemometer's reed switch on a digital pin (SPEED), closing to ground
 * once per cup rotation, ANEMOMETER_KMH_PER_HZ per closure per second. The switch is closed for
 * half of each rotation.
 *
 * Known limits: the vane snaps to the nearest of its 16 positions instantly (no inertia or
 * overshoot), and the cups start and stop with the wind (no spin-down).
 */
export class WindSensor {
  /** Wind speed at the sensor, km/h. */
  speed = 0;
  /** Direction the wind comes from, degrees clockwise from the vane's north mark. */
  direction = 0;
  /** Closures so far. */
  closures = 0;
  private closed = false;

  constructor(
    private readonly runner: ModelRunner,
    vane: ArduinoPin | undefined,
    private readonly pulse: ArduinoPin | undefined,
  ) {
    if (vane) runner.setAnalog(vane, () => windVaneVolts(this.direction));
    if (pulse) runner.setPin(pulse, true);
    let phase = 0;
    // Advance the cups once a millisecond; a closure is half a turn.
    const tick = () => {
      phase += Math.max(0, this.speed) / ANEMOMETER_KMH_PER_HZ / 1000;
      const closed = phase % 1 >= 0.5;
      if (closed !== this.closed) {
        this.closed = closed;
        if (closed) this.closures++;
        if (this.pulse) this.runner.setPin(this.pulse, !closed);
      }
      runner.cpu.addClockEvent(tick, CLOCK_HZ / 1000);
    };
    runner.cpu.addClockEvent(tick, CLOCK_HZ / 1000);
  }

  get drives(): ArduinoPin[] {
    return this.pulse ? [this.pulse] : [];
  }
}

/**
 * A 4-wire resistive touch panel (the kind under a ball-on-plate table). Two resistive sheets
 * face each other: the X sheet has electrodes X+ and X− at its left and right edges, the Y sheet
 * Y+ and Y− at its top and bottom. Pressing joins the sheets at the touch point. To read X the
 * sketch drives X+ HIGH and X− LOW (a voltage gradient across the X sheet) and reads the Y sheet
 * on Y+ with analogRead: it sees the gradient's voltage at the touch point, x · 5 V, with x from
 * 0 at X− to 1 at X+. Y is read the same way with the roles swapped (TI application report
 * SBAA155, "4-wire and 8-wire resistive touch-screen controller").
 *
 * Here Y+ and X+ go to analog pins; the model works out what analogRead sees from the levels
 * the sketch drives on the four pins. `x` and `y` are fractions of the panel (0–1); `touched`
 * says whether anything presses on it.
 *
 * Known limits: the sheets are ideal linear resistors (real panels are 1–2 % non-linear) and
 * the reading settles at once (a real panel needs a few µs after switching); the ADC input
 * current is ignored; an untouched sheet reads 0 V, as with the usual pull-down; touch pressure
 * (the Z reading) is not modelled.
 */
export class TouchPanel {
  x = 0.5;
  y = 0.5;
  touched = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: { xp?: ArduinoPin; xm?: ArduinoPin; yp?: ArduinoPin; ym?: ArduinoPin },
  ) {
    const { xp, yp } = pins;
    if (yp && runner.adcChannel(yp) !== undefined) runner.setAnalog(yp, () => this.read("x"));
    if (xp && runner.adcChannel(xp) !== undefined) runner.setAnalog(xp, () => this.read("y"));
  }

  get drives(): ArduinoPin[] {
    return [this.pins.xp, this.pins.yp].filter((p): p is ArduinoPin => p !== undefined);
  }

  /** Level a pin is driven to: 1 HIGH, 0 LOW, undefined while it is an input. */
  private level(pin: ArduinoPin | undefined): number | undefined {
    if (!pin || !this.runner.isOutput(pin)) return undefined;
    return this.runner.readPin(pin) ? 1 : 0;
  }

  /** Volts on the sense electrode while the other sheet carries a gradient. */
  private read(axis: "x" | "y"): number {
    const [hi, lo] = axis === "x" ? [this.pins.xp, this.pins.xm] : [this.pins.yp, this.pins.ym];
    const a = this.level(hi),
      b = this.level(lo);
    if (!this.touched || a === undefined || b === undefined) return 0;
    const f = clamp(axis === "x" ? this.x : this.y, 0, 1);
    return 5 * (b + (a - b) * f);
  }
}
