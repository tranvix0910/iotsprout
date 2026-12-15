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

export { unoSimPin, unoSupply } from "./arduinoUno";
export { ldrOhms, ldrRatio } from "./basic";
export type { Behavior, PartDef, PinDef, PinKind } from "./types";
