import { AvrRunner } from "../avr/AvrRunner";
import { Attiny85Runner } from "../avr/attiny85";
import { AVR_BOARDS } from "../avr/boards";
import { loadHex } from "../avr/hex";
import type { I2CDevice } from "../avr/i2c";
import { PicoRunner, type Rp2040Board } from "../rp2040/PicoRunner";

/**
 * Boards the in-browser simulator runs, by sim-core id, with the compiler board (FQBN) and the
 * firmware format each needs. ESP32 boards run in the esp32-sim service instead (Esp32Client).
 */
export const SIM_BOARDS = {
  uno: { fqbn: AVR_BOARDS.uno.fqbn, firmware: "hex" },
  nano: { fqbn: AVR_BOARDS.nano.fqbn, firmware: "hex" },
  mega: { fqbn: AVR_BOARDS.mega.fqbn, firmware: "hex" },
  promini: { fqbn: AVR_BOARDS.promini.fqbn, firmware: "hex" },
  leonardo: { fqbn: AVR_BOARDS.leonardo.fqbn, firmware: "hex" },
  micro: { fqbn: AVR_BOARDS.micro.fqbn, firmware: "hex" },
  attiny85: { fqbn: "ATTinyCore:avr:attinyx5:chip=85,clock=16pll", firmware: "hex" },
  pico: { fqbn: "rp2040:rp2040:rpipico", firmware: "bin" },
  picow: { fqbn: "rp2040:rp2040:rpipicow", firmware: "bin" },
  nanoconnect: { fqbn: "rp2040:rp2040:arduino_nano_connect", firmware: "bin" },
} as const;
export type SimBoard = keyof typeof SIM_BOARDS;

/** What the worker needs from any runner. Pin names are the runner's own ("D13", "GP25", "PB1"). */
export interface Runner {
  readonly millis: number;
  runFor(ms: number): void;
  onPin(fn: (pin: string, high: boolean) => void): void;
  onSerial(fn: (text: string) => void): void;
  pinModes(): { outputs: string[]; pullups: string[] };
  setPin(pin: string, high: boolean): void;
  releasePin(pin: string): void;
  setAnalog(pin: string, volts: number): void;
  writeSerial(text: string): void;
  /** AVR boards with a TWI bus only (the virtual network module). */
  addI2CDevice?(address: number, device: I2CDevice): void;
}

/** ATTinyCore's Serial runs at whatever Serial.begin asks; 9600 is what its examples use. */
const TINY_BAUD = 9600;

const base64Bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** A runner for `board` loaded with `firmware`: Intel HEX for AVR, base64 flash image for RP2040. */
export function createRunner(board: SimBoard, firmware: string): Runner {
  if (board === "attiny85") {
    const r = new Attiny85Runner(firmware);
    return {
      get millis() {
        return r.millis;
      },
      runFor: (ms) => r.runFor(ms),
      onPin: (fn) => r.onPin(fn),
      onSerial: (fn) => r.onSerial(fn, TINY_BAUD),
      pinModes: () => r.pinModes(),
      setPin: (pin, high) => r.setPin(pin as never, high),
      releasePin: (pin) => r.releasePin(pin as never),
      setAnalog: (pin, volts) => r.setAnalog(pin as never, volts),
      writeSerial: (text) => r.writeSerial(text, TINY_BAUD),
    };
  }
  if (SIM_BOARDS[board].firmware === "bin") {
    const r = new PicoRunner(base64Bytes(firmware), board as Rp2040Board);
    return {
      get millis() {
        return r.millis;
      },
      runFor: (ms) => r.runFor(ms),
      onPin: (fn) => r.onPin(fn),
      onSerial: (fn) => r.onSerial(fn),
      pinModes: () => r.pinModes(),
      setPin: (pin, high) => r.setPin(pin as never, high),
      releasePin: (pin) => r.releasePin(pin as never),
      setAnalog: (pin, volts) => r.setAnalog(pin as never, volts),
      writeSerial: (text) => r.writeSerial(text),
    };
  }
  const avr = AVR_BOARDS[board as keyof typeof AVR_BOARDS];
  const r = new AvrRunner<string>(loadHex(firmware, avr.flashBytes), avr);
  return {
    get millis() {
      return r.millis;
    },
    runFor: (ms) => r.runFor(ms),
    onPin: (fn) => r.onArduinoPin(fn),
    onSerial: (fn) => r.onSerial(fn),
    pinModes: () => r.pinModes(),
    setPin: (pin, high) => r.setPin(pin, high),
    releasePin: (pin) => r.releasePin(pin),
    setAnalog: (pin, volts) => r.setAnalog(pin, volts),
    writeSerial: (text) => r.writeSerial(text),
    addI2CDevice: (address, device) => r.addI2CDevice(address, device),
  };
}
