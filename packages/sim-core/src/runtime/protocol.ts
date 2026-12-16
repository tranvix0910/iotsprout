import type { ArduinoPin } from "../avr/pins";

export interface PinChange {
  pin: ArduinoPin;
  high: boolean;
  ms: number;
}

/** Messages from the page to the simulation worker. */
export type ToWorker =
  /** `network`: attach the virtual network module (sketches using IoTSproutMQTT). */
  | { type: "load"; hex: string; network?: boolean }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "reset" }
  | { type: "setPin"; pin: ArduinoPin; high: boolean }
  | { type: "releasePin"; pin: ArduinoPin }
  | { type: "setAnalog"; pin: ArduinoPin; volts: number }
  | { type: "serialIn"; text: string }
  /** The page's broker connection went up or down. */
  | { type: "netConnected"; connected: boolean }
  /** A message for the sketch, topic relative to the user's space. */
  | { type: "netDeliver"; topic: string; payload: Uint8Array };

/** What the sketch did on the virtual network module, for the page to carry out. */
export type NetOp =
  | { op: "publish"; topic: string; payload: Uint8Array; retain: boolean }
  | { op: "subscribe"; filter: string }
  | { op: "unsubscribe"; filter: string };

/** Messages from the simulation worker to the page. Pin and serial events are batched per tick. */
export type FromWorker =
  | { type: "loaded" }
  | { type: "error"; message: string }
  /** Pin changes since the last batch; `ms` is the simulated time at the end of the batch. */
  | { type: "pins"; changes: PinChange[]; ms: number }
  /** Sent when the sketch changes a pin's direction or pull-up (pinMode). */
  | { type: "modes"; outputs: ArduinoPin[]; pullups: ArduinoPin[] }
  | { type: "serial"; text: string }
  | ({ type: "net" } & NetOp)
  | { type: "status"; running: boolean; simulatedMs: number; speed: number };
