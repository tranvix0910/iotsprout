import type { AnalogPartDef } from "../analog/parts/types";
import type { Component } from "../logic/engine";
import type { Part } from "../schema";

export type PinKind = "digital" | "analog" | "power" | "ground" | "passive";

export interface PinDef {
  name: string;
  kind: PinKind;
  /** Position relative to the part's top-left corner, in CSS pixels (from @wokwi/elements). */
  x: number;
  y: number;
}

/** How a part behaves electrically. The resolver only reads these, never part types. */
export type Behavior =
  /** Joins two pins while `closed(props)` is true (resistor, wire-like parts, switches). */
  | {
      kind: "link";
      a: string;
      b: string;
      closed?: (part: Part) => boolean;
      ohms?: (part: Part) => number;
    }
  /** Conducts from anode to cathode; `lit` reports whether current flows. */
  | { kind: "diode"; anode: string; cathode: string; channel?: string }
  /** Voltage divider: `out` sits at `ratio` between `low` and `high` (0 = low, 1 = high). */
  | { kind: "divider"; low: string; high: string; out: string; ratio: (part: Part) => number }
  /**
   * A load that only needs a signal and ground, e.g. a buzzer or servo. With `channel` it is
   * reported in `channels` instead of `active`, so one part can have several (relay coils).
   */
  | { kind: "load"; signal: string; ground: string; channel?: string };

/** Palette section the editor lists the part under. */
export type PartGroup =
  | "output"
  | "input"
  | "sensors"
  | "displays"
  | "motors"
  | "communication"
  | "power"
  | "logic"
  | "wiring"
  | "analog"
  | "boards";

/** Boards a project can be built for; each is the type of its board part. */
export const BOARD_IDS = [
  "arduino-uno",
  "arduino-nano",
  "arduino-mega",
  "arduino-leonardo",
  "nano-rp2040-connect",
  "franzininho",
  "pi-pico",
  "pi-pico-w",
  "esp32-devkit-v1",
  "arduino-micro",
  "arduino-pro-mini",
  "esp32-s3-devkitc-1",
  "esp32-c3-devkitm-1",
] as const;
export type BoardId = (typeof BOARD_IDS)[number];

/** What makes a part a microcontroller board: how its header pins reach the simulator. */
export interface BoardDef {
  /** Project.board value and compiler board for this part. */
  id: BoardId;
  fqbn: string;
  /**
   * sim-core engine that runs this board's firmware (SimulationHost `board`), or "esp32" for
   * boards that run in the esp32-sim service (Espressif's QEMU) instead of the browser.
   */
  engine:
    | "uno"
    | "nano"
    | "mega"
    | "leonardo"
    | "micro"
    | "promini"
    | "rp2040"
    | "picow"
    | "nanoconnect"
    | "attiny85"
    | "esp32";
  /**
   * Header pin name → simulator pin ("13" → "D13"), or undefined for power and other pins.
   * On RP2040 and ESP32 boards "Dn" is GPIO n (A0–A3 are GPIO 26–29 on the RP2040).
   */
  simPin(pin: string): `D${number}` | `A${number}` | undefined;
  /** Supply voltage of a power pin, or undefined. */
  supply(pin: string): number | undefined;
  /** Groups of header pins wired together on the board itself (all GNDs, duplicate headers). */
  internal: string[][];
}

export interface PartDef {
  type: string;
  /** Tag of the @wokwi/elements web component that draws it. */
  element: string;
  label: string;
  /** Extra words the palette search matches ("temperature humidity" for the DHT22). */
  keywords?: string;
  group: PartGroup;
  width: number;
  height: number;
  pins: PinDef[];
  behaviors: Behavior[];
  defaults?: Part["props"];
  /**
   * Name of the sim-core device model that runs this part, for parts whose behaviour the
   * resolver cannot express (buses, timed protocols, motors). Absent when behaviors suffice.
   */
  model?: string;
  /**
   * Pins the device model drives itself (a motor driver's OUT1–OUT4). A model part wired to one
   * is bound to "partId:pin" instead of a board pin, so a DC motor can follow an H-bridge.
   */
  outputs?: string[];
  /** Logic parts (gates, flip-flops, 74HC chips): the component the logic engine runs. */
  logic?: () => Component;
  /** Breadboards: holes joined by one metal clip inside the board. */
  strips?: string[][];
  /** Analog parts (transistors, capacitors, regulators...): the solver's part definition. */
  analog?: AnalogPartDef;
  /**
   * Modules IoTSprout draws itself (an `iotsprout-*` element): the SVG markup of the drawing.
   * See catalog/art.ts for the data attributes a running sketch updates.
   */
  draw?: () => string;
  /** Live element properties of a drawn module (LEDs, shaft angles) and their idle values. */
  live?: Record<string, string | number | boolean>;

  /** Set on microcontroller boards only. */
  board?: BoardDef;
}
