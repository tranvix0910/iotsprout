import type { AvrRunner, SPIDevice } from "../avr/AvrRunner";
import { ARDUINO_PINS, type ArduinoPin, adcChannelOf } from "../avr/pins";
import { AnalogSensorModule, GasSensor } from "./analogSensor";
import { DS1307_I2C_ADDRESS, Ds1307 } from "./ds1307";
import { Ili9341 } from "./ili9341";
import { IrReceiver, IrRemote } from "./ir";
import { LCD_I2C_ADDRESS, Lcd2004I2c } from "./lcd1602";
import { LcdParallel, type LcdParallelPins } from "./lcdParallel";
import { MicroSd } from "./microsd";
import { PirSensor } from "./pir";
import { RotaryDialer } from "./rotaryDialer";
import { RotaryEncoder } from "./rotaryEncoder";
import { SevenSegmentMux, type PinSource } from "./sevenSegment";
import { BiaxialStepper, StepperMotor, type StepperPins } from "./stepper";
import { Ws2812Strip } from "./ws2812";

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

const source = (b: ModelBinding, name: string): PinSource | undefined => {
  const p = b.pins[name];
  if (p === "high" || p === "low") return p;
  return ARDUINO_PINS.includes(p as ArduinoPin) ? (p as ArduinoPin) : undefined;
};
const boardPin = (b: ModelBinding, name: string): ArduinoPin | undefined => {
  const p = source(b, name);
  return p === "high" || p === "low" ? undefined : p;
};
const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
/** A whole number within [min, max]: project props are untrusted, so sizes stay bounded. */
const count = (v: unknown, fallback: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.trunc(num(v, fallback))));

/** Devices on each board's hardware SPI bus (MOSI D11, MISO D12, SCK D13). */
const spiBuses = new WeakMap<AvrRunner, SPIDevice[]>();

/**
 * Put a device on the SPI bus next to any already there. Every device sees each byte and an
 * unselected one answers 0xFF, so ANDing the replies gives the selected device's byte.
 */
function joinSpi(runner: AvrRunner, device: SPIDevice): void {
  let bus = spiBuses.get(runner);
  if (!bus) {
    const devices: SPIDevice[] = [];
    spiBuses.set(runner, (bus = devices));
    runner.setSPIDevice((byte) => devices.reduce((reply, d) => reply & d(byte), 0xff));
  }
  bus.push(device);
}

const stepperPins = (b: ModelBinding, suffix = ""): StepperPins => ({
  aPlus: boardPin(b, `A${suffix}+`),
  aMinus: boardPin(b, `A${suffix}-`),
  bPlus: boardPin(b, `B${suffix}+`),
  bMinus: boardPin(b, `B${suffix}-`),
});
const defined = (...pins: (ArduinoPin | undefined)[]) =>
  pins.filter((p): p is ArduinoPin => p !== undefined);

/** ds1307 `initTime`: "now", or anything Date parses (e.g. "2026-12-31T23:59:58"). */
function startTime(value: unknown): Date {
  const date = typeof value === "string" && value !== "now" ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function lcdParallel(cols: number, rows: number): Factory {
  return (runner, b) => {
    const rs = boardPin(b, "RS");
    const e = boardPin(b, "E");
    const [d4, d5, d6, d7] = ["D4", "D5", "D6", "D7"].map((n) => boardPin(b, n));
    if (!rs || !e || !d4 || !d5 || !d6 || !d7)
      return { device: new LcdParallelUnwired(cols, rows) };
    const pins: LcdParallelPins = { rs, e, d4, d5, d6, d7, rw: boardPin(b, "RW") };
    const [d0, d1, d2, d3] = ["D0", "D1", "D2", "D3"].map((n) => boardPin(b, n));
    // 8-bit mode needs all of D0–D3; with any missing the sketch must be using 4-bit mode.
    if (d0 && d1 && d2 && d3) Object.assign(pins, { d0, d1, d2, d3 });
    return { device: new LcdParallel(runner, pins, cols, rows) };
  };
}

/** A parallel LCD whose control or data pins are not all wired: it stays blank. */
class LcdParallelUnwired {
  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {}
  text(): string[] {
    return Array.from({ length: this.rows }, () => " ".repeat(this.cols));
  }
}

/**
 * Device models by the name in a part definition's `model` field. Each factory attaches the
 * device to the runner (pins, I2C address or SPI bus) from the part's wiring and props.
 */
export const DEVICE_MODELS: Record<string, Factory> = {
  "seven-segment-mux": (runner, b) => {
    const segments = Object.fromEntries(
      ["A", "B", "C", "D", "E", "F", "G", "DP"].map((s) => [s, source(b, s)]),
    );
    const digits = Array.from({ length: count(b.props.digits, 4, 1, 8) }, (_, i) =>
      source(b, `DIG${i + 1}`),
    );
    const common = b.props.common === "anode" ? "anode" : "cathode";
    const colon = { cln: source(b, "CLN"), com: source(b, "COM") };
    return { device: new SevenSegmentMux(runner, { segments, digits, colon }, common) };
  },
  "lcd1602-parallel": lcdParallel(16, 2),
  "lcd2004-parallel": lcdParallel(20, 4),
  "lcd2004-i2c": (runner, b) => {
    const lcd = new Lcd2004I2c();
    runner.addI2CDevice(num(b.props.address, LCD_I2C_ADDRESS), lcd);
    return { device: lcd };
  },
  ili9341: (runner, b) => {
    const tft = new Ili9341(runner, {
      cs: source(b, "CS"),
      dc: source(b, "D/C"),
      rst: source(b, "RST"),
    });
    // The AVR has one hardware SPI bus (MOSI D11, SCK D13); only wired displays listen.
    if (boardPin(b, "MOSI") === "D11" && boardPin(b, "SCK") === "D13")
      joinSpi(runner, tft.transfer);
    return { device: tft };
  },
  ws2812: (runner, b) => {
    const din = boardPin(b, "DIN");
    const leds =
      b.props.pixels !== undefined
        ? count(b.props.pixels, 16, 1, 1024)
        : count(b.props.rows, 8, 1, 32) * count(b.props.cols, 8, 1, 32);
    // An unwired strip still gets a device so the canvas can draw it dark.
    if (!din)
      return { device: { pixels: Array.from({ length: leds }, () => ({ r: 0, g: 0, b: 0 })) } };
    return { device: new Ws2812Strip(runner, din, leds) };
  },
  "ir-receiver": (runner, b) => {
    const dat = boardPin(b, "DAT");
    return { device: new IrReceiver(runner, dat), drives: dat ? [dat] : [] };
  },
  "ir-remote": (runner) => ({ device: new IrRemote(runner) }),
  ds1307: (runner, b) => {
    const sqw = boardPin(b, "SQW");
    const rtc = new Ds1307(runner, sqw, startTime(b.props.initTime));
    // SDA/SCL must reach A4/A5, the Uno's only I2C pins.
    if (boardPin(b, "SDA") === "A4" && boardPin(b, "SCL") === "A5")
      runner.addI2CDevice(DS1307_I2C_ADDRESS, rtc);
    return { device: rtc, drives: sqw ? [sqw] : [] };
  },
  microsd: (runner, b) => {
    const sd = new MicroSd(runner, source(b, "CS"));
    if (boardPin(b, "DI") === "D11" && boardPin(b, "DO") === "D12" && boardPin(b, "SCK") === "D13")
      joinSpi(runner, sd.transfer);
    return { device: sd };
  },
  stepper: (runner, b) => ({ device: new StepperMotor(runner, stepperPins(b)) }),
  "biaxial-stepper": (runner, b) => ({
    device: new BiaxialStepper(runner, stepperPins(b, "1"), stepperPins(b, "2")),
  }),
  "rotary-dialer": (runner, b) => {
    const dial = boardPin(b, "DIAL");
    const pulse = boardPin(b, "PULSE");
    return { device: new RotaryDialer(runner, dial, pulse), drives: defined(dial, pulse) };
  },
  pir: (runner, b) => {
    const out = boardPin(b, "OUT");
    const pir = new PirSensor(runner, out);
    pir.delayTime = num(b.props.delayTime, pir.delayTime);
    pir.inhibitTime = num(b.props.inhibitTime, pir.inhibitTime);
    if (typeof b.props.retrigger === "boolean") pir.retrigger = b.props.retrigger;
    return { device: pir, drives: defined(out) };
  },
  "analog-sensor-module": (runner, b) => {
    const aout = boardPin(b, "AOUT");
    const dout = boardPin(b, "DOUT");
    // An AOUT on a digital-only pin is driven as a logic level; on A0–A5 it is an analog input.
    const drives = defined(aout && adcChannelOf(aout) === undefined ? aout : undefined, dout);
    if (b.props.ppm !== undefined) {
      const gas = new GasSensor(runner, aout, dout);
      gas.threshold = num(b.props.threshold, gas.threshold);
      gas.ppm = num(b.props.ppm, gas.ppm);
      return { device: gas, drives };
    }
    const module = new AnalogSensorModule(runner, aout, dout);
    module.threshold = num(b.props.threshold, module.threshold);
    module.volts = num(b.props.volts, 0);
    return { device: module, drives };
  },
  "rotary-encoder": (runner, b) => {
    const encoder = new RotaryEncoder(runner, boardPin(b, "CLK"), boardPin(b, "DT"));
    return { device: encoder, drives: encoder.drives };
  },
};

/** Attach the model a part definition names, or undefined if sim-core has none by that name. */
export function attachModel(
  runner: AvrRunner,
  model: string,
  binding: ModelBinding,
): ModelInstance | undefined {
  return DEVICE_MODELS[model]?.(runner, binding);
}
