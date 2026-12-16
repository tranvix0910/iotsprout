import type { AvrRunner } from "../avr/AvrRunner";
import { drivenLevel, type PinSource } from "./sevenSegment";

/** Positions are counted in sixteenth steps, the A4988's finest resolution. */
const UNITS = 16;
/** One electrical cycle (four full steps): the rotor can only align with the coils modulo this. */
const CYCLE = 4 * UNITS;

/** Microstep resolution for MS1, MS2, MS3 (Allegro A4988 datasheet, table 1). */
export function a4988Microsteps(ms1: boolean, ms2: boolean, ms3: boolean): 1 | 2 | 4 | 8 | 16 {
  if (ms1 && ms2 && ms3) return 16;
  if (ms1 && ms2) return 8;
  if (ms2) return 4;
  if (ms1) return 2;
  return 1;
}

export interface A4988Pins {
  step?: PinSource;
  dir?: PinSource;
  enable?: PinSource;
  ms1?: PinSource;
  ms2?: PinSource;
  ms3?: PinSource;
  reset?: PinSource;
  sleep?: PinSource;
}

/**
 * An Allegro A4988 microstepping driver on a Pololu-style carrier, turning a bipolar stepper.
 * Each rising edge on STEP moves the translator one step of the size MS1–MS3 select, in the
 * direction DIR gives (HIGH = forward), to the next position of that resolution's table.
 * ENABLE HIGH turns the outputs off: the translator still counts steps but the rotor stays,
 * and on re-enable it snaps to the coil position nearest to where it rests. RESET LOW returns
 * the translator to its home state and ignores STEP; SLEEP LOW turns the outputs off and
 * ignores STEP. The carrier pulls MS1–MS3 and ENABLE low and SLEEP high; an unwired RESET is
 * taken as HIGH (Pololu boards tie it to SLEEP). Without motor power (VMOT) the rotor stays.
 */
export class A4988 {
  /** Translator position in sixteenth steps from power-on (the home state). */
  translator = 0;
  /** Rotor position in sixteenth steps. */
  rotor = 0;
  /** STEP pulses the translator took. */
  pulses = 0;
  private outputsOn: boolean;

  constructor(
    private readonly runner: AvrRunner,
    private readonly pins: A4988Pins,
    /** Full steps per revolution of the motor. */
    readonly stepsPerRevolution = 200,
    private readonly motorPower = true,
  ) {
    this.outputsOn = this.driving;
    const step = pins.step;
    const watched = new Set([pins.enable, pins.sleep, pins.reset]);
    runner.onArduinoPin((p, high) => {
      if (p === step && high) this.step();
      else if (watched.has(p)) this.update();
    });
  }

  private level(pin: PinSource | undefined, fallback: boolean): boolean {
    return drivenLevel(this.runner, pin) ?? fallback;
  }

  /** Microsteps per full step that MS1–MS3 select. */
  get microsteps(): number {
    const p = this.pins;
    return a4988Microsteps(
      this.level(p.ms1, false),
      this.level(p.ms2, false),
      this.level(p.ms3, false),
    );
  }

  /** Whether the outputs drive the coils: enabled, awake, out of reset and powered. */
  get driving(): boolean {
    const p = this.pins;
    return (
      this.motorPower &&
      !this.level(p.enable, false) &&
      this.level(p.sleep, true) &&
      this.level(p.reset, true)
    );
  }

  /** Shaft angle in degrees, 0–360. */
  get angle(): number {
    const deg = (this.rotor / UNITS) * (360 / this.stepsPerRevolution);
    return ((deg % 360) + 360) % 360;
  }

  /** Rotor position in full steps (fractional when microstepping). */
  get fullSteps(): number {
    return this.rotor / UNITS;
  }

  private step(): void {
    const p = this.pins;
    if (!this.level(p.sleep, true) || !this.level(p.reset, true)) return;
    const size = UNITS / this.microsteps;
    const before = this.translator;
    this.translator = this.level(p.dir, false)
      ? Math.floor(before / size) * size + size
      : Math.ceil(before / size) * size - size;
    this.pulses++;
    if (this.driving) this.rotor += this.translator - before;
  }

  /** ENABLE, SLEEP or RESET changed. */
  private update(): void {
    if (!this.level(this.pins.reset, true))
      this.translator = Math.round(this.translator / CYCLE) * CYCLE;
    const on = this.driving;
    if (on && !this.outputsOn) {
      // The coils pull the rotor to the nearest position with the translator's phase.
      this.rotor = this.translator + Math.round((this.rotor - this.translator) / CYCLE) * CYCLE;
    }
    this.outputsOn = on;
  }
}
