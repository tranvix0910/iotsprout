import {
  AnalogCircuit,
  directNetlist,
  hasAnalogParts,
  LogicCircuit,
  partDef,
  pinKey,
  relayModuleOn,
  resolveWithModels,
  type BoardPin,
  type BoardState,
  type Project,
  type Resolution,
} from "@iotsprout/circuit";
import type { PinChange, SimPin } from "@iotsprout/sim-core";

type ArduinoPin = SimPin;

/** A pin that toggled within this window counts as driven (PWM, tone), not as a steady level. */
const ACTIVE_MS = 30;

interface PinTrack {
  high: boolean;
  lastEdge: number;
  lastRise: number;
  /** Length of the last HIGH pulse and the last full period, in simulated ms. */
  pulse: number;
  period: number;
}

/**
 * Follows the simulator's pin batches and answers what the circuit needs: steady levels for
 * resolve(), pulse widths for servos, and frequencies for buzzers.
 */
export class PinTracker {
  private pins = new Map<ArduinoPin, PinTrack>();
  outputs = new Set<ArduinoPin>();
  pullups = new Set<ArduinoPin>();
  /** Simulated time of the latest batch. */
  now = 0;
  /** The project's gates, flip-flops and 74HC chips, fed every edge in order. */
  private logic: LogicCircuit | undefined;

  /** The project's analog parts, solved as one circuit and stepped with every pin edge. */
  private analog: AnalogCircuit | undefined;
  private analogProject: Project | undefined;

  /** Solves the project's analog circuit alongside the board, from simulated time `ms`. */
  useAnalog(project: Project, ms = 0): void {
    this.analogProject = project;
    this.analog = undefined;
    if (!hasAnalogParts(project)) return;
    const analog = new AnalogCircuit(project, ms);
    if (!analog.active) return;
    analog.modes({ outputs: [...this.outputs], pullups: [...this.pullups] }, ms);
    for (const [pin, t] of this.pins) analog.pin(pin, t.high, ms);
    this.analog = analog;
  }

  /** Runs the project's logic parts alongside the board, from the start of a run. */
  useLogic(project: Project): void {
    const logic = new LogicCircuit(project);
    this.logic = logic.active ? logic : undefined;
  }

  setModes(modes: { outputs: ArduinoPin[]; pullups: ArduinoPin[] }): void {
    this.outputs = new Set(modes.outputs);
    this.pullups = new Set(modes.pullups);
    this.logic?.modes(modes, this.now);
    this.analog?.modes(modes, this.now);
  }

  apply(changes: PinChange[], ms: number): void {
    for (const c of changes) {
      const t = this.pins.get(c.pin) ?? {
        high: false,
        lastEdge: -Infinity,
        lastRise: -Infinity,
        pulse: 0,
        period: 0,
      };
      if (c.high !== t.high) {
        if (c.high) {
          t.period = c.ms - t.lastRise;
          t.lastRise = c.ms;
        } else t.pulse = c.ms - t.lastRise;
        t.high = c.high;
        t.lastEdge = c.ms;
      }
      this.pins.set(c.pin, t);
      this.logic?.pin(c.pin, c.high, c.ms);
      this.analog?.pin(c.pin, c.high, c.ms);
    }
    this.now = Math.max(this.now, ms);
  }

  private toggling(pin: ArduinoPin): boolean {
    const t = this.pins.get(pin);
    return !!t && this.now - t.lastEdge < ACTIVE_MS && t.period > 0 && t.period < ACTIVE_MS;
  }

  /**
   * Board outputs for resolve(). A toggling pin counts as HIGH so a PWM LED or a buzzer is on.
   * With `project`, the analog circuit is rebuilt when the circuit was edited during the run.
   */
  board(project?: Project): BoardState {
    if (project && this.analogProject && project !== this.analogProject)
      this.useAnalog(project, this.now);
    const outputs: BoardState["outputs"] = {};
    for (const pin of this.outputs)
      outputs[pin as BoardPin] = !!this.pins.get(pin)?.high || this.toggling(pin);
    const driven = this.logic?.outputs(this.now);
    const state: BoardState = {
      outputs,
      pullups: [...this.pullups] as BoardPin[],
      ...(driven && { driven }),
    };
    const analog = this.analog?.frame(this.now, state);
    return analog ? { ...state, analog } : state;
  }

  /** Width of the last HIGH pulse in ms, if the pin is pulsing. */
  pulseWidth(pin: ArduinoPin): number | undefined {
    const t = this.pins.get(pin);
    // Servo pulses repeat every 20 ms; allow a few missed frames.
    return t && t.pulse > 0 && this.now - t.lastRise < 100 ? t.pulse : undefined;
  }

  /** Square-wave frequency in Hz, if the pin is toggling. */
  frequency(pin: ArduinoPin): number | undefined {
    return this.toggling(pin) ? 1000 / this.pins.get(pin)!.period : undefined;
  }

  reset(): void {
    this.pins.clear();
    this.outputs.clear();
    this.pullups.clear();
    this.now = 0;
    this.logic = undefined;
    this.analog = undefined;
    this.analogProject = undefined;
  }
}

/** What each part shows on the canvas while running. Keys are element property names. */
export type LiveProps = Record<string, Record<string, unknown>>;

export interface LiveFrame {
  resolution: Resolution;
  board: BoardState;
  props: LiveProps;
  /** Buzzers that are sounding, with their frequency in Hz. */
  tones: Record<string, number>;
}

/** Servo.h maps 544–2400 µs to 0–180°. */
export const servoAngle = (pulseMs: number) =>
  Math.round(Math.min(180, Math.max(0, ((pulseMs - 0.544) / (2.4 - 0.544)) * 180)));

/** Board pins wired (directly) to a pin of a part. */
function boardPinsOf(project: Project, part: string, pin: string): ArduinoPin[] {
  const net = directNetlist(project);
  const id = net.netOf.get(pinKey({ part, pin }));
  if (id === undefined) return [];
  return (net.nets[id]?.pins ?? []).flatMap((key) => {
    const [p = "", name = ""] = key.split(/:(.*)/s);
    const board = project.parts.find((x) => x.id === p);
    const sim = board ? partDef(board.type).board?.simPin(name) : undefined;
    return sim ? [sim] : [];
  });
}

/** Simulator pin of each board's built-in LED, and the element property that draws it. */
const BOARD_LED: Record<string, [ArduinoPin, string]> = {
  "arduino-uno": ["D13", "led13"],
  "arduino-nano": ["D13", "led13"],
  "arduino-mega": ["D13", "led13"],
  "arduino-leonardo": ["D13", "led13"],
  "nano-rp2040-connect": ["D6", "ledBuiltIn"], // GPIO 6 is LED_BUILTIN (header D13)
  franzininho: ["D1", "led1"], // PB1
  "esp32-devkit-v1": ["D2", "led1"], // GPIO 2
  "pi-pico": ["D25", "led"], // GP25
  "pi-pico-w": ["D25", "led"], // GP25: the simulator has no CYW43, see packages/circuit
  "arduino-micro": ["D13", "led"],
  "arduino-pro-mini": ["D13", "led"],
  // LED_BUILTIN drives the addressable RGB LED (arduino-esp32 variants: GPIO48 and GPIO8).
  "esp32-s3-devkitc-1": ["D48", "led"],
  "esp32-c3-devkitm-1": ["D8", "led"],
};

/** Segment order of the 7-segment element: A–G then DP. */
const SEGMENTS = ["A", "B", "C", "D", "E", "F", "G", "DP"];

export function liveFrame(project: Project, tracker: PinTracker): LiveFrame {
  const board = tracker.board(project);
  // Relay coils switch their contacts, which can change what the board reads.
  const { project: settled, resolution } = resolveWithModels(project, board);
  const props: LiveProps = {};
  const tones: Record<string, number> = {};
  for (const part of settled.parts) {
    const s = resolution.parts[part.id];
    const def = partDef(part.type);
    const ch = s?.channels ?? {};
    if (part.type === "led") props[part.id] = { value: !!s?.lit };
    else if (part.type === "rgb-led")
      props[part.id] = {
        ledRed: ch.red ? 1 : 0,
        ledGreen: ch.green ? 1 : 0,
        ledBlue: ch.blue ? 1 : 0,
      };
    else if (BOARD_LED[part.type]) {
      const [pin, prop] = BOARD_LED[part.type]!;
      props[part.id] = { [prop]: !!board.outputs[pin as BoardPin] };
    } else if (part.type === "led-bar-graph")
      props[part.id] = { values: Array.from({ length: 10 }, (_, i) => (ch[i + 1] ? 1 : 0)) };
    else if (def.analog?.meter)
      props[part.id] = { reading: resolution.analogError ? "" : (s?.reading ?? 0) };
    // The resolver lights single-digit displays; multi-digit ones come from their device model.
    else if ((part.type === "7segment" || part.type === "7segment-cc") && !def.model)
      props[part.id] = { values: SEGMENTS.map((seg) => (ch[seg] ? 1 : 0)) };
    else if (def.model === "relay-module") {
      // The coil LEDs and contacts follow the settled circuit; channels come from the pins.
      const channels = def.pins.filter((p) => p.name.startsWith("IN")).length;
      props[part.id] = { ledPower: true };
      for (let n = 1; n <= channels; n++) props[part.id]![`energized${n}`] = relayModuleOn(part, n);
    } else if (part.type === "buzzer" || part.type === "servo") {
      const load = def.behaviors.find((b) => b.kind === "load");
      const pins = load && s?.active ? boardPinsOf(project, part.id, load.signal) : [];
      if (part.type === "buzzer") {
        const hz = pins.map((p) => tracker.frequency(p)).find((f) => f !== undefined);
        if (hz) tones[part.id] = hz;
        props[part.id] = { hasSignal: !!hz };
      } else {
        const width = pins.map((p) => tracker.pulseWidth(p)).find((w) => w !== undefined);
        if (width !== undefined) props[part.id] = { angle: servoAngle(width) };
      }
    }
  }
  return { resolution, board, props, tones };
}

/** Commands that bring the simulator's inputs in line with the circuit. */
export function inputCommands(
  prev: Resolution | undefined,
  next: Resolution,
): (
  | { type: "setPin"; pin: ArduinoPin; high: boolean }
  | { type: "releasePin"; pin: ArduinoPin }
  | { type: "setAnalog"; pin: ArduinoPin; volts: number }
)[] {
  const out: ReturnType<typeof inputCommands> = [];
  const pins = new Set([...Object.keys(prev?.inputs ?? {}), ...Object.keys(next.inputs)]);
  for (const pin of pins as Set<ArduinoPin>) {
    const a = prev?.inputs[pin as BoardPin];
    const b = next.inputs[pin as BoardPin];
    if (a === b) continue;
    out.push(b === undefined ? { type: "releasePin", pin } : { type: "setPin", pin, high: b });
  }
  for (const [pin, volts] of Object.entries(next.analog) as [ArduinoPin, number][])
    if (prev?.analog[pin as BoardPin] !== volts) out.push({ type: "setAnalog", pin, volts });
  return out;
}
