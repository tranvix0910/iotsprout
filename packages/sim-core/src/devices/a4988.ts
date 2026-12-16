import type { AvrRunner } from "../avr/AvrRunner";
import { PinLevels } from "./pinLevels";
import type { PinSource } from "./sevenSegment";

export interface A4988Pins {
  step?: PinSource;
  dir?: PinSource;
  /** Active LOW. Unwired reads LOW (enabled), as on the common carrier boards. */
  enable?: PinSource;
  ms1?: PinSource;
  ms2?: PinSource;
  ms3?: PinSource;
  /** Active LOW. Unwired reads HIGH (awake), the carrier boards' pull-up. */
  sleep?: PinSource;
  /** Active LOW. Floating on the chip; unwired is taken as tied HIGH (to SLEEP). */
  reset?: PinSource;
}

/** Electrical position unit: one sixteenth step, 90°/16 of the electrical angle. */
const UNITS_PER_STEP = 16;
/** One electrical turn is four full steps. */
const CYCLE = 4 * UNITS_PER_STEP;
/** Home state: 45° electrical (datasheet: power-up and RESET). */
const HOME = UNITS_PER_STEP / 2;

/**
 * An Allegro A4988 microstepping driver with a bipolar stepper on its outputs. Each rising STEP
 * edge moves the translator one microstep (DIR HIGH counts up); MS1–MS3 select full, half,
 * quarter, eighth or sixteenth steps (datasheet table 1). Phase currents are cos/sin of the
 * electrical angle, so Home (45°) and every full step drive both coils at 70.71%.
 * ENABLE HIGH turns the outputs off while the translator keeps counting; SLEEP LOW turns them
 * off and ignores STEP; RESET LOW returns the translator to Home and ignores STEP. Changing to
 * a coarser mode moves to the next valid position for it on the next STEP.
 *
 * The rotor follows the translator while the outputs are on. When they come back on, it
 * jumps to the nearest position with the translator's electrical phase, which is how a real
 * motor loses or gains steps.
 * shortcut: no current limit, decay modes or step timing limits; the rotor is never slower
 * than the steps.
 */
export class A4988 {
  /** Translator position in sixteenth steps. */
  private electrical = HOME;
  /** Rotor position in sixteenth steps since power-on (Home = 0 steps). */
  private rotor = HOME;
  private readonly levels: PinLevels;

  constructor(
    runner: AvrRunner,
    private readonly pins: A4988Pins,
    /** Full steps per revolution of the motor. */
    readonly stepsPerRevolution = 200,
  ) {
    let wasOn = true;
    let wasReset = false;
    this.levels = new PinLevels(runner, Object.values(pins), (pin, high) => {
      if (pin === pins.step && high) this.step();
      const inReset = !this.level("reset", true);
      if (inReset && !wasReset) this.home();
      wasReset = inReset;
      const on = this.outputsOn;
      if (on && !wasOn) this.follow();
      wasOn = on;
    });
    wasOn = this.outputsOn;
  }

  private level(name: keyof A4988Pins, idle: boolean): boolean {
    return this.levels.get(this.pins[name], idle);
  }

  /** True while ENABLE is LOW and SLEEP is HIGH. */
  get outputsOn(): boolean {
    return !this.level("enable", false) && this.level("sleep", true);
  }

  /** Microstep size in sixteenth steps for the current MS1–MS3 levels. */
  get resolution(): number {
    const ms = [this.level("ms1", false), this.level("ms2", false), this.level("ms3", false)];
    const code = (ms[0] ? 1 : 0) | (ms[1] ? 2 : 0) | (ms[2] ? 4 : 0);
    // 000 full, 100 half, 010 quarter, 110 eighth, 111 sixteenth.
    const size: Record<number, number> = { 0: 16, 1: 8, 2: 4, 3: 2, 7: 1 };
    return size[code] ?? 1;
  }

  /** Rotor position in full steps (fractions for microsteps). */
  get steps(): number {
    return (this.rotor - HOME) / UNITS_PER_STEP;
  }

  /** Shaft angle in degrees, 0–360. */
  get angle(): number {
    const deg = (this.steps * 360) / this.stepsPerRevolution;
    return ((deg % 360) + 360) % 360;
  }

  /** Phase 1 and phase 2 current in % of the full-scale current. */
  coilCurrents(): [number, number] {
    if (!this.outputsOn) return [0, 0];
    const theta = (this.electrical / CYCLE) * 2 * Math.PI;
    return [100 * Math.cos(theta), 100 * Math.sin(theta)];
  }

  private step(): void {
    if (!this.level("sleep", true) || !this.level("reset", true)) return;
    const size = this.resolution;
    const up = this.level("dir", false);
    // Full steps sit at 45° + n·90°; finer modes on multiples of their size from 0°.
    const offset = size === UNITS_PER_STEP ? HOME : 0;
    const e = this.electrical - offset;
    const next = up ? (Math.floor(e / size) + 1) * size : (Math.ceil(e / size) - 1) * size;
    const delta = next + offset - this.electrical;
    this.electrical += delta;
    if (this.outputsOn) this.rotor += delta;
  }

  private home(): void {
    const off = (((this.electrical - HOME) % CYCLE) + CYCLE) % CYCLE;
    this.electrical -= off > CYCLE / 2 ? off - CYCLE : off;
    if (this.outputsOn) this.follow();
  }

  /** Move the rotor to the nearest position in phase with the translator. */
  private follow(): void {
    const off = (((this.electrical - this.rotor) % CYCLE) + CYCLE) % CYCLE;
    this.rotor += off > CYCLE / 2 ? off - CYCLE : off;
  }
}
