import type { AvrRunner } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";
import { AnalogSensorModule, GasSensor } from "./analogSensor";
import { PirSensor } from "./pir";
import { RotaryDialer } from "./rotaryDialer";
import { BiaxialStepper, StepperMotor } from "./stepper";
import { Ws2812Strip } from "./ws2812";

/** Board pin each part pin is wired to, by part pin name (undefined when not wired to a pin). */
export type ModelPins = Record<string, ArduinoPin | undefined>;
export type ModelProps = Record<string, string | number | boolean>;
export type DeviceFactory = (runner: AvrRunner, pins: ModelPins, props: ModelProps) => unknown;

// Pixel counts come from project files, which may be shared; cap them so a bad file cannot
// allocate an unbounded array.
export const MAX_PIXELS = 4096;

const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

/**
 * Device models by the `model` name a part definition gives. Each factory wires a model to the
 * board pins the part is connected to and returns it; its public fields are the settable
 * inputs and readable outputs the canvas binds to.
 */
export const DEVICE_MODELS: Record<string, DeviceFactory> = {
  ws2812: (runner, pins, props) => {
    const din = pins.DIN;
    const wanted = num(props.pixels, num(props.rows, 1) * num(props.cols, 1));
    const count = Math.min(MAX_PIXELS, Math.max(0, Math.floor(wanted)));
    return din ? new Ws2812Strip(runner, din, count) : undefined;
  },
  stepper: (runner, pins) =>
    new StepperMotor(runner, {
      aPlus: pins["A+"],
      aMinus: pins["A-"],
      bPlus: pins["B+"],
      bMinus: pins["B-"],
    }),
  "biaxial-stepper": (runner, pins) =>
    new BiaxialStepper(
      runner,
      { aPlus: pins["A1+"], aMinus: pins["A1-"], bPlus: pins["B1+"], bMinus: pins["B1-"] },
      { aPlus: pins["A2+"], aMinus: pins["A2-"], bPlus: pins["B2+"], bMinus: pins["B2-"] },
    ),
  "rotary-dialer": (runner, pins) => new RotaryDialer(runner, pins.DIAL, pins.PULSE),
  pir: (runner, pins, props) => {
    const pir = new PirSensor(runner, pins.OUT);
    pir.delayTime = num(props.delayTime, pir.delayTime);
    pir.inhibitTime = num(props.inhibitTime, pir.inhibitTime);
    if (typeof props.retrigger === "boolean") pir.retrigger = props.retrigger;
    return pir;
  },
  "analog-sensor-module": (runner, pins, props) => {
    if (props.ppm !== undefined) {
      const gas = new GasSensor(runner, pins.AOUT, pins.DOUT);
      gas.threshold = num(props.threshold, gas.threshold);
      gas.ppm = num(props.ppm, gas.ppm);
      return gas;
    }
    const module = new AnalogSensorModule(runner, pins.AOUT, pins.DOUT);
    module.threshold = num(props.threshold, module.threshold);
    module.volts = num(props.volts, 0);
    return module;
  },
};
