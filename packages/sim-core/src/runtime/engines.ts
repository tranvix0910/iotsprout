import { PinState } from "avr8js";
import { GPIOPinState } from "rp2040js";
import { AvrRunner } from "../avr/AvrRunner";
import { Attiny85Runner, type TinyPin } from "../avr/attiny85";
import { AVR_BOARDS } from "../avr/boards";
import { loadHex } from "../avr/hex";
import type { ModelRunner } from "../devices/runner";
import { PicoRunner, type PicoPin, type Rp2040Board } from "../rp2040/PicoRunner";
import { attinyModelRunner, rp2040ModelRunner } from "./modelRunners";

/**
 * Simulator engines the worker can run, by the board's `engine` in the circuit package.
 * "rp2040" is the Raspberry Pi Pico; "picow" and "nanoconnect" are the same chip with the Pico W
 * and Nano RP2040 Connect wiring (see RP2040_BOARDS).
 */
export type SimBoard =
  | "uno"
  | "nano"
  | "mega"
  | "promini"
  | "leonardo"
  | "micro"
  | "rp2040"
  | "picow"
  | "nanoconnect"
  | "attiny85";
export const SIM_BOARDS: readonly SimBoard[] = [
  "uno",
  "nano",
  "mega",
  "promini",
  "leonardo",
  "micro",
  "rp2040",
  "picow",
  "nanoconnect",
  "attiny85",
];

const RP2040_ENGINES: Partial<Record<SimBoard, Rp2040Board>> = {
  rp2040: "pico",
  picow: "picow",
  nanoconnect: "nanoconnect",
};

/** ATTinyCore's Serial is a software UART at the rate Serial.begin asks; 9600 is its default. */
const TINY_BAUD = 9600;

/** Compiled firmware: Intel HEX for the AVR boards, a base64 flash image for the RP2040. */
export interface Firmware {
  hex?: string;
  bin?: string;
}

/**
 * One running board behind a common API. Pins use the circuit's simulator names: "D13", "A0".
 * On the RP2040 "Dn" is GPIO n and "A0"–"A3" are GPIO 26–29; on the ATtiny85 "Dn" is PBn.
 */
export interface Engine {
  readonly millis: number;
  runFor(ms: number): void;
  onPin(fn: (pin: string, high: boolean) => void): void;
  onSerial(fn: (text: string) => void): void;
  writeSerial(text: string): void;
  setPin(pin: string, high: boolean): void;
  releasePin(pin: string): void;
  setAnalog(pin: string, volts: number): void;
  pinModes(): { outputs: string[]; pullups: string[] };
  /** The AVR runner (the network module's I2C bus); undefined on the RP2040 and ATtiny85. */
  readonly avr?: AvrRunner<string>;
  /** What device models attach to (devices/runner.ts). */
  readonly models: ModelRunner;
}

export function createEngine(board: SimBoard, firmware: Firmware): Engine {
  const rp2040 = RP2040_ENGINES[board];
  if (rp2040) {
    if (!firmware.bin) throw new Error("The RP2040 needs a flash image (bin)");
    return picoEngine(new PicoRunner(decodeBase64(firmware.bin), rp2040), rp2040);
  }
  if (!firmware.hex) throw new Error("This board needs Intel HEX firmware");
  if (board === "attiny85") return tinyEngine(new Attiny85Runner(firmware.hex));
  const config = Object.hasOwn(AVR_BOARDS, board)
    ? AVR_BOARDS[board as keyof typeof AVR_BOARDS]
    : undefined;
  if (!config) throw new Error(`Unknown board "${String(board)}"`);
  return avrEngine(
    new AvrRunner<string>(loadHex(firmware.hex, config.flashBytes), config as never),
  );
}

function avrEngine(runner: AvrRunner<string>): Engine {
  // Pins the page names that this board lacks (a stale message) are ignored, not thrown.
  const known = (pin: string) => runner.hasPin(pin);
  return {
    avr: runner,
    // Device models take Uno pin names in their types; the runner checks the board's own.
    models: runner as unknown as ModelRunner,
    get millis() {
      return runner.millis;
    },
    runFor: (ms) => runner.runFor(ms),
    onPin: (fn) => void runner.onArduinoPin(fn),
    onSerial: (fn) => void runner.onSerial(fn),
    writeSerial: (text) => runner.writeSerial(text),
    setPin: (pin, high) => known(pin) && runner.setPin(pin, high),
    releasePin: (pin) => known(pin) && runner.releasePin(pin),
    setAnalog: (pin, volts) => {
      if (known(pin) && runner.adcChannel(pin) !== undefined) runner.setAnalog(pin, volts);
    },
    pinModes: () => runner.pinModes(),
  };
}

const PICO_ANALOG = 26;
/** "D25" → GP25, "A0" → GP26; undefined for names the RP2040 does not have. */
function picoPin(pin: string): PicoPin | undefined {
  const m = /^([DA])(\d+)$/.exec(pin);
  if (!m) return undefined;
  const n = Number(m[2]) + (m[1] === "A" ? PICO_ANALOG : 0);
  return (m[1] === "A" ? n <= 29 : n < PICO_ANALOG) ? (`GP${n}` as PicoPin) : undefined;
}
const picoName = (gp: number) => (gp >= PICO_ANALOG ? `A${gp - PICO_ANALOG}` : `D${gp}`);

function picoEngine(runner: PicoRunner, board: Rp2040Board): Engine {
  return {
    models: rp2040ModelRunner(runner, board, picoPin, picoName),
    get millis() {
      return runner.millis;
    },
    runFor: (ms) => runner.runFor(ms),
    onPin: (fn) => void runner.onPin((pin, high) => fn(picoName(Number(pin.slice(2))), high)),
    onSerial: (fn) => void runner.onSerial(fn),
    writeSerial: (text) => runner.writeSerial(text),
    setPin: (pin, high) => {
      const gp = picoPin(pin);
      if (gp) runner.setPin(gp, high);
    },
    releasePin: (pin) => {
      const gp = picoPin(pin);
      if (gp) runner.releasePin(gp);
    },
    // The circuit resolves dividers against a 5 V supply; the RP2040 runs at 3.3 V, so a
    // divider across its supply reads the same fraction of full scale.
    setAnalog: (pin, volts) => {
      const gp = picoPin(pin);
      if (gp && pin.startsWith("A")) runner.setAnalog(gp, (volts * 3.3) / 5);
    },
    pinModes: () => {
      const modes = { outputs: [] as string[], pullups: [] as string[] };
      runner.chip.gpio.forEach((gpio, i) => {
        if (i > 29) return;
        const v = gpio.value;
        if (v === GPIOPinState.High || v === GPIOPinState.Low) modes.outputs.push(picoName(i));
        else if (v === GPIOPinState.InputPullUp) modes.pullups.push(picoName(i));
      });
      return modes;
    },
  };
}

function tinyEngine(runner: Attiny85Runner): Engine {
  const pb = (pin: string) => (/^D[0-5]$/.test(pin) ? (`PB${pin[1]}` as TinyPin) : undefined);
  return {
    models: attinyModelRunner(runner),
    get millis() {
      return runner.millis;
    },
    runFor: (ms) => runner.runFor(ms),
    onPin: (fn) => void runner.onPin((pin, high) => fn(`D${pin[2]}`, high)),
    // ATTinyCore's Serial: a software UART, TX on PB0 and RX on PB1.
    onSerial: (fn) => void runner.onSerial(fn, TINY_BAUD),
    writeSerial: (text) => runner.writeSerial(text, TINY_BAUD),
    setPin: (pin, high) => {
      const p = pb(pin);
      if (p) runner.setPin(p, high);
    },
    releasePin: (pin) => {
      const p = pb(pin);
      if (p) runner.releasePin(p);
    },
    setAnalog: (pin, volts) => {
      const p = pb(pin);
      // PB0 and PB1 have no ADC channel.
      if (p && p !== "PB0" && p !== "PB1") runner.setAnalog(p, volts);
    },
    pinModes: () => {
      const modes = { outputs: [] as string[], pullups: [] as string[] };
      for (let bit = 0; bit < 6; bit++) {
        const state = runner.port.pinState(bit);
        if (state === PinState.High || state === PinState.Low) modes.outputs.push(`D${bit}`);
        else if (state === PinState.InputPullUp) modes.pullups.push(`D${bit}`);
      }
      return modes;
    },
  };
}

function decodeBase64(b64: string): Uint8Array {
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
