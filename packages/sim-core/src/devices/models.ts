import type { AvrRunner } from "../avr/AvrRunner";
import { ARDUINO_PINS, type ArduinoPin, adcChannelOf } from "../avr/pins";
import { FlameSensor } from "./flameSensor";
import { HeartBeatSensor } from "./heartBeat";
import { Hx711 } from "./hx711";
import { MPU6050_I2C_ADDRESS, Mpu6050 } from "./mpu6050";
import { SoundSensor } from "./soundSensor";

/** What a part is wired to and set to, as the circuit package reports it. */
export interface ModelBinding {
  /** Each part pin's board pin ("D2", "A0"), "high"/"low" for supply/ground, or absent. */
  pins: Record<string, string | undefined>;
  props: Record<string, string | number | boolean>;
}

export interface ModelInstance {
  /** The device object: read its outputs and set its inputs. */
  device: object;
  /** Board pins the device drives with setPin; pin glue must not release them. */
  drives?: ArduinoPin[];
}

type Factory = (runner: AvrRunner, binding: ModelBinding) => ModelInstance;

const boardPin = (b: ModelBinding, name: string): ArduinoPin | undefined => {
  const p = b.pins[name];
  return ARDUINO_PINS.includes(p as ArduinoPin) ? (p as ArduinoPin) : undefined;
};
/** A board pin with an ADC channel (A0–A5); an analog output wired elsewhere is left unread. */
const analogPin = (b: ModelBinding, name: string): ArduinoPin | undefined => {
  const p = boardPin(b, name);
  return p && adcChannelOf(p) !== undefined ? p : undefined;
};
const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const defined = (...pins: (ArduinoPin | undefined)[]) =>
  pins.filter((p): p is ArduinoPin => p !== undefined);

/** Device model factories by the `model` name a part definition gives. */
export const DEVICE_MODELS: Record<string, Factory> = {
  "analog-sensor-module": (runner, b) => {
    const pins = { aout: analogPin(b, "AOUT"), dout: boardPin(b, "DOUT") };
    // shortcut: only the flame module is handled here; the gas module (with `ppm`) shares this
    // model name and its MQ-2 curve comes from the gas-sensor batch.
    if (b.props.ppm !== undefined) return { device: {} };
    const device = new FlameSensor(runner, pins, num(b.props.threshold, 2.5));
    device.flame = num(b.props.flame, 0);
    return { device, drives: defined(pins.dout) };
  },
  "sound-sensor": (runner, b) => {
    const pins = { aout: analogPin(b, "AOUT"), dout: boardPin(b, "DOUT") };
    const device = new SoundSensor(runner, pins, num(b.props.threshold, 3));
    device.frequency = num(b.props.frequency, 1000);
    device.level = num(b.props.level, 0);
    return { device, drives: defined(pins.dout) };
  },
  "heart-beat": (runner, b) => {
    const out = analogPin(b, "OUT");
    if (!out) return { device: {} };
    const device = new HeartBeatSensor(runner, out);
    device.bpm = num(b.props.bpm, device.bpm);
    device.amplitude = num(b.props.amplitude, device.amplitude);
    return { device };
  },
  mpu6050: (runner, b) => {
    const device = new Mpu6050();
    for (const k of [
      "accelX",
      "accelY",
      "accelZ",
      "rotationX",
      "rotationY",
      "rotationZ",
      "temperature",
    ] as const)
      device[k] = num(b.props[k], device[k]);
    // The module pulls AD0 low; tied high the address becomes 0x69. Needs SDA/SCL on A4/A5.
    const address = MPU6050_I2C_ADDRESS | (b.pins.AD0 === "high" ? 1 : 0);
    if (b.pins.SDA === "A4" && b.pins.SCL === "A5") runner.addI2CDevice(address, device);
    return { device };
  },
  hx711: (runner, b) => {
    const dt = boardPin(b, "DT");
    const sck = boardPin(b, "SCK");
    if (!dt || !sck) return { device: {} };
    const device = new Hx711(runner, dt, sck);
    // shortcut: "gauge" (a bare strain gauge) is treated like the 50 kg cell, as its rated
    // output is not specified; add a capacity prop if a lesson needs it.
    device.capacity = b.props.type === "5kg" ? 5 : 50;
    device.load = num(b.props.load, 0);
    return { device, drives: [dt] };
  },
};

/**
 * Start the device model `model` on the runner, wired as `binding` says. Returns undefined for a
 * model name this build does not implement.
 */
export function attachModel(
  runner: AvrRunner,
  model: string,
  binding: ModelBinding,
): ModelInstance | undefined {
  return DEVICE_MODELS[model]?.(runner, binding);
}
