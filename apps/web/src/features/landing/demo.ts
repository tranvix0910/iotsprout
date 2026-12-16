import type { ArduinoPin, PinChange } from "@iotsprout/sim-core";

/** Pins of the traffic-light lesson's solution (content/courses/arduino-basics/10-traffic-light). */
export const LIGHT_PINS = { red: "D12", yellow: "D11", green: "D10" } as const;
export const BUTTON_PIN: ArduinoPin = "D2";

export type Lamp = keyof typeof LIGHT_PINS;
export type Lamps = Record<Lamp, boolean>;

export const DARK: Lamps = { red: false, yellow: false, green: false };

/** The lamps after a batch of pin changes from the simulator. */
export function applyPins(lamps: Lamps, changes: PinChange[]): Lamps {
  let next = lamps;
  for (const c of changes)
    for (const lamp of Object.keys(LIGHT_PINS) as Lamp[])
      if (LIGHT_PINS[lamp] === c.pin && next[lamp] !== c.high) next = { ...next, [lamp]: c.high };
  return next;
}

/** "00:07.3" for a simulated time in milliseconds. */
export function clock(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const min = Math.floor(s / 60);
  return `${String(min).padStart(2, "0")}:${(s - min * 60).toFixed(1).padStart(4, "0")}`;
}
