import { resolve, type BoardState, type Project, type Resolution } from "@iotsprout/circuit";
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
 * `runner.runFor` slices. It only re-resolves when the board or the project changed.
 */
export class CircuitGlue {
  private applied = new Map<ArduinoPin, boolean | undefined>();
  private analog = new Map<ArduinoPin, number>();
  private last?: { project: Project; key: string; res: Resolution };

  constructor(private readonly runner: AvrRunner) {}

  sync(project: Project): Resolution {
    const board = boardState(this.runner);
    const key = JSON.stringify(board);
    if (this.last?.project === project && this.last.key === key) return this.last.res;
    const res = resolve(project, board);
    this.last = { project, key, res };

    for (const pin of ARDUINO_PINS) {
      const want = res.inputs[pin];
      if (this.applied.get(pin) === want) continue;
      this.applied.set(pin, want);
      // Undriven pins float; sim-core then reads them as the internal pull-up leaves them.
      if (want === undefined) this.runner.releasePin(pin);
      else this.runner.setPin(pin, want);
    }
    for (const [pin, volts] of Object.entries(res.analog) as [ArduinoPin, number][]) {
      if (this.analog.get(pin) === volts) continue;
      this.analog.set(pin, volts);
      this.runner.setAnalog(pin, volts);
    }
    return res;
  }
}
