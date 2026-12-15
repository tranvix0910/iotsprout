import { arduinoMega } from "./arduinoMega";
import { arduinoNano } from "./arduinoNano";
import { arduinoUno } from "./arduinoUno";
import {
  buzzer,
  led,
  photoresistor,
  potentiometer,
  pushbutton,
  resistor,
  rgbLed,
  servo,
  slideSwitch,
} from "./basic";
import type { PartDef } from "./types";

export const PARTS: Record<string, PartDef> = Object.fromEntries(
  [
    arduinoUno,
    arduinoNano,
    arduinoMega,
    led,
    resistor,
    pushbutton,
    potentiometer,
    buzzer,
    servo,
    rgbLed,
    slideSwitch,
    photoresistor,
  ].map((d) => [d.type, d]),
);

export function partDef(type: string): PartDef {
  const def = PARTS[type];
  if (!def) throw new Error(`Unknown part type "${type}"`);
  return def;
}

/** The board definition of a part, or undefined for parts that are not boards. */
export const boardOf = (type: string) => PARTS[type]?.board;

export { unoSimPin, unoSupply } from "./arduinoUno";
export { ldrOhms, ldrRatio } from "./basic";
export type { Behavior, BoardDef, PartDef, PinDef, PinKind } from "./types";
