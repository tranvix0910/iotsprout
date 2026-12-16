import { arduinoMega } from "./arduinoMega";
import { arduinoNano } from "./arduinoNano";
import { arduinoLeonardo, arduinoUno } from "./arduinoUno";
import { piPico, piPicoW } from "./pico";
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
import { CATALOG, MODULES } from "./catalog";
import { dht22, hcSr04, lcd1602, neopixel, ssd1306 } from "./devices";
import { LOGIC_PARTS } from "../logic/parts";
import { ANALOG_PART_DEFS } from "../analog/register";
import type { PartDef } from "./types";

export const PARTS: Record<string, PartDef> = Object.fromEntries(
  [
    arduinoUno,
    arduinoNano,
    arduinoMega,
    arduinoLeonardo,
    piPico,
    piPicoW,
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
    ...MODULES,
    ...LOGIC_PARTS,
    ...ANALOG_PART_DEFS,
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
export { drawPico } from "./pico";
export { ldrOhms, ldrRatio } from "./basic";
export { MODULES, ntcRatio, relayModuleOn } from "./catalog";
export { BOARD_IDS } from "./types";
export type { Behavior, BoardDef, BoardId, PartDef, PartGroup, PinDef, PinKind } from "./types";
