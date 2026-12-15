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
import { CATALOG } from "./catalog";
import { dht22, hcSr04, lcd1602, neopixel, ssd1306 } from "./devices";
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
    lcd1602,
    ssd1306,
    dht22,
    neopixel,
    hcSr04,
    ...CATALOG,
  ].map((d) => [d.type, d]),
);

export function partDef(type: string): PartDef {
  const def = PARTS[type];
  if (!def) throw new Error(`Unknown part type "${type}"`);
  return def;
}

export { unoSimPin, unoSupply } from "./arduinoUno";
export { ldrOhms, ldrRatio } from "./basic";
export { ntcRatio } from "./catalog";
export type { Behavior, PartDef, PartGroup, PinDef, PinKind } from "./types";
