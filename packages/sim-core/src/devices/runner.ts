import type { SPIDevice } from "../avr/AvrRunner";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";

/**
 * What a device model needs from the board it is wired to. AvrRunner is one; the RP2040 and
 * ATtiny85 boards get adapters (runtime/modelRunners.ts). Pins use the circuit's simulator names
 * ("D2", "A0"). Time is counted in cycles of a 16 MHz clock (CLOCK_HZ) on every board, so the
 * models' timings are the same everywhere.
 */
export interface ModelRunner {
  readonly cpu: {
    readonly cycles: number;
    addClockEvent(callback: () => void, cycles: number): unknown;
    updateClockEvent(callback: () => void, cycles: number): boolean;
    clearClockEvent(callback: () => void): boolean;
  };
  readonly millis: number;
  /** `id` names the board; `buses` are the pins of its hardware I2C and SPI ("" if it has none). */
  readonly board: {
    readonly id: string;
    readonly buses: { sda: string; scl: string; mosi: string; miso: string; sck: string };
  };
  hasPin(pin: string): boolean;
  adcChannel(pin: ArduinoPin): number | undefined;
  onArduinoPin(fn: (pin: ArduinoPin, high: boolean) => void): () => void;
  /** Called after any change of a pin's level or direction (pinMode), not only level edges. */
  onPortWrite(fn: () => void): () => void;
  /** Level the sketch drives on an output pin. */
  readPin(pin: ArduinoPin): boolean;
  isOutput(pin: ArduinoPin): boolean;
  setPin(pin: ArduinoPin, high: boolean): void;
  releasePin(pin: ArduinoPin): void;
  /** 0–5 V on an analog pin; a function is sampled at each conversion. */
  setAnalog(pin: ArduinoPin, volts: number | (() => number)): void;
  /** Text (UTF-8) or raw bytes into a UART's receive buffer; `port` is the board's Serial n. */
  writeSerial(text: string | ArrayLike<number>, port?: number): void;
  /** What the sketch sends on Serial `port` (0 = Serial), one character per byte. */
  onSerial(fn: (text: string) => void, port?: number): () => void;
  addI2CDevice(address: number, device: I2CDevice): void;
  setSPIDevice(device: SPIDevice): void;
}
