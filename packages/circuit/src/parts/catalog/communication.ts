import type { PartDef } from "../types";

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** 38 kHz infrared receiver; DAT outputs the decoded NEC pulse train. */
export const irReceiver: PartDef = {
  type: "ir-receiver",
  element: "wokwi-ir-receiver",
  label: "IR receiver",
  group: "communication",
  width: 61.15,
  height: 88.75,
  pins: [
    { name: "GND", kind: "ground", x: 20.98, y: 87.75 },
    { name: "VCC", kind: "power", x: 30.58, y: 87.75 },
    { name: "DAT", kind: "digital", x: 40.18, y: 87.75 },
  ],
  behaviors: [],
  model: "ir-receiver",
};

/** Handheld NEC remote. No pins: the model sends each key press to the IR receivers. */
export const irRemote: PartDef = {
  type: "ir-remote",
  element: "wokwi-ir-remote",
  label: "IR remote",
  group: "communication",
  width: 151.18,
  height: 316.17,
  pins: [],
  behaviors: [],
  model: "ir-remote",
};

/** DS1307 real-time clock on I2C (0x68), with a SQW square-wave output. */
export const ds1307: PartDef = {
  type: "ds1307",
  element: "wokwi-ds1307",
  label: "Real-time clock (DS1307)",
  group: "communication",
  width: 97.51,
  height: 83.95,
  pins: [
    { name: "GND", kind: "ground", x: 9.5, y: 15 },
    { name: "5V", kind: "power", x: 9.5, y: 25 },
    { name: "SDA", kind: "digital", x: 9.5, y: 34.5 },
    { name: "SCL", kind: "digital", x: 9.5, y: 44 },
    { name: "SQW", kind: "digital", x: 9.5, y: 54 },
  ],
  behaviors: [],
  defaults: { initTime: "now" },
  model: "ds1307",
};

/** microSD card socket on SPI; CD (card detect) stays open because a card is always inserted. */
export const microsdCard: PartDef = {
  type: "microsd-card",
  element: "wokwi-microsd-card",
  label: "microSD card",
  group: "communication",
  width: 81.64,
  height: 77.1,
  pins: [
    { name: "CD", kind: "digital", x: 76.73, y: 9.37 },
    { name: "DO", kind: "digital", x: 76.73, y: 18.86 },
    { name: "GND", kind: "ground", x: 76.73, y: 28.46 },
    { name: "SCK", kind: "digital", x: 76.73, y: 38.18 },
    { name: "VCC", kind: "power", x: 76.73, y: 47.63 },
    { name: "DI", kind: "digital", x: 76.73, y: 57.46 },
    { name: "CS", kind: "digital", x: 76.73, y: 66.91 },
  ],
  behaviors: [],
  model: "microsd",
};
