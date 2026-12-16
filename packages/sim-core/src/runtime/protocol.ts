import type { ArduinoPin } from "../avr/pins";
import type { SimBoard } from "./boards";

/** A board pin as its runner names it: "D13" on Arduinos, "GP25" on RP2040, "PB1" on ATtiny85. */
export type SimPin = ArduinoPin | (string & {});

export interface PinChange {
  pin: SimPin;
  high: boolean;
  ms: number;
}

/** Messages from the page to the simulation worker. */
export type ToWorker =
  /**
   * `hex` is the firmware: Intel HEX for AVR boards, the base64 flash image for RP2040 boards.
   * `board` defaults to the Uno. `network`: attach the virtual network module (IoTSproutMQTT).
   */
  | { type: "load"; hex: string; board?: SimBoard; network?: boolean }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "reset" }
  | { type: "setPin"; pin: SimPin; high: boolean }
  | { type: "releasePin"; pin: SimPin }
  | { type: "setAnalog"; pin: SimPin; volts: number }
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
  | { type: "modes"; outputs: SimPin[]; pullups: SimPin[] }
  | { type: "serial"; text: string }
  | ({ type: "net" } & NetOp)
  | { type: "status"; running: boolean; simulatedMs: number; speed: number };
