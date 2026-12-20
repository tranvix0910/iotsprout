import type { SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";
import { A4988 } from "./a4988";
import { HMC5883L_I2C_ADDRESS, Hmc5883l, QMC5883L_I2C_ADDRESS, Qmc5883l } from "./compass";
import { INA219_I2C_ADDRESS, Ina219 } from "./ina219";
import { Lidar } from "./lidar";
import { MS5837_I2C_ADDRESS, Ms5837, pressureAtDepth } from "./ms5837";
import { RcReceiver } from "./rcReceiver";
import {
  IrObstacleSensor,
  LimitSwitch,
  QtrArray,
  TouchPanel,
  WheelEncoder,
  WindSensor,
} from "./robotSensors";
import { TCS34725_I2C_ADDRESS, Tcs34725 } from "./tcs34725";
import { EmgSensor, Fsr } from "./bioSensors";
import { VL53L0X_I2C_ADDRESS, Vl53l0x } from "./vl53l0x";
import { VL53L1X_I2C_ADDRESS, Vl53l1x } from "./vl53l1x";
import { AnalogSensorModule, GasSensor } from "./analogSensor";
import { BMP280_I2C_ADDRESS, Bmp280 } from "./bmp280";
import { Dht11, Dht22 } from "./dht22";
import { Ds18b20 } from "./ds18b20";
import { LineSensor, SoilMoistureSensor, Ttp223 } from "./simpleSensors";
import { HcSr04 } from "./hcsr04";
import { MembraneKeypad } from "./keypad";
import { Lcd1602 } from "./lcd1602";
import { Ssd1306 } from "./ssd1306";
import { DS1307_I2C_ADDRESS, Ds1307 } from "./ds1307";
import { DS3231_I2C_ADDRESS, Ds3231 } from "./ds3231";
import { Gps } from "./gps";
import { PhotodiodeModule } from "./photodiode";
import { EPAPER_PANELS, Epaper, type EpaperSize } from "./epaper";
import { Acep565, EPAPER_UC_PANELS, Uc8179 } from "./epaperUc";
import { FlameSensor } from "./flameSensor";
import { HeartBeatSensor } from "./heartBeat";
import { Hx711 } from "./hx711";
import { ILI9341_HEIGHT, ILI9341_WIDTH, Ili9341 } from "./ili9341";
import { IrReceiver, IrRemote } from "./ir";
import { LCD_I2C_ADDRESS, Lcd2004I2c } from "./lcd1602";
import { SSD1306_I2C_ADDRESS } from "./ssd1306";
import { L293d } from "./l293d";
import { Tb6612 } from "./tb6612";
import { PCA9685_I2C_ADDRESS, Pca9685 } from "./pca9685";
import { ServoSignal } from "./pulse";
import { Esc } from "./esc";
import type { DriverOutput } from "./hbridge";
import { Max7219 } from "./max7219";
import { MifareClassic1k, Mfrc522, parseUid } from "./mfrc522";
import { Tm1637 } from "./tm1637";
import { LcdParallel, type LcdParallelPins } from "./lcdParallel";
import { MicroSd } from "./microsd";
import { MPU6050_I2C_ADDRESS, Mpu6050 } from "./mpu6050";
import { PirSensor } from "./pir";
import { RotaryDialer } from "./rotaryDialer";
import { RotaryEncoder } from "./rotaryEncoder";
import { SevenSegmentMux, type PinSource } from "./sevenSegment";
import { SoundSensor } from "./soundSensor";
import { BiaxialStepper, StepperMotor, type StepperPins } from "./stepper";
import { DcMotor, type Terminal } from "./dcMotor";
import { Uln2003Stepper } from "./uln2003";
import { type Rgb, Ws2812Strip } from "./ws2812";

/** What a part is wired to and set to, as the circuit package reports it. */
export interface ModelBinding {
  /** The part's id; lets another part's pin ("hb1:OUT1") find this device. */
  part?: string;
  /**
   * Each part pin's board pin ("D2", "A0"), "high"/"low" for supply/ground, another model
   * part's output pin ("hb1:OUT1"), or absent.
   */
  pins: Record<string, string | undefined>;
  props: Record<string, string | number | boolean>;
}

/** A value a learner sets on a running device from the canvas (a key, a slider). */
export type ModelInputValue = string | number | boolean;

/** What a device shows, sent to the page each frame: element property name → value. */
export type ModelView = Record<string, unknown>;

export interface ModelInstance {
  /** The device object: read its outputs and set its inputs. */
  device: object;
  /** Board pins the device drives (setPin or setAnalog); the circuit glue must leave them alone. */
  drives?: ArduinoPin[];
  /**
   * Apply a canvas input by name: a part prop ("temperature", "distance") or an action
   * ("press", "motion"). Unknown names and bad values are ignored, as they come from the page.
   */
  input?(name: string, value: ModelInputValue): void;
  /** What the canvas draws for this device right now, in @wokwi/elements properties. */
  view?(): ModelView;
  /** Drivers (motor H-bridges): volts on an output pin, undefined while it is off. */
  outputs?: {
    volts(pin: string): number | undefined;
    /** Called after any output may have changed. */
    onChange(fn: () => void): void;
    /** PWM controllers (PCA9685): HIGH time per cycle on an output, µs, as a servo reads it. */
    pulseUs?(pin: string): number | undefined;
  };
  /**
   * What the 3D world (packages/world actuators/) reads from an actuator part, by channel ("" for
   * the part itself, "A"/"B" for a driver's motors, "0"–"15" for PCA9685 outputs). Each call
   * makes fresh readers, so the world's 1 ms meters do not disturb the canvas's own sampling.
   * Values: motor drive −1…1, servo pulse µs (NaN before the first), stepper position in full
   * steps, ESC throttle 0–1.
   */
  actuators?(): Record<string, () => number>;
}

type Factory = (runner: ModelRunner, binding: ModelBinding) => ModelInstance;

// The binding traces pins for one runner; `current` is the board those helpers check against.
let current: ModelRunner | undefined;
const source = (b: ModelBinding, name: string): PinSource | undefined => {
  const p = b.pins[name];
  if (p === "high" || p === "low") return p;
  // Mega pin names ("D40") are not in the Uno's ArduinoPin type; the runner checks them.
  return p !== undefined && current?.hasPin(p) ? (p as ArduinoPin) : undefined;
};
const boardPin = (b: ModelBinding, name: string): ArduinoPin | undefined => {
  const p = source(b, name);
  return p === "high" || p === "low" ? undefined : p;
};
/** Whether a part's SDA/SCL reach the board's hardware I2C pins. */
const onI2c = (runner: ModelRunner, b: ModelBinding, sda = "SDA", scl = "SCL") =>
  b.pins[sda] === runner.board.buses.sda && b.pins[scl] === runner.board.buses.scl;
const finite = (v: ModelInputValue) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Applies numeric inputs listed in `keys` to the device's fields of the same name, clamped. */
const numbers =
  (device: object, keys: Record<string, [number, number]>) =>
  (name: string, value: ModelInputValue) => {
    const range = keys[name];
    const v = finite(value);
    if (range && v !== undefined)
      (device as Record<string, number>)[name] = clamp(v, range[0], range[1]);
  };
const rgb = (p: Rgb) => ({ r: p.r / 255, g: p.g / 255, b: p.b / 255 });
const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
/** A whole number within [min, max]: project props are untrusted, so sizes stay bounded. */
const count = (v: unknown, fallback: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.trunc(num(v, fallback))));

/** Devices on each board's hardware SPI bus (MOSI D11, MISO D12, SCK D13). */
const spiBuses = new WeakMap<ModelRunner, SPIDevice[]>();

/**
 * Put a device on the SPI bus next to any already there. Every device sees each byte and an
 * unselected one answers 0xFF, so ANDing the replies gives the selected device's byte.
 */
function joinSpi(runner: ModelRunner, device: SPIDevice): void {
  let bus = spiBuses.get(runner);
  if (!bus) {
    const devices: SPIDevice[] = [];
    spiBuses.set(runner, (bus = devices));
    runner.setSPIDevice((byte) => devices.reduce((reply, d) => reply & d(byte), 0xff));
  }
  bus.push(device);
}

/** A board pin with an ADC channel (A0–A5); an analog output wired elsewhere is left unread. */
const analogPin = (b: ModelBinding, name: string): ArduinoPin | undefined => {
  const p = boardPin(b, name);
  return p && current?.adcChannel(p) !== undefined ? p : undefined;
};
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

/** SSD1306 pixels as the element wants them: one byte per pixel, 128 x 64, row by row. */
function oledPixels(oled: Ssd1306): Uint8Array {
  const bits = new Uint8Array(128 * 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) bits[y * 128 + x] = oled.pixel(x, y) ? 1 : 0;
  return bits;
}

/** LCD text as the element wants it: one byte per cell, row by row. */
function lcdView(lcd: {
  cols: number;
  rows: number;
  codeAt(row: number, col: number): number;
  displayOn: boolean;
  cursor(): { row: number; col: number; visible: boolean; blink: boolean } | undefined;
}): ModelView {
  const characters = new Uint8Array(lcd.cols * lcd.rows).fill(0x20);
  if (lcd.displayOn)
    for (let r = 0; r < lcd.rows; r++)
      for (let c = 0; c < lcd.cols; c++) characters[r * lcd.cols + c] = lcd.codeAt(r, c);
  const cur = lcd.displayOn ? lcd.cursor() : undefined;
  return {
    characters,
    cursor: !!cur?.visible,
    blink: !!cur?.blink,
    cursorX: cur?.col ?? 0,
    cursorY: cur?.row ?? 0,
  };
}

function lcdParallel(cols: number, rows: number): Factory {
  return (runner, b) => {
    const rs = boardPin(b, "RS");
    const e = boardPin(b, "E");
    const [d4, d5, d6, d7] = ["D4", "D5", "D6", "D7"].map((n) => boardPin(b, n));
    if (!rs || !e || !d4 || !d5 || !d6 || !d7) {
      const device = new LcdParallelUnwired(cols, rows);
      return { device, view: () => ({ characters: new Uint8Array(cols * rows).fill(0x20) }) };
    }
    const pins: LcdParallelPins = { rs, e, d4, d5, d6, d7, rw: boardPin(b, "RW") };
    const [d0, d1, d2, d3] = ["D0", "D1", "D2", "D3"].map((n) => boardPin(b, n));
    // 8-bit mode needs all of D0–D3; with any missing the sketch must be using 4-bit mode.
    if (d0 && d1 && d2 && d3) Object.assign(pins, { d0, d1, d2, d3 });
    const lcd = new LcdParallel(runner, pins, cols, rows);
    return { device: lcd, view: () => ({ ...lcdView(lcd), backlight: true }) };
  };
}

function lcdI2c(make: () => Lcd1602): Factory {
  return (runner, b) => {
    const lcd = make();
    if (onI2c(runner, b)) runner.addI2CDevice(num(b.props.address, LCD_I2C_ADDRESS), lcd);
    return { device: lcd, view: () => ({ ...lcdView(lcd), backlight: lcd.backlight }) };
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

/** Pixels of a WS2812 chain, as `{ pixels }` for the strip, ring and matrix elements. */
function ws2812(runner: ModelRunner, b: ModelBinding, leds: number): ModelInstance {
  const din = boardPin(b, "DIN");
  // An unwired strip still gets a device so the canvas can draw it dark.
  const device = din
    ? new Ws2812Strip(runner, din, leds)
    : { pixels: Array.from({ length: leds }, () => ({ r: 0, g: 0, b: 0 })) };
  return { device, view: () => ({ pixels: device.pixels.map(rgb) }) };
}

/** A compass module on I2C; `heading` (° from magnetic north, board flat) sets the field. */
function compass(
  runner: ModelRunner,
  b: ModelBinding,
  chip: Qmc5883l | Hmc5883l,
  address: number,
): ModelInstance {
  chip.heading = num(b.props.heading, 0);
  if (onI2c(runner, b)) runner.addI2CDevice(address, chip);
  return {
    device: chip,
    input: (name, value) => {
      const v = finite(value);
      if (name === "heading" && v !== undefined) chip.heading = v;
    },
  };
}

/** Distance from the centre of a 2·hx by 2·hy room to its wall along a bearing, m. */
export function roomRange(deg: number, hx: number, hy: number): number {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return Math.min(c > 1e-9 ? hx / c : Infinity, s > 1e-9 ? hy / s : Infinity);
}

/**
 * Device models by the name in a part definition's `model` field. Each factory attaches the
 * device to the runner (pins, I2C address or SPI bus) from the part's wiring and props.
 */
/** An n-channel TCRT5000 line tracker: props line1..lineN for outputs OUT1..OUTN. */
function lineTracker(runner: ModelRunner, b: ModelBinding, n: number): ModelInstance {
  const names = Array.from({ length: n }, (_, i) => `OUT${i + 1}`);
  const outs = names.map((name) => boardPin(b, name));
  const sensor = new LineSensor(runner, outs);
  names.forEach((_, i) => sensor.setLine(i, b.props[`line${i + 1}`] === true));
  return {
    device: sensor,
    drives: defined(...outs),
    input: (name, value) => {
      const m = /^line(\d)$/.exec(name);
      if (m && typeof value === "boolean") sensor.setLine(Number(m[1]) - 1, value);
    },
    // Each channel's LED lights while its sensor sees white ground (output LOW).
    view: () => ({
      ledPower: true,
      ...Object.fromEntries(names.map((_, i) => [`ledSignal${i + 1}`, !sensor.onLine(i)])),
    }),
  };
}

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
    const mux = new SevenSegmentMux(runner, { segments, digits, colon }, common);
    return {
      device: mux,
      view: () => {
        const { digits: masks, colon: on } = mux.digits();
        return {
          values: masks.flatMap((m) => Array.from({ length: 8 }, (_, i) => (m >> i) & 1)),
          colonValue: on,
        };
      },
    };
  },
  "lcd1602-parallel": lcdParallel(16, 2),
  "lcd2004-parallel": lcdParallel(20, 4),
  "lcd1602-i2c": lcdI2c(() => new Lcd1602()),
  "lcd2004-i2c": lcdI2c(() => new Lcd2004I2c()),
  ssd1306: (runner, b) => {
    const oled = new Ssd1306();
    // The element's DATA and CLK pins are the module's SDA and SCL.
    if (onI2c(runner, b, "DATA", "CLK"))
      runner.addI2CDevice(num(b.props.address, SSD1306_I2C_ADDRESS), oled);
    return {
      device: oled,
      // The page turns the pixels into an ImageData.
      view: () => ({ pixels: oledPixels(oled) }),
    };
  },
  // The 4-pin I2C module: the same controller with its SDA and SCL pins named as printed.
  "ssd1306-i2c": (runner, b) => {
    const oled = new Ssd1306();
    if (onI2c(runner, b)) runner.addI2CDevice(num(b.props.address, SSD1306_I2C_ADDRESS), oled);
    return { device: oled, view: () => ({ pixels: oledPixels(oled) }) };
  },
  epaper: (runner, b) => {
    const size = String(b.props.size);
    const pins = {
      cs: source(b, "CS"),
      dc: source(b, "DC"),
      rst: boardPin(b, "RST"),
      busy: boardPin(b, "BUSY"),
    };
    // 7.5" and 5.65" panels have UltraChip-style controllers; the rest are SSD16xx.
    const panel = !Object.hasOwn(EPAPER_UC_PANELS, size)
      ? new Epaper(runner, pins, Object.hasOwn(EPAPER_PANELS, size) ? (size as EpaperSize) : "2.9")
      : size === "7.5"
        ? new Uc8179(runner, pins)
        : new Acep565(runner, pins);
    const bus = runner.board.buses;
    if (boardPin(b, "DIN") === bus.mosi && boardPin(b, "CLK") === bus.sck)
      joinSpi(runner, panel.transfer);
    // One EPAPER_CODE per pixel: 1 = white paper, 0 = black ink, 2+ the colour inks.
    return {
      device: panel,
      drives: defined(boardPin(b, "BUSY")),
      view: () => ({ pixels: panel.panel }),
    };
  },
  // GY-BMP280 module: I2C on SDA/SCL (address 0x76, 0x77 with SDO high), or SPI with SCL as
  // SCK, SDA as MOSI, SDO as MISO and CSB as chip select.
  bmp280: (runner, b) => {
    const bus = runner.board.buses;
    const csb = boardPin(b, "CSB");
    const spi = csb && boardPin(b, "SCL") === bus.sck && boardPin(b, "SDA") === bus.mosi;
    const sensor = new Bmp280(runner, spi ? csb : undefined);
    const ranges = { temperature: [-40, 85], pressure: [300, 1100] } satisfies Record<
      string,
      [number, number]
    >;
    sensor.temperature = clamp(num(b.props.temperature, 22), -40, 85);
    sensor.pressure = clamp(num(b.props.pressure, 1013.25), 300, 1100);
    if (spi) joinSpi(runner, sensor.transfer);
    else if (onI2c(runner, b))
      runner.addI2CDevice(BMP280_I2C_ADDRESS | (b.pins.SDO === "high" ? 1 : 0), sensor);
    return { device: sensor, input: numbers(sensor, ranges) };
  },
  dht22: (runner, b) => {
    const pin = boardPin(b, "SDA");
    const dht = pin ? new Dht22(runner, pin) : { temperature: 24, humidity: 40 };
    dht.temperature = clamp(num(b.props.temperature, 24), -40, 80);
    dht.humidity = clamp(num(b.props.humidity, 40), 0, 100);
    return {
      device: dht,
      drives: defined(pin),
      input: numbers(dht, { temperature: [-40, 80], humidity: [0, 100] }),
    };
  },
  dht11: (runner, b) => {
    const pin = boardPin(b, "DATA");
    const dht = pin ? new Dht11(runner, pin) : { temperature: 24, humidity: 40 };
    dht.temperature = clamp(num(b.props.temperature, 24), 0, 50);
    dht.humidity = clamp(num(b.props.humidity, 40), 20, 90);
    return {
      device: dht,
      drives: defined(pin),
      input: numbers(dht, { temperature: [0, 50], humidity: [20, 90] }),
    };
  },
  // DS18B20 module with its pull-up: sensors on one pin share the 1-Wire line.
  ds18b20: (runner, b) => {
    const pin = boardPin(b, "DQ");
    const sensor = pin ? new Ds18b20(runner, pin) : { temperature: 22 };
    sensor.temperature = clamp(num(b.props.temperature, 22), -55, 125);
    return {
      device: sensor,
      drives: defined(pin),
      input: numbers(sensor, { temperature: [-55, 125] }),
    };
  },
  "soil-moisture": (runner, b) => {
    const aout = analogPin(b, "AOUT");
    const soil = new SoilMoistureSensor(runner, aout);
    soil.moisture = num(b.props.moisture, 30);
    return { device: soil, drives: defined(aout), input: numbers(soil, { moisture: [0, 100] }) };
  },
  ttp223: (runner, b) => {
    const sig = boardPin(b, "SIG");
    const touch = new Ttp223(runner, sig, b.props.activeLow === true, b.props.toggle === true);
    return {
      device: touch,
      drives: defined(sig),
      input: (name, value) => {
        if (name === "touched" && typeof value === "boolean") touch.touched = value;
      },
      view: () => ({ ledSignal: touch.active }),
    };
  },
  // 3-channel TCRT5000 line tracker: props line1..line3 for outputs OUT1..OUT3.
  "line-sensor": (runner, b) => lineTracker(runner, b, 3),
  // The 5-channel bar: the same channels, OUT1..OUT5.
  "line-sensor-5": (runner, b) => lineTracker(runner, b, 5),
  "hc-sr04": (runner, b) => {
    const trig = boardPin(b, "TRIG");
    const echo = boardPin(b, "ECHO");
    const sonar = trig && echo ? new HcSr04(runner, trig, echo) : { distance: 100 };
    sonar.distance = clamp(num(b.props.distance, 100), 0, 500);
    return { device: sonar, drives: defined(echo), input: numbers(sonar, { distance: [0, 500] }) };
  },
  "membrane-keypad": (runner, b) => {
    const rows = [1, 2, 3, 4].map((i) => boardPin(b, `R${i}`));
    const cols = (b.props.columns === "3" ? [1, 2, 3] : [1, 2, 3, 4]).map((i) =>
      boardPin(b, `C${i}`),
    );
    const keypad = new MembraneKeypad(runner, rows, cols);
    return {
      device: keypad,
      drives: keypad.drives,
      input: (name, value) => {
        // At most a few keys at once; labels are single characters.
        if (name === "pressed" && typeof value === "string") keypad.press(value.slice(0, 4));
      },
    };
  },
  ili9341: (runner, b) => {
    const tft = new Ili9341(runner, {
      cs: source(b, "CS"),
      dc: source(b, "D/C"),
      rst: source(b, "RST"),
    });
    // The AVR has one hardware SPI bus; only displays wired to it listen.
    const bus = runner.board.buses;
    if (boardPin(b, "MOSI") === bus.mosi && boardPin(b, "SCK") === bus.sck)
      joinSpi(runner, tft.transfer);
    return {
      device: tft,
      // RGBA bytes for the element's 240 x 320 canvas.
      view: () => {
        const rgba = new Uint8ClampedArray(ILI9341_WIDTH * ILI9341_HEIGHT * 4);
        const on = tft.displayOn && !tft.sleeping;
        for (let y = 0; y < ILI9341_HEIGHT; y++)
          for (let x = 0; x < ILI9341_WIDTH; x++) {
            const i = (y * ILI9341_WIDTH + x) * 4;
            const c = on ? tft.rgb(x, y) : { r: 0, g: 0, b: 0 };
            rgba[i] = c.r;
            rgba[i + 1] = c.g;
            rgba[i + 2] = c.b;
            rgba[i + 3] = 255;
          }
        return { rgba };
      },
    };
  },
  ws2812: (runner, b) =>
    ws2812(
      runner,
      b,
      b.props.pixels !== undefined
        ? count(b.props.pixels, 16, 1, 1024)
        : count(b.props.rows, 8, 1, 32) * count(b.props.cols, 8, 1, 32),
    ),
  // One NeoPixel; the element takes r, g and b from 0 to 1.
  neopixel: (runner, b) => {
    const led = ws2812(runner, b, 1);
    return { ...led, view: () => rgb((led.device as { pixels: Rgb[] }).pixels[0]!) };
  },
  "ir-receiver": (runner, b) => {
    const dat = boardPin(b, "DAT");
    return { device: new IrReceiver(runner, dat), drives: dat ? [dat] : [] };
  },
  "ir-remote": (runner) => {
    const remote = new IrRemote(runner);
    return {
      device: remote,
      input: (name, value) => {
        // `press` takes the NEC command byte of the key (the element's irCode); -1 releases.
        if (name !== "press") return;
        const code = finite(value);
        if (code === undefined || code < 0) remote.release();
        else remote.press(code & 0xff);
      },
    };
  },
  ds1307: (runner, b) => {
    const sqw = boardPin(b, "SQW");
    const rtc = new Ds1307(runner, sqw, startTime(b.props.initTime));
    if (onI2c(runner, b)) runner.addI2CDevice(DS1307_I2C_ADDRESS, rtc);
    return { device: rtc, drives: sqw ? [sqw] : [] };
  },
  ds3231: (runner, b) => {
    const sqw = boardPin(b, "SQW");
    // initTime "none": a fresh chip without a coin cell; otherwise the cell kept that time.
    const fresh = b.props.initTime === "none";
    const rtc = new Ds3231(runner, sqw, startTime(fresh ? "now" : b.props.initTime), !fresh);
    rtc.temperature = clamp(num(b.props.temperature, 25), -40, 85);
    if (onI2c(runner, b)) runner.addI2CDevice(DS3231_I2C_ADDRESS, rtc);
    return {
      device: rtc,
      drives: defined(sqw),
      input: numbers(rtc, { temperature: [-40, 85] }),
    };
  },
  // GY-NEO6MV2: NMEA from TX once a second; `time` is the UTC start ("now" or an ISO date).
  "gps-neo6m": (runner, b) => {
    const tx = boardPin(b, "TX");
    const start = typeof b.props.time === "string" && b.props.time !== "now" ? b.props.time : "";
    const date = start ? new Date(start) : new Date();
    const gps = new Gps(
      runner,
      tx,
      Number.isNaN(date.getTime()) ? new Date() : date,
      count(b.props.baud, 9600, 1200, 115200),
    );
    const ranges = {
      latitude: [-90, 90],
      longitude: [-180, 180],
      altitude: [-500, 9000],
      speed: [0, 1000],
      course: [0, 360],
      satellites: [0, 12],
    } satisfies Record<string, [number, number]>;
    for (const k of Object.keys(ranges) as (keyof typeof ranges)[])
      gps[k] = clamp(num(b.props[k], gps[k]), ranges[k][0], ranges[k][1]);
    if (typeof b.props.fix === "boolean") gps.fix = b.props.fix;
    const setNumber = numbers(gps, ranges);
    return {
      device: gps,
      drives: defined(tx),
      input: (name, value) => {
        if (name === "fix" && typeof value === "boolean") gps.fix = value;
        else setNumber(name, value);
      },
      // The module's LED blinks once a second while it has a fix.
      view: () => ({ fixLed: gps.fix && runner.millis % 1000 < 200 }),
    };
  },
  "photodiode-module": (runner, b) => {
    const pins = { ao: analogPin(b, "AO"), do: boardPin(b, "DO") };
    const device = new PhotodiodeModule(runner, pins, clamp(num(b.props.threshold, 1), 0, 5));
    device.lux = clamp(num(b.props.lux, 300), 0, 2000);
    return {
      device,
      drives: defined(pins.do, pins.ao),
      input: numbers(device, { lux: [0, 2000] }),
      view: () => ({ ledPower: true, ledSignal: device.triggered }),
    };
  },
  microsd: (runner, b) => {
    const sd = new MicroSd(runner, source(b, "CS"));
    const bus = runner.board.buses;
    if (
      boardPin(b, "DI") === bus.mosi &&
      boardPin(b, "DO") === bus.miso &&
      boardPin(b, "SCK") === bus.sck
    )
      joinSpi(runner, sd.transfer);
    return { device: sd };
  },
  stepper: (runner, b) => {
    const motor = new StepperMotor(runner, stepperPins(b));
    return { device: motor, view: () => ({ angle: motor.angle }) };
  },
  "biaxial-stepper": (runner, b) => {
    const motor = new BiaxialStepper(runner, stepperPins(b, "1"), stepperPins(b, "2"));
    return {
      device: motor,
      view: () => ({ outerHandAngle: motor.outer.angle, innerHandAngle: motor.inner.angle }),
    };
  },
  // Pololu-style A4988 carrier. The drawing shows the shaft of the motor on 1A/1B/2A/2B.
  a4988: (runner, b) => {
    const pins = {
      step: source(b, "STEP"),
      dir: source(b, "DIR"),
      enable: source(b, "EN"),
      ms1: source(b, "MS1"),
      ms2: source(b, "MS2"),
      ms3: source(b, "MS3"),
      reset: source(b, "RST"),
      sleep: source(b, "SLP"),
    };
    const powered = b.pins.VMOT === "high" && b.pins.VDD === "high";
    const driver = new A4988(runner, pins, count(b.props.stepsPerRev, 200, 4, 2000), powered);
    return {
      device: driver,
      actuators: () => ({ "": () => driver.fullSteps }),
      view: () => ({
        angle: driver.angle,
        mode: driver.microsteps === 1 ? "full step" : `1/${driver.microsteps} step`,
        driving: driver.driving,
      }),
    };
  },
  // L293D: motor 1 between OUT1 and OUT2, motor 2 between OUT3 and OUT4.
  l293d: (runner, b) => {
    const chip = new L293d(
      runner,
      [
        { en: source(b, "EN1"), inA: source(b, "IN1"), inB: source(b, "IN2") },
        { en: source(b, "EN2"), inA: source(b, "IN3"), inB: source(b, "IN4") },
      ],
      b.pins.VCC1 === "high" && b.pins.VCC2 === "high",
    );
    // The drawn motors turn at `rpm` × the average drive (the chip only reports the drive).
    const rpm = count(b.props.rpm, 120, 1, 1000);
    const angles = [0, 0];
    let last = runner.millis;
    const percent = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
    return {
      device: chip,
      outputs: bridgeOutputs(chip),
      actuators: () => motorChannels(chip),
      view: () => {
        const [m1, m2] = chip.sample();
        const dt = runner.millis - last;
        last = runner.millis;
        [m1, m2].forEach((d, i) => (angles[i] = turn(angles[i]!, d * rpm * 0.006 * dt)));
        return {
          motor1Angle: angles[0],
          motor2Angle: angles[1],
          motor1Speed: percent(m1),
          motor2Speed: percent(m2),
        };
      },
    };
  },
  // MAX7219 8x8 matrix modules, `modules` of them chained (1, or 4 on the 4-in-1 board).
  max7219: (runner, b) => {
    const pins = { din: source(b, "DIN"), clk: source(b, "CLK"), cs: source(b, "CS") };
    const chain = new Max7219(runner, pins, count(b.props.modules, 1, 1, 8));
    const bus = runner.board.buses;
    if (boardPin(b, "DIN") === bus.mosi && boardPin(b, "CLK") === bus.sck)
      joinSpi(runner, chain.transfer);
    // One brightness level (0 dark, 1–16) per LED; the drawing colours them.
    return { device: chain, view: () => ({ pixels: chain.matrix() }) };
  },
  // TM1637 4-digit clock module: segments a–g of each digit, and the colon (grid 1's bit 7).
  tm1637: (runner, b) => {
    const clk = boardPin(b, "CLK");
    const dio = boardPin(b, "DIO");
    if (!clk || !dio) return { device: {} };
    const chip = new Tm1637(runner, clk, dio);
    return {
      device: chip,
      drives: [clk, dio],
      view: () => {
        // The drawing's lit segments get an opacity from the pulse width (1 at 14/16).
        const view: ModelView = {
          colon: (chip.segments(1) & 0x80) !== 0,
          glow: 0.35 + (0.65 * chip.duty * 16) / 14,
        };
        for (let d = 0; d < 4; d++)
          for (let s = 0; s < 7; s++) view[`s${d}${s}`] = ((chip.segments(d) >> s) & 1) === 1;
        return view;
      },
    };
  },
  // RC522 module: SDA is the SPI chip select. `card` puts the MIFARE Classic 1K tag with
  // `uid` (4 hex bytes) on the antenna.
  mfrc522: (runner, b) => {
    const cs = boardPin(b, "SDA");
    if (!cs) return { device: {} };
    const reader = new Mfrc522(runner, cs, boardPin(b, "RST"));
    const bus = runner.board.buses;
    if (
      boardPin(b, "MOSI") === bus.mosi &&
      boardPin(b, "MISO") === bus.miso &&
      boardPin(b, "SCK") === bus.sck
    )
      joinSpi(runner, reader.transfer);
    let uid = parseUid(String(b.props.uid ?? "")) ?? [0xde, 0xad, 0xbe, 0xef];
    let present = b.props.card === true;
    const place = () => (reader.card = present ? new MifareClassic1k(uid) : undefined);
    place();
    return {
      device: reader,
      input: (name, value) => {
        if (name === "card" && typeof value === "boolean") {
          present = value;
          place();
        } else if (name === "uid" && typeof value === "string") {
          const parsed = parseUid(value);
          if (!parsed) return;
          uid = parsed;
          // A different UID is a different card: take the old one away first.
          if (present) place();
        }
      },
      view: () => ({
        card: present,
        uid: uid
          .map((x) => x.toString(16).padStart(2, "0"))
          .join(" ")
          .toUpperCase(),
      }),
    };
  },
  // L298N module: the ENA/ENB jumpers tie the enables to its +5 V; off, they take a PWM pin.
  l298n: (runner, b) => {
    const en = (pin: string, jumper: string) =>
      b.props[jumper] === false ? source(b, pin) : "high";
    const chip = new L293d(
      runner,
      [
        { en: en("ENA", "enaJumper"), inA: source(b, "IN1"), inB: source(b, "IN2") },
        { en: en("ENB", "enbJumper"), inA: source(b, "IN3"), inB: source(b, "IN4") },
      ],
      b.pins["12V"] === "high",
    );
    return {
      device: chip,
      outputs: bridgeOutputs(chip),
      actuators: () => motorChannels(chip),
      view: () => ({ power: b.pins["12V"] === "high" }),
    };
  },
  // TB6612FNG breakout: motor A between AO1/AO2, motor B between BO1/BO2.
  tb6612: (runner, b) => {
    const chip = new Tb6612(
      runner,
      [
        { in1: source(b, "AIN1"), in2: source(b, "AIN2"), pwm: source(b, "PWMA") },
        { in1: source(b, "BIN1"), in2: source(b, "BIN2"), pwm: source(b, "PWMB") },
      ],
      source(b, "STBY"),
      b.pins.VM === "high" && b.pins.VCC === "high",
    );
    const percent = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
    return {
      device: chip,
      outputs: driverOutputs(
        () => chip.outputs(),
        ["AO1", "AO2", "BO1", "BO2"],
        (fn) => chip.onChange(fn),
      ),
      actuators: () => motorChannels(chip),
      view: () => {
        const [a, bb] = chip.sample();
        return { standby: chip.standby, speedA: percent(a), speedB: percent(bb) };
      },
    };
  },
  // PCA9685 16-channel PWM board on I2C; A0–A5 (prop `address`, 0–63) add to 0x40.
  pca9685: (runner, b) => {
    const chip = new Pca9685();
    const address = PCA9685_I2C_ADDRESS + count(b.props.address, 0, 0, 63);
    if (onI2c(runner, b) && b.pins.VCC === "high") runner.addI2CDevice(address, chip);
    const channel = (pin: string) => {
      const n = Number(/^PWM(\d{1,2})$/.exec(pin)?.[1] ?? NaN);
      return n >= 0 && n < 16 ? n : undefined;
    };
    return {
      device: chip,
      outputs: {
        // The average level a motor driver input sees; servos read pulseUs.
        volts: (pin) => {
          const n = channel(pin);
          return n === undefined ? undefined : chip.duty(n) * BOARD_VOLTS;
        },
        pulseUs: (pin) => {
          const n = channel(pin);
          return n === undefined ? undefined : chip.pulseUs(n);
        },
        onChange: (fn) => chip.onChange(fn),
      },
      actuators: () =>
        Object.fromEntries(
          Array.from({ length: 16 }, (_, n) => [String(n), () => chip.pulseUs(n)]),
        ),
      view: () => ({
        frequency: `${Math.round(chip.frequency)} Hz`,
        ...Object.fromEntries(Array.from({ length: 16 }, (_, n) => [`led${n}`, chip.duty(n) > 0])),
      }),
    };
  },
  // Hobby RC servo (SG90, MG90S, MG996R): the signal from a board pin or a PCA9685 output.
  servo: (runner, b) => {
    const powered = b.pins["V+"] === "high" && b.pins.GND === "low";
    const pin = boardPin(b, "PWM");
    const signal = new ServoSignal(runner, pin);
    let fromDriver: () => number = () => NaN;
    const p = b.pins.PWM;
    const at = p?.indexOf(":") ?? -1;
    if (!pin && p && at > 0)
      withPart(runner, p.slice(0, at), (i) => {
        const read = i.outputs?.pulseUs;
        if (read) fromDriver = () => read(p.slice(at + 1)) ?? NaN;
      });
    const pulse = () => (!powered ? NaN : pin ? signal.pulseUs : fromDriver());
    return {
      device: signal,
      actuators: () => ({ "": pulse }),
      // On a board pin the canvas draws the angle from its own pulse tracking (live.ts).
      view: pin
        ? undefined
        : () => {
            const w = pulse();
            return Number.isFinite(w) ? { angle: servoLibAngle(w) } : {};
          },
    };
  },
  // Brushless ESC with its motor: a 1000–2000 µs signal on SIG, battery on VBAT.
  esc: (runner, b) => {
    const esc = new Esc(runner, boardPin(b, "SIG"), b.pins.VBAT === "high");
    let kv = count(b.props.kv, 2300, 100, 20000);
    let volts = clamp(num(b.props.volts, 11.1), 1, 50);
    let angle = 0;
    let last = runner.millis;
    return {
      device: esc,
      actuators: () => ({ "": () => esc.throttle }),
      input: (name, value) => {
        const v = finite(value);
        if (v === undefined) return;
        if (name === "kv") kv = clamp(Math.trunc(v), 100, 20000);
        else if (name === "volts") volts = clamp(v, 1, 50);
      },
      view: () => {
        // The drawing turns at a slow fraction of the real speed, which no screen could show.
        const t = esc.throttle;
        const dt = runner.millis - last;
        last = runner.millis;
        angle = turn(angle, t * 720 * dt * 1e-3);
        return {
          angle,
          state: esc.state,
          throttle: `${Math.round(t * 100)}%`,
          rpm: `${Math.round(t * kv * volts)} rpm`,
        };
      },
    };
  },
  "dc-motor": (runner, b) => {
    // The terminals report changes from the moment they are made, before the motor exists.
    const ref: { motor?: DcMotor } = {};
    const changed = () => ref.motor?.update();
    const plus = terminal(runner, b, "+", changed);
    const minus = terminal(runner, b, "-", changed);
    const m = (ref.motor = new DcMotor(runner, plus, minus, count(b.props.rpm, 200, 1, 20000)));
    return {
      device: m,
      // Duty −1…1: the average terminal voltage over the board's 5 V.
      actuators: () => {
        const meter = m.meter();
        return { "": () => clamp(meter() / BOARD_VOLTS, -1, 1) };
      },
      view: () => {
        const rpm = Math.round(m.sample());
        return { angle: m.angle, speed: `${rpm > 0 ? "+" : ""}${rpm} rpm` };
      },
    };
  },
  "uln2003-stepper": (runner, b) => {
    const inputs = ["IN1", "IN2", "IN3", "IN4"].map((n) => source(b, n) ?? "low");
    const motor = new Uln2003Stepper(runner, inputs, b.pins.VCC === "high");
    return {
      device: motor,
      actuators: () => ({ "": () => motor.steps }),
      view: () => {
        const [a, bb, c, d] = motor.coils();
        return { angle: motor.angle, ledA: a, ledB: bb, ledC: c, ledD: d };
      },
    };
  },
  "rotary-dialer": (runner, b) => {
    const dial = boardPin(b, "DIAL");
    const pulse = boardPin(b, "PULSE");
    const dialer = new RotaryDialer(runner, dial, pulse);
    return {
      device: dialer,
      drives: defined(dial, pulse),
      input: (name, value) => {
        const digit = finite(value);
        if (name === "dial" && digit !== undefined) dialer.dial(digit);
      },
    };
  },
  pir: (runner, b) => {
    const out = boardPin(b, "OUT");
    const pir = new PirSensor(runner, out);
    pir.delayTime = num(b.props.delayTime, pir.delayTime);
    pir.inhibitTime = num(b.props.inhibitTime, pir.inhibitTime);
    if (typeof b.props.retrigger === "boolean") pir.retrigger = b.props.retrigger;
    return {
      device: pir,
      drives: defined(out),
      input: (name) => {
        if (name === "motion") pir.motion();
      },
    };
  },
  // One model name for the LM393 breakouts: `ppm` makes it an MQ-2 gas sensor, `volts` a
  // generic module with a settable AOUT, and otherwise it is the flame sensor (AOUT falls with IR).
  "analog-sensor-module": (runner, b) => {
    const dout = boardPin(b, "DOUT");
    if (b.props.ppm === undefined && b.props.volts === undefined) {
      const device = new FlameSensor(
        runner,
        { aout: analogPin(b, "AOUT"), dout },
        num(b.props.threshold, 2.5),
      );
      device.flame = num(b.props.flame, 0);
      return {
        device,
        drives: defined(dout, analogPin(b, "AOUT")),
        input: numbers(device, { flame: [0, 1] }),
        view: () => ({ ledPower: true, ledSignal: device.triggered }),
      };
    }
    const aout = boardPin(b, "AOUT");
    // An AOUT on a digital-only pin is driven as a logic level; on A0–A5 it is an analog input.
    const drives = defined(aout, dout);
    if (b.props.ppm !== undefined) {
      const gas = new GasSensor(runner, aout, dout);
      gas.threshold = num(b.props.threshold, gas.threshold);
      gas.ppm = num(b.props.ppm, gas.ppm);
      return {
        device: gas,
        drives,
        input: numbers(gas, { ppm: [1, 100000] }),
        view: () => ({ ledPower: true, ledD0: gas.triggered }),
      };
    }
    const module = new AnalogSensorModule(runner, aout, dout);
    module.threshold = num(b.props.threshold, module.threshold);
    module.volts = num(b.props.volts, 0);
    return { device: module, drives, input: numbers(module, { volts: [0, 5] }) };
  },
  "sound-sensor": (runner, b) => {
    const pins = { aout: analogPin(b, "AOUT"), dout: boardPin(b, "DOUT") };
    const device = new SoundSensor(runner, pins, num(b.props.threshold, 3));
    device.frequency = num(b.props.frequency, 1000);
    device.level = num(b.props.level, 0);
    return {
      device,
      drives: defined(pins.dout, pins.aout),
      input: numbers(device, { level: [0, 1], frequency: [20, 20000] }),
    };
  },
  "heart-beat": (runner, b) => {
    const out = analogPin(b, "OUT");
    if (!out) return { device: {} };
    const device = new HeartBeatSensor(runner, out);
    device.bpm = num(b.props.bpm, device.bpm);
    device.amplitude = num(b.props.amplitude, device.amplitude);
    return {
      device,
      drives: [out],
      input: numbers(device, { bpm: [0, 250], amplitude: [0, 2.5] }),
    };
  },
  mpu6050: (runner, b) => {
    const device = new Mpu6050();
    const ranges = {
      accelX: [-16, 16],
      accelY: [-16, 16],
      accelZ: [-16, 16],
      rotationX: [-2000, 2000],
      rotationY: [-2000, 2000],
      rotationZ: [-2000, 2000],
      temperature: [-40, 85],
    } satisfies Record<string, [number, number]>;
    for (const k of Object.keys(ranges) as (keyof typeof ranges)[])
      device[k] = num(b.props[k], device[k]);
    // The module pulls AD0 low; tied high the address becomes 0x69.
    const address = MPU6050_I2C_ADDRESS | (b.pins.AD0 === "high" ? 1 : 0);
    if (onI2c(runner, b)) runner.addI2CDevice(address, device);
    return { device, input: numbers(device, ranges) };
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
    return { device, drives: [dt], input: numbers(device, { load: [-100, 100] }) };
  },
  "rotary-encoder": (runner, b) => {
    const encoder = new RotaryEncoder(runner, boardPin(b, "CLK"), boardPin(b, "DT"));
    return {
      device: encoder,
      drives: encoder.drives,
      input: (name, value) => {
        const steps = finite(value);
        if (name === "turn" && steps !== undefined) encoder.turn(clamp(steps, -100, 100));
      },
    };
  },
  // --- Robot sensors (Phase 15). The sandbox's sensor bridges set the same fields. ---------
  vl53l0x: (runner, b) => {
    const tof = new Vl53l0x(runner);
    tof.distance = clamp(num(b.props.distance, 500), 0, 3000);
    if (onI2c(runner, b)) runner.addI2CDevice(VL53L0X_I2C_ADDRESS, tof);
    return { device: tof, input: numbers(tof, { distance: [0, 3000] }) };
  },
  vl53l1x: (runner, b) => {
    const tof = new Vl53l1x(runner);
    tof.distance = clamp(num(b.props.distance, 1000), 0, 5000);
    if (onI2c(runner, b)) runner.addI2CDevice(VL53L1X_I2C_ADDRESS, tof);
    return { device: tof, input: numbers(tof, { distance: [0, 5000] }) };
  },
  qmc5883l: (runner, b) => compass(runner, b, new Qmc5883l(runner), QMC5883L_I2C_ADDRESS),
  hmc5883l: (runner, b) => compass(runner, b, new Hmc5883l(runner), HMC5883L_I2C_ADDRESS),
  ms5837: (runner, b) => {
    const sensor = new Ms5837(runner);
    sensor.temperature = clamp(num(b.props.temperature, 20), -20, 85);
    const depth = (d: number) => (sensor.pressure = pressureAtDepth(clamp(d, 0, 290)));
    depth(num(b.props.depth, 0));
    if (onI2c(runner, b)) runner.addI2CDevice(MS5837_I2C_ADDRESS, sensor);
    return {
      device: sensor,
      input: (name, value) => {
        const v = finite(value);
        if (v === undefined) return;
        if (name === "depth") depth(v);
        else if (name === "temperature") sensor.temperature = clamp(v, -20, 85);
      },
    };
  },
  ina219: (runner, b) => {
    const ina = new Ina219();
    const ranges = { busVoltage: [0, 26], current: [-3.2, 3.2] } satisfies Record<
      string,
      [number, number]
    >;
    ina.busVoltage = clamp(num(b.props.busVoltage, 5), 0, 26);
    ina.current = clamp(num(b.props.current, 0.1), -3.2, 3.2);
    // A0 and A1 pads: A0 high adds 1, A1 high adds 4 (datasheet table 1).
    const address =
      INA219_I2C_ADDRESS | (b.pins.A0 === "high" ? 1 : 0) | (b.pins.A1 === "high" ? 4 : 0);
    if (onI2c(runner, b)) runner.addI2CDevice(address, ina);
    return { device: ina, input: numbers(ina, ranges) };
  },
  tcs34725: (runner, b) => {
    const tcs = new Tcs34725(runner);
    const ranges = { r: [0, 255], g: [0, 255], b: [0, 255], brightness: [0, 4] } satisfies Record<
      string,
      [number, number]
    >;
    for (const k of Object.keys(ranges) as (keyof typeof ranges)[])
      tcs[k] = clamp(num(b.props[k], tcs[k]), ranges[k][0], ranges[k][1]);
    if (onI2c(runner, b)) runner.addI2CDevice(TCS34725_I2C_ADDRESS, tcs);
    return {
      device: tcs,
      input: numbers(tcs, ranges),
      view: () => ({ swatch: `rgb(${tcs.r}, ${tcs.g}, ${tcs.b})` }),
    };
  },
  "ir-obstacle": (runner, b) => {
    const out = boardPin(b, "OUT");
    const sensor = new IrObstacleSensor(runner, out);
    sensor.range = num(b.props.range, 10);
    sensor.distance = num(b.props.distance, 100);
    return {
      device: sensor,
      drives: defined(out),
      input: numbers(sensor, { distance: [0, 1000], range: [2, 30] }),
      view: () => ({ ledPower: true, ledSignal: sensor.detected }),
    };
  },
  "qtr-8": (runner, b) => {
    const pins = Array.from({ length: 8 }, (_, i) =>
      b.props.kind === "analog" ? analogPin(b, String(i + 1)) : boardPin(b, String(i + 1)),
    );
    const qtr = new QtrArray(
      runner,
      pins,
      b.props.kind === "analog" ? "analog" : "rc",
      boardPin(b, "LEDON"),
    );
    // `line`: the sensors over a black line, as a string of 8 "0"/"1" (sensor 1 first).
    const setLine = (v: ModelInputValue) => {
      if (typeof v !== "string") return;
      for (let i = 0; i < 8; i++) qtr.reflectance[i] = v[i] === "1" ? 0.05 : 0.9;
    };
    setLine(typeof b.props.line === "string" ? b.props.line : "00011000");
    return {
      device: qtr,
      drives: qtr.drives,
      input: (name, value) => {
        if (name === "line") setLine(value);
      },
      view: () => {
        const v: ModelView = {};
        qtr.reflectance.forEach((r, i) => (v[`dark${i}`] = r < 0.5));
        return v;
      },
    };
  },
  "wheel-encoder": (runner, b) => {
    const enc = new WheelEncoder(runner, boardPin(b, "A"), boardPin(b, "B"));
    enc.ppr = count(b.props.ppr, 20, 1, 2000);
    return {
      device: enc,
      drives: enc.drives,
      input: (name, value) => {
        // `turn`: rotate the wheel by this many revolutions (from the canvas).
        const v = finite(value);
        if (name === "turn" && v !== undefined)
          enc.angle = enc.angle + clamp(v, -10, 10) * 2 * Math.PI;
      },
      view: () => ({ wheelAngle: ((enc.angle * 180) / Math.PI) % 360 }),
    };
  },
  "touch-panel": (runner, b) => {
    const panel = new TouchPanel(runner, {
      xp: analogPin(b, "X+"),
      xm: boardPin(b, "X-"),
      yp: analogPin(b, "Y+"),
      ym: boardPin(b, "Y-"),
    });
    panel.x = clamp(num(b.props.x, 0.5), 0, 1);
    panel.y = clamp(num(b.props.y, 0.5), 0, 1);
    panel.touched = b.props.touched === true;
    return {
      device: panel,
      drives: panel.drives,
      input: (name, value) => {
        if (name === "touched" && typeof value === "boolean") panel.touched = value;
        else numbers(panel, { x: [0, 1], y: [0, 1] })(name, value);
      },
      view: () => ({ dotX: panel.x, dotY: panel.y, touched: panel.touched }),
    };
  },
  "emg-sensor": (runner, b) => {
    const emg = new EmgSensor(runner, analogPin(b, "SIG"));
    emg.activation = clamp(num(b.props.activation, 0), 0, 1);
    emg.gain = clamp(num(b.props.gain, emg.gain), 0.5, 4.7);
    return {
      device: emg,
      drives: emg.drives,
      input: numbers(emg, { activation: [0, 1], gain: [0.5, 4.7] }),
      view: () => ({ level: emg.activation }),
    };
  },
  fsr: (runner, b) => {
    const fsr = new Fsr(runner, analogPin(b, "OUT"));
    fsr.force = clamp(num(b.props.force, 0), 0, 100);
    return {
      device: fsr,
      drives: fsr.drives,
      input: numbers(fsr, { force: [0, 100] }),
      view: () => ({ pressed: fsr.force >= 0.1 }),
    };
  },
  "limit-switch": (runner, b) => {
    const sig = boardPin(b, "SIG");
    const sw = new LimitSwitch(runner, sig);
    sw.pressed = b.props.pressed === true;
    return {
      device: sw,
      drives: defined(sig),
      input: (name, value) => {
        if (name === "pressed" && typeof value === "boolean") sw.pressed = value;
      },
      view: () => ({ ledSignal: sw.pressed, lever: sw.pressed ? -12 : 0 }),
    };
  },
  "rc-receiver": (runner, b) => {
    const rx = new RcReceiver(
      runner,
      boardPin(b, "PPM"),
      boardPin(b, "SBUS"),
      b.props.inverted !== false,
    );
    for (let ch = 1; ch <= 8; ch++) rx.set(ch, num(b.props[`ch${ch}`], rx.channels[ch - 1]!));
    rx.connected = b.props.connected !== false;
    return {
      device: rx,
      drives: rx.drives,
      input: (name, value) => {
        const m = /^ch(\d{1,2})$/.exec(name);
        const v = finite(value);
        if (m && v !== undefined) rx.set(Number(m[1]), v);
        if (name === "connected" && typeof value === "boolean") rx.connected = value;
      },
      view: () => ({ linkLed: rx.connected }),
    };
  },
  "wind-sensor": (runner, b) => {
    const wind = new WindSensor(runner, analogPin(b, "VANE"), boardPin(b, "SPEED"));
    wind.speed = clamp(num(b.props.speed, 10), 0, 200);
    wind.direction = clamp(num(b.props.direction, 0), 0, 360);
    return {
      device: wind,
      drives: [...wind.drives, ...defined(analogPin(b, "VANE"))],
      input: numbers(wind, { speed: [0, 200], direction: [0, 360] }),
      view: () => ({ vaneAngle: wind.direction }),
    };
  },
  "rplidar-a1": (runner, b) => {
    // The module's TX goes to the board's RX and the other way round.
    const lidar = new Lidar(runner, boardPin(b, "TX"), boardPin(b, "RX"), boardPin(b, "MOTOCTL"));
    // Off the sandbox it sits in the middle of a 4 x 3 m room.
    lidar.range = (deg) => roomRange(deg, 2, 1.5);
    return { device: lidar, drives: defined(boardPin(b, "TX")) };
  },
};

/** Devices attached to each board by part id, and links waiting for a part not yet attached. */
const attached = new WeakMap<
  ModelRunner,
  { parts: Map<string, ModelInstance>; waiting: Map<string, ((i: ModelInstance) => void)[]> }
>();

function registry(runner: ModelRunner) {
  let r = attached.get(runner);
  if (!r) attached.set(runner, (r = { parts: new Map(), waiting: new Map() }));
  return r;
}

/** The device attached for part `id` on this board, if any (sensor bridges feed it). */
export function partDevice(runner: ModelRunner, id: string): object | undefined {
  return attached.get(runner)?.parts.get(id)?.device;
}

/** Runs `fn` with part `id`'s device once it is attached (now, if it already is). */
function withPart(runner: ModelRunner, id: string, fn: (i: ModelInstance) => void): void {
  const r = registry(runner);
  const found = r.parts.get(id);
  if (found) return fn(found);
  r.waiting.set(id, [...(r.waiting.get(id) ?? []), fn]);
}

/** Volts a board can put on a pin when HIGH (sketch output or supply). */
const BOARD_VOLTS = 5;

/**
 * A motor terminal: a supply or GND, a board pin the sketch drives, or a driver's output pin
 * ("hb1:OUT1"). `changed` is called whenever its voltage may have changed.
 */
function terminal(
  runner: ModelRunner,
  b: ModelBinding,
  name: string,
  changed: () => void,
): Terminal {
  const p = b.pins[name];
  if (p === "high") return () => BOARD_VOLTS;
  if (p === "low") return () => 0;
  const pin = boardPin(b, name);
  if (pin) {
    runner.onArduinoPin((q) => q === pin && changed());
    return () => (runner.isOutput(pin) ? (runner.readPin(pin) ? BOARD_VOLTS : 0) : undefined);
  }
  const at = p?.indexOf(":") ?? -1;
  if (!p || at < 0) return () => undefined;
  let out: ModelInstance["outputs"];
  withPart(runner, p.slice(0, at), (i) => {
    out = i.outputs;
    out?.onChange(changed);
    changed();
  });
  return () => out?.volts(p.slice(at + 1));
}

/** `deg` turned on by `by` degrees, kept within 0–360. */
const turn = (deg: number, by: number) => (((deg + by) % 360) + 360) % 360;

/** Outputs OUT1–OUT4 of an L293D or L298N: HIGH is the motor supply, off while disabled. */
function bridgeOutputs(chip: L293d): ModelInstance["outputs"] {
  return driverOutputs(
    () => chip.outputs(),
    ["OUT1", "OUT2", "OUT3", "OUT4"],
    (fn) => chip.onChange(fn),
  );
}

/** Driver output pins by name, in the order `outputs()` lists them. */
function driverOutputs(
  outputs: () => DriverOutput[],
  names: string[],
  onChange: (fn: () => void) => void,
): ModelInstance["outputs"] {
  return {
    volts: (pin) => {
      const i = names.indexOf(pin);
      const y = i < 0 ? undefined : outputs()[i];
      return y === undefined || y === "z" ? undefined : y * BOARD_VOLTS;
    },
    onChange,
  };
}

/** A dual H-bridge's two motors for the world: "A" (OUT1/OUT2) and "B" (OUT3/OUT4). */
function motorChannels(chip: { meter(m: number): () => number }): Record<string, () => number> {
  return { A: chip.meter(0), B: chip.meter(1) };
}

/** Servo.h's mapping of 544–2400 µs to 0–180°, for the canvas drawing. */
const servoLibAngle = (us: number) => Math.round(clamp(((us - 544) / (2400 - 544)) * 180, 0, 180));

/** Every part attached on `runner` so far, by part id (the 3D world's actuator bridge reads them). */
export function attachedParts(runner: ModelRunner): ReadonlyMap<string, ModelInstance> {
  return registry(runner).parts;
}

/** Attach the model a part definition names, or undefined if sim-core has none by that name. */
export function attachModel(
  runner: ModelRunner,
  model: string,
  binding: ModelBinding,
): ModelInstance | undefined {
  const factory = DEVICE_MODELS[model];
  if (!factory) return undefined;
  current = runner;
  let instance: ModelInstance;
  try {
    instance = factory(runner, binding);
  } finally {
    current = undefined;
  }
  if (binding.part) {
    const r = registry(runner);
    r.parts.set(binding.part, instance);
    for (const fn of r.waiting.get(binding.part) ?? []) fn(instance);
    r.waiting.delete(binding.part);
  }
  return instance;
}
