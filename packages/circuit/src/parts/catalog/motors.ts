import type { PartDef } from "../types";

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** Bipolar stepper (200 steps per turn): coils A+/A- and B+/B-. */
export const stepperMotor: PartDef = {
  type: "stepper-motor",
  element: "wokwi-stepper-motor",
  label: "Stepper motor",
  group: "motors",
  width: 220.35,
  height: 235.46,
  pins: [
    { name: "A-", kind: "passive", x: 95.12, y: 235.49 },
    { name: "A+", kind: "passive", x: 104.72, y: 235.49 },
    { name: "B+", kind: "passive", x: 114.32, y: 235.49 },
    { name: "B-", kind: "passive", x: 123.93, y: 235.49 },
  ],
  behaviors: [],
  defaults: { size: "23" },
  model: "stepper",
};

/** Two bipolar steppers on concentric shafts (as in a clock): coils A1/B1 and A2/B2. */
export const biaxialStepper: PartDef = {
  type: "biaxial-stepper",
  element: "wokwi-biaxial-stepper",
  label: "Biaxial stepper motor",
  group: "motors",
  width: 211.65,
  height: 255.12,
  pins: [
    { name: "A1-", kind: "passive", x: 45, y: 109.24 },
    { name: "A1+", kind: "passive", x: 45, y: 118.84 },
    { name: "B1+", kind: "passive", x: 45, y: 128.44 },
    { name: "B1-", kind: "passive", x: 45, y: 138.05 },
    { name: "A2-", kind: "passive", x: 45, y: 147.65 },
    { name: "A2+", kind: "passive", x: 45, y: 157.25 },
    { name: "B2+", kind: "passive", x: 45, y: 166.85 },
    { name: "B2-", kind: "passive", x: 45, y: 176.45 },
  ],
  behaviors: [],
  model: "biaxial-stepper",
};
