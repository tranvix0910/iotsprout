import type { PartDef } from "../types";
import { num } from "./util";

/**
 * OUT/VCC for the NTC module: R_ntc / (R_ntc + 10 kΩ), with R_ntc = 10 kΩ·e^(β(1/T − 1/298.15)).
 */
export function ntcRatio(celsius: number, beta: number): number {
  const r = Math.exp(beta * (1 / (celsius + 273.15) - 1 / 298.15));
  return r / (r + 1);
}

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** Ball tilt switch module (SW-520D style). The ball closes OUT to GND while upright; the module's
 * pull-up makes OUT read HIGH when `tilted`. The pull-up is a switched link, not a 10 kΩ resistor:
 * a resistor from VCC to a grounded OUT would join 5V and GND in the conductive netlist and turn
 * off every LED in the circuit. */
export const tiltSwitch: PartDef = {
  type: "tilt-switch",
  element: "wokwi-tilt-switch",
  label: "Tilt switch",
  group: "sensors",
  width: 88.44,
  height: 55.56,
  pins: [
    { name: "GND", kind: "ground", x: 88, y: 18 },
    { name: "VCC", kind: "power", x: 88, y: 27.8 },
    { name: "OUT", kind: "digital", x: 88, y: 37.5 },
  ],
  behaviors: [
    { kind: "link", a: "OUT", b: "GND", closed: (p) => p.props.tilted !== true },
    { kind: "link", a: "VCC", b: "OUT", closed: (p) => p.props.tilted === true },
  ],
  defaults: { tilted: false },
};

/** 10 kΩ NTC thermistor (to GND) in series with a 10 kΩ resistor (to VCC); OUT is the middle.
 * Warmer means lower OUT. `beta` matches the sketch's BETA constant. */
export const ntcTemperature: PartDef = {
  type: "ntc-temperature-sensor",
  element: "wokwi-ntc-temperature-sensor",
  label: "NTC temperature sensor",
  group: "sensors",
  width: 135.41,
  height: 71.81,
  pins: [
    { name: "GND", kind: "ground", x: 135, y: 26.2 },
    { name: "VCC", kind: "power", x: 135, y: 35.8 },
    { name: "OUT", kind: "analog", x: 135, y: 45.5 },
  ],
  behaviors: [
    {
      kind: "divider",
      low: "GND",
      high: "VCC",
      out: "OUT",
      ratio: (p) => ntcRatio(num(p.props.temperature, 24), num(p.props.beta, 3950)),
    },
  ],
  defaults: { temperature: 24, beta: 3950 },
};

/** HC-SR501 style PIR. OUT is driven HIGH for `delayTime` seconds after motion, then ignores motion
 * for `inhibitTime`, which needs the model's timing. */
export const pirMotion: PartDef = {
  type: "pir-motion-sensor",
  element: "wokwi-pir-motion-sensor",
  label: "PIR motion sensor",
  group: "sensors",
  width: 90.71,
  height: 92.4,
  pins: [
    { name: "VCC", kind: "power", x: 36.18, y: 92 },
    { name: "OUT", kind: "digital", x: 45.92, y: 92 },
    { name: "GND", kind: "ground", x: 55.64, y: 92 },
  ],
  behaviors: [],
  defaults: { delayTime: 5, inhibitTime: 1.2, retrigger: true },
  model: "pir",
};

/** MQ-2 gas sensor module. AOUT follows the reading and DOUT is a comparator output, so both are driven by the model. DOUT goes LOW above `threshold` volts. */
export const gasSensor: PartDef = {
  type: "gas-sensor",
  element: "wokwi-gas-sensor",
  label: "Gas sensor (MQ-2)",
  group: "sensors",
  width: 136.94,
  height: 62.8,
  pins: [
    { name: "AOUT", kind: "analog", x: 137, y: 16.5 },
    { name: "DOUT", kind: "digital", x: 137, y: 26.4 },
    { name: "GND", kind: "ground", x: 137, y: 36.5 },
    { name: "VCC", kind: "power", x: 137, y: 46.2 },
  ],
  behaviors: [],
  defaults: { ppm: 400, threshold: 4.4 },
  model: "analog-sensor-module",
};

/** IR flame sensor module. AOUT follows the reading and DOUT is a comparator output, so both are driven by the model. */
export const flameSensor: PartDef = {
  type: "flame-sensor",
  element: "wokwi-flame-sensor",
  label: "Flame sensor",
  group: "sensors",
  width: 199.95,
  height: 61.48,
  pins: [
    { name: "VCC", kind: "power", x: 199, y: 14.6 },
    { name: "GND", kind: "ground", x: 199, y: 24.3 },
    { name: "DOUT", kind: "digital", x: 199, y: 34 },
    { name: "AOUT", kind: "analog", x: 199, y: 43.7 },
  ],
  behaviors: [],
  model: "analog-sensor-module",
};

/** Microphone module with a large electret mic. AOUT follows the reading and DOUT is a comparator output, so both are driven by the model. */
export const bigSoundSensor: PartDef = {
  type: "big-sound-sensor",
  element: "wokwi-big-sound-sensor",
  label: "Sound sensor (big mic)",
  group: "sensors",
  width: 140.05,
  height: 50.44,
  pins: [
    { name: "AOUT", kind: "analog", x: 0, y: 11 },
    { name: "GND", kind: "ground", x: 0, y: 20.5 },
    { name: "VCC", kind: "power", x: 0, y: 30.5 },
    { name: "DOUT", kind: "digital", x: 0, y: 40.5 },
  ],
  behaviors: [],
  model: "sound-sensor",
};

/** Microphone module with a small electret mic. AOUT follows the reading and DOUT is a comparator output, so both are driven by the model. */
export const smallSoundSensor: PartDef = {
  type: "small-sound-sensor",
  element: "wokwi-small-sound-sensor",
  label: "Sound sensor (small mic)",
  group: "sensors",
  width: 133.08,
  height: 50.44,
  pins: [
    { name: "AOUT", kind: "analog", x: 0, y: 11 },
    { name: "GND", kind: "ground", x: 0, y: 20.5 },
    { name: "VCC", kind: "power", x: 0, y: 30.5 },
    { name: "DOUT", kind: "digital", x: 0, y: 40.5 },
  ],
  behaviors: [],
  model: "sound-sensor",
};

/** Pulse sensor module; OUT carries the pulse waveform, so the model drives it. */
export const heartBeatSensor: PartDef = {
  type: "heart-beat-sensor",
  element: "wokwi-heart-beat-sensor",
  label: "Heart beat sensor",
  group: "sensors",
  width: 88.44,
  height: 79.15,
  pins: [
    { name: "GND", kind: "ground", x: 87, y: 17.8 },
    { name: "VCC", kind: "power", x: 87, y: 27.5 },
    { name: "OUT", kind: "analog", x: 87, y: 37.5 },
  ],
  behaviors: [],
  defaults: { bpm: 70 },
  model: "heart-beat",
};

/** MPU6050 6-axis IMU on I2C (0x68, or 0x69 with AD0 high). */
export const mpu6050: PartDef = {
  type: "mpu6050",
  element: "wokwi-mpu6050",
  label: "Accelerometer + gyro (MPU6050)",
  group: "sensors",
  width: 81.64,
  height: 61.23,
  pins: [
    { name: "INT", kind: "digital", x: 7.28, y: 5.78 },
    { name: "AD0", kind: "digital", x: 16.9, y: 5.78 },
    { name: "XCL", kind: "digital", x: 26.4, y: 5.78 },
    { name: "XDA", kind: "digital", x: 36, y: 5.78 },
    { name: "SDA", kind: "digital", x: 45.6, y: 5.78 },
    { name: "SCL", kind: "digital", x: 55.2, y: 5.78 },
    { name: "GND", kind: "ground", x: 64.8, y: 5.78 },
    { name: "VCC", kind: "power", x: 74.4, y: 5.78 },
  ],
  behaviors: [],
  defaults: {
    accelX: 0,
    accelY: 0,
    accelZ: 1,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    temperature: 24,
  },
  model: "mpu6050",
};

/** HX711 24-bit ADC with a load cell; the sketch clocks bits out on SCK/DT. */
export const hx711: PartDef = {
  type: "hx711",
  element: "wokwi-hx711",
  label: "Load cell + HX711",
  group: "sensors",
  width: 219.21,
  height: 162.52,
  pins: [
    { name: "VCC", kind: "power", x: 7, y: 55 },
    { name: "DT", kind: "digital", x: 7, y: 36.3 },
    { name: "SCK", kind: "digital", x: 7, y: 46.2 },
    { name: "GND", kind: "ground", x: 7, y: 26.5 },
  ],
  behaviors: [],
  defaults: { type: "50kg", load: 0 },
  model: "hx711",
};
