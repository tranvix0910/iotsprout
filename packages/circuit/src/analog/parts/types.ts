import type { Element } from "../element";

export type Props = Record<string, unknown>;

/** Palette section for an analog part. */
export type AnalogGroup = "passives" | "semiconductors" | "ics" | "power";

export interface AnalogPinDef {
  name: string;
  /** Position relative to the drawing's top-left corner, in CSS pixels. */
  x: number;
  y: number;
}

export interface AnalogPartDef {
  type: string;
  label: string;
  group: AnalogGroup;
  width: number;
  height: number;
  /** In package order (pin 1 first) where the part has numbered pins. */
  pins: AnalogPinDef[];
  defaults?: Props;
  /** Extra palette search words. */
  keywords?: string;
  /** Set on meters: they show the volts across their leads, or the amps through them. */
  meter?: "V" | "A";
  /**
   * Values the properties panel offers for a prop, with the unit to show them in ("F", "V",
   * "" for words). The default is always one of them.
   */
  presets?: Record<string, { unit: string; values: readonly (number | string)[] }>;
  /** A self-contained SVG document, `width` × `height`, drawn for these props. */
  svg(props: Props): string;
  /** Solver elements for one placed part; `net(pin)` names the net each pin is on. */
  elements(id: string, props: Props, net: (pin: string) => string): Element[];
}

/** Marks nets of unconnected pins; no real net name contains a NUL character. */
const LOOSE = "\u0000";

/**
 * The solver elements for one placed part. `node(pin)` gives the net a pin is wired to.
 * Elements touching an unconnected pin are left out, so a half-wired part (or an unused
 * amplifier in a dual op-amp) adds nothing instead of a floating node.
 */
export function buildPart(
  def: AnalogPartDef,
  id: string,
  props: Props,
  node: (pin: string) => string | undefined,
  connected: (pin: string) => boolean = (pin) => node(pin) !== undefined,
): Element[] {
  const net = (pin: string) =>
    connected(pin) ? (node(pin) ?? `${LOOSE}${pin}`) : `${LOOSE}${pin}`;
  return def
    .elements(id, { ...def.defaults, ...props }, net)
    .filter((e) => e.terminals.every((t) => !t.startsWith(LOOSE)));
}

/** A number prop, or `fallback` when it is missing. Invalid numbers are rejected by the device. */
export const num = (value: unknown, fallback: number): number =>
  typeof value === "number" ? value : fallback;
