import {
  AnalogCircuit,
  hasAnalogParts,
  LogicCircuit,
  resolveWithModels,
  type BoardState,
  type Project,
  type Resolution,
} from "@iotsprout/circuit";
import { ARDUINO_PINS, pinOf, type ArduinoPin, type AvrRunner } from "@iotsprout/sim-core";

const bitOf = (runner: AvrRunner, pin: ArduinoPin, reg: "DDR" | "PORT" | "PIN") => {
  const { port, bit } = pinOf(pin);
  return ((runner.cpu.data[runner.ports[port].portConfig[reg]] ?? 0) & (1 << bit)) !== 0;
};

/** Whether the sketch has set the pin to OUTPUT. */
export const isOutput = (runner: AvrRunner, pin: ArduinoPin) => bitOf(runner, pin, "DDR");

/** Level an output pin actually drives. Unlike readPin (PORT), this includes PWM timer output. */
export const outputLevel = (runner: AvrRunner, pin: ArduinoPin) => bitOf(runner, pin, "PIN");

/** What the board drives right now: output levels, and inputs with INPUT_PULLUP. */
export function boardState(runner: AvrRunner): BoardState {
  const state: BoardState = { outputs: {}, pullups: [] };
  for (const pin of ARDUINO_PINS) {
    if (isOutput(runner, pin)) state.outputs[pin] = outputLevel(runner, pin);
    else if (bitOf(runner, pin, "PORT")) state.pullups!.push(pin);
  }
  return state;
}

/**
 * Connects a running sketch to a circuit: board outputs → circuit → part states, and the
 * circuit's levels and voltages back into the board's input pins. Call `sync` between
 * `runner.runFor` slices. Like the playground, logic parts and capacitors follow every pin edge
 * in simulated time, and relays switch their contacts.
 */
export class CircuitGlue {
  private applied = new Map<ArduinoPin, boolean | undefined>();
  private analogApplied = new Map<ArduinoPin, number>();
  private last?: { project: Project; key: string; res: Resolution };
  private levels = new Map<ArduinoPin, boolean>();
  private modes = { outputs: [] as ArduinoPin[], pullups: [] as ArduinoPin[] };
  private modesKey = "";
  private logic?: LogicCircuit;
  private analog?: AnalogCircuit;
  /** The project the logic and analog circuits were built from. */
  private built?: Project;

  constructor(
    private readonly runner: AvrRunner,
    /** Pins a device model drives (an HC-SR04's ECHO); the circuit must not override them. */
    private readonly skip: ReadonlySet<string> = new Set(),
  ) {
    runner.onPortWrite(() => {
      const board = boardState(runner);
      const outputs = Object.keys(board.outputs) as ArduinoPin[];
      const key = JSON.stringify([outputs, board.pullups]);
      if (key === this.modesKey) return;
      this.modesKey = key;
      this.modes = { outputs, pullups: board.pullups as ArduinoPin[] };
      this.logic?.modes(this.modes, runner.millis);
      this.analog?.modes(this.modes, runner.millis);
    });
    runner.onArduinoPin((pin, high) => {
      this.levels.set(pin, high);
      this.logic?.pin(pin, high, runner.millis);
      this.analog?.pin(pin, high, runner.millis);
    });
  }

  private build(project: Project): void {
    const ms = this.runner.millis;
    // Logic keeps its state for the whole run (as in the playground); analog restarts from its
    // DC point when the circuit is edited (a button pressed).
    if (!this.built) {
      const logic = new LogicCircuit(project);
      if (logic.active) {
        logic.modes(this.modes, ms);
        for (const [pin, high] of this.levels) logic.pin(pin, high, ms);
        this.logic = logic;
      }
    }
    this.analog = undefined;
    if (hasAnalogParts(project)) {
      const analog = new AnalogCircuit(project, ms);
      if (analog.active) {
        analog.modes(this.modes, ms);
        for (const [pin, high] of this.levels) analog.pin(pin, high, ms);
        this.analog = analog;
      }
    }
    this.built = project;
  }

  sync(project: Project): Resolution {
    if (project !== this.built) this.build(project);
    const ms = this.runner.millis;
    const driven = this.logic?.outputs(ms);
    const board: BoardState = { ...boardState(this.runner), ...(driven && { driven }) };
    const key = JSON.stringify(board);
    // A charging capacitor changes with time alone, so it is never served from the cache.
    const timeless = !this.analog?.reactive;
    if (timeless && this.last?.project === project && this.last.key === key) return this.last.res;
    const analog = this.analog?.frame(ms, board);
    const { resolution: res } = resolveWithModels(project, analog ? { ...board, analog } : board);
    this.last = { project, key, res };

    for (const pin of ARDUINO_PINS) {
      if (this.skip.has(pin)) continue;
      const want = res.inputs[pin];
      if (this.applied.get(pin) === want) continue;
      this.applied.set(pin, want);
      // Undriven pins float; sim-core then reads them as the internal pull-up leaves them.
      if (want === undefined) this.runner.releasePin(pin);
      else this.runner.setPin(pin, want);
    }
    for (const [pin, volts] of Object.entries(res.analog) as [ArduinoPin, number][]) {
      if (this.skip.has(pin) || this.analogApplied.get(pin) === volts) continue;
      this.analogApplied.set(pin, volts);
      this.runner.setAnalog(pin, volts);
    }
    return res;
  }
}
