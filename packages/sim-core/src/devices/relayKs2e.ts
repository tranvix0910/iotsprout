import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import { PinLevels } from "./pinLevels";
import type { PinSource } from "./sevenSegment";

export interface RelayPins {
  coil1?: PinSource;
  coil2?: PinSource;
}

export interface RelayTiming {
  operateMs?: number;
  releaseMs?: number;
}

const NOMINAL = 5;
/** Must-operate and must-release voltage of a 5 V relay: 75% and 10% of nominal. */
const OPERATE_V = 0.75 * NOMINAL;
const RELEASE_V = 0.1 * NOMINAL;

/**
 * A KS2E-M-DC5 double-pole double-throw relay with a 5 V coil. The armature pulls in once the
 * coil voltage (either polarity) reaches the must-operate voltage and drops out at the
 * must-release voltage; in between it keeps its state. Contacts move after the operate or
 * release time: P1/P2 connect to NC1/NC2 at rest and to NO1/NO2 when energized. The coil is
 * driven by two pins (5 V when they differ) or by setting `coilVolts` from outside.
 *
 * The 75%/10% thresholds are the usual limits for 5 V signal relays (KEMET's EB2 5 V sheet
 * gives 3.75 V and 0.5 V). The KS2E-M-DC5 datasheet was not available, so the 5 ms operate and
 * 3 ms release defaults are typical miniature-relay figures, not that part's.
 * shortcut: no contact bounce and no coil inductance.
 */
export class RelayKs2e {
  readonly operateMs: number;
  readonly releaseMs: number;
  /** Armature position: true once pulled in. */
  energized = false;
  private volts = 0;
  /** Where the armature is heading, if it is on its way. */
  private target = false;
  private generation = 0;
  private readonly levels: PinLevels;

  constructor(
    private readonly runner: AvrRunner,
    private readonly pins: RelayPins,
    timing: RelayTiming = {},
  ) {
    this.operateMs = timing.operateMs ?? 5;
    this.releaseMs = timing.releaseMs ?? 3;
    this.levels = new PinLevels(runner, [pins.coil1, pins.coil2], () => this.fromPins());
    if (pins.coil1 !== undefined || pins.coil2 !== undefined) this.fromPins();
  }

  /** Voltage across the coil (COIL1 − COIL2). */
  get coilVolts(): number {
    return this.volts;
  }
  set coilVolts(v: number) {
    this.volts = Number.isFinite(v) ? v : 0;
    const magnitude = Math.abs(this.volts);
    if (magnitude >= OPERATE_V) this.moveTo(true);
    else if (magnitude <= RELEASE_V) this.moveTo(false);
  }

  /** Which throw each pole connects to. */
  contacts(): { P1: "NC1" | "NO1"; P2: "NC2" | "NO2" } {
    return this.energized ? { P1: "NO1", P2: "NO2" } : { P1: "NC1", P2: "NC2" };
  }

  private fromPins(): void {
    const level = (p: PinSource | undefined) => (this.levels.get(p, false) ? NOMINAL : 0);
    this.coilVolts = level(this.pins.coil1) - level(this.pins.coil2);
  }

  private moveTo(on: boolean): void {
    if (on === this.target) return;
    this.target = on;
    const generation = ++this.generation;
    const ms = on ? this.operateMs : this.releaseMs;
    const apply = () => {
      if (generation === this.generation) this.energized = on;
    };
    if (ms <= 0) apply();
    else this.runner.cpu.addClockEvent(apply, Math.round((ms / 1000) * CLOCK_HZ));
  }
}
