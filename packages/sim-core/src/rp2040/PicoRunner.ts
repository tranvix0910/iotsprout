import { ConsoleLogger, GPIOPinState, LogLevel, Simulator, USBCDC, type RP2040 } from "rp2040js";
import { DutyMeter } from "../avr/pwm";
import { FLASH_BASE, buildBootRom } from "./bootrom";
import { clockPio } from "./pioClock";

/** Pico GPIO names as printed on the board: GP0–GP28 (GP23–GP25 drive the power chip and LED). */
export type PicoPin = `GP${number}`;
export type PicoPinListener = (pin: PicoPin, high: boolean) => void;
/** "usb" is `Serial` in Arduino-Pico; "uart0"/"uart1" are `Serial1`/`Serial2`. */
export type PicoSerialPort = "usb" | "uart0" | "uart1";

export const PICO_PINS: readonly PicoPin[] = Array.from(
  { length: 29 },
  (_, i) => `GP${i}` as const,
);
const VCC = 3.3;
const PICO_FLASH_BYTES = 2 * 1024 * 1024;
const CYCLE_NANOS = 1e9 / 125e6;

function gpioIndex(pin: PicoPin): number {
  const n = Number(pin.slice(2));
  if (!/^GP\d+$/.test(pin) || n > 28) throw new Error(`Unknown Pico pin: ${pin}`);
  return n;
}

/**
 * RP2040 boards. On the Pico and Pico W, GP29 reads VSYS / 3 (about 1.67 V from USB). The Pico W
 * core reads it at boot to tell the boards apart: a reading near 0 means "Pico W". The simulator
 * has no CYW43 WiFi chip, so it reports VSYS like a Pico; the core then drives LED_BUILTIN on GP25
 * instead of the radio's GPIO. On the Nano RP2040 Connect GP29 is the A3 header pin.
 */
export const RP2040_BOARDS = {
  pico: { fqbn: "rp2040:rp2040:rpipico", vsysOnGp29: true },
  picow: { fqbn: "rp2040:rp2040:rpipicow", vsysOnGp29: true },
  nanoconnect: { fqbn: "rp2040:rp2040:arduino_nano_connect", vsysOnGp29: false },
} as const;
export type Rp2040Board = keyof typeof RP2040_BOARDS;

/**
 * A Raspberry Pi Pico (RP2040) running an Arduino-Pico sketch, given the raw flash image
 * (`sketch.ino.bin`) the compiler returns. Only core 0 runs; rp2040js does not emulate core 1.
 */
export class PicoRunner {
  readonly chip: RP2040;
  private readonly clock: Simulator["clock"];
  private readonly cdc: USBCDC;
  private listeners: PicoPinListener[] = [];
  private serial: Record<PicoSerialPort, ((text: string) => void)[]> = {
    usb: [],
    uart0: [],
    uart1: [],
  };
  private external = new Map<number, boolean>();
  private meters = new Map<number, DutyMeter>();
  private decoder = new TextDecoder();
  /** Set when the sketch stops for good (panic, breakpoint or reboot to USB boot). */
  halted = false;

  constructor(flashImage: Uint8Array, board: Rp2040Board = "pico") {
    // Simulator only owns the clock here; runFor drives the CPU, never Simulator.execute.
    const sim = new Simulator();
    this.clock = sim.clock;
    const chip = sim.rp2040;
    this.chip = chip;
    // Unimplemented-register warnings are expected; only real errors are worth reporting.
    chip.logger = new ConsoleLogger(LogLevel.Error, true);
    clockPio(chip);
    const rom = buildBootRom(() => (this.halted = true));
    chip.loadBootrom(rom.image);
    if (flashImage.length > PICO_FLASH_BYTES) throw new Error("Firmware exceeds 2 MB flash");
    chip.flash.set(flashImage);
    if (RP2040_BOARDS[board].vsysOnGp29)
      chip.adc.channelValues[3] = Math.round((5 / 3 / VCC) * 4095);
    chip.onBreak = () => {
      // bkpt is 2 bytes and PC already points past it.
      if (!rom.call(chip.core.PC - 2, chip)) this.halted = true;
    };

    // The real boot ROM runs boot2 to set up XIP flash, then starts the image's vector table at
    // flash + 0x100. Flash is directly readable here, so jump straight to it.
    const vectors = FLASH_BASE + 0x100;
    chip.core.VTOR = vectors;
    chip.core.SP = chip.readUint32(vectors);
    chip.core.PC = chip.readUint32(vectors + 4) & ~1;

    this.cdc = new USBCDC(chip.usbCtrl);
    this.cdc.onSerialData = (bytes) => this.emit("usb", this.decoder.decode(bytes));
    chip.uart.forEach((uart, i) => {
      uart.onByte = (byte) => this.emit(i ? "uart1" : "uart0", String.fromCharCode(byte));
    });

    chip.gpio.forEach((gpio, index) => {
      if (index > 28) return;
      gpio.addListener((state, old) => {
        this.applyPull(index);
        const high = state === GPIOPinState.High;
        if (high === (old === GPIOPinState.High)) return;
        this.meters.get(index)?.edge(high, this.clock.nanos);
        for (const fn of this.listeners) fn(`GP${index}`, high);
      });
    });
  }

  /** Simulated time in milliseconds since reset. */
  get millis(): number {
    return this.clock.nanos / 1e6;
  }

  onPin(fn: PicoPinListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /** True while the sketch drives the pin HIGH. */
  readPin(pin: PicoPin): boolean {
    return this.chip.gpio[gpioIndex(pin)]!.value === GPIOPinState.High;
  }

  /** True if the sketch set the pin as an output. */
  isOutput(pin: PicoPin): boolean {
    const v = this.chip.gpio[gpioIndex(pin)]!.value;
    return v === GPIOPinState.High || v === GPIOPinState.Low;
  }

  /** Pins the sketch set as outputs, and inputs with the pull-up on. */
  pinModes(): { outputs: PicoPin[]; pullups: PicoPin[] } {
    const modes = { outputs: [] as PicoPin[], pullups: [] as PicoPin[] };
    this.chip.gpio.forEach((gpio, i) => {
      if (i > 28) return;
      const v = gpio.value;
      if (v === GPIOPinState.High || v === GPIOPinState.Low) modes.outputs.push(`GP${i}`);
      else if (v === GPIOPinState.InputPullUp) modes.pullups.push(`GP${i}`);
    });
    return modes;
  }

  /** Drive an input pin from outside, e.g. a button. */
  setPin(pin: PicoPin, high: boolean): void {
    const i = gpioIndex(pin);
    this.external.set(i, high);
    this.chip.gpio[i]!.setInputValue(high);
  }

  /** Stop driving a pin from outside; it reads its pull-up/pull-down level again. */
  releasePin(pin: PicoPin): void {
    const i = gpioIndex(pin);
    this.external.delete(i);
    this.applyPull(i);
  }

  // rp2040js reads input pins only from setInputValue, so model the pad pull resistors here.
  private applyPull(i: number): void {
    if (this.external.has(i)) return;
    const gpio = this.chip.gpio[i]!;
    const v = gpio.value;
    if (v === GPIOPinState.InputPullUp) gpio.setInputValue(true);
    else if (v === GPIOPinState.InputPullDown) gpio.setInputValue(false);
  }

  /** Voltage (0–3.3 V) seen by analogRead on GP26–GP29 (A0–A3). */
  setAnalog(pin: PicoPin, volts: number): void {
    const channel = gpioIndex(pin) - 26;
    if (channel < 0 || channel > 3) throw new Error(`${pin} is not an analog pin`);
    const raw = Math.round((Math.min(VCC, Math.max(0, volts)) / VCC) * 4095);
    this.chip.adc.channelValues[channel] = raw;
  }

  onSerial(fn: (text: string) => void, port: PicoSerialPort = "usb"): () => void {
    this.serial[port].push(fn);
    return () => {
      this.serial[port] = this.serial[port].filter((l) => l !== fn);
    };
  }

  /** Queue text for the sketch to read with Serial.read() (or Serial1/Serial2). */
  writeSerial(text: string | ArrayLike<number>, port: PicoSerialPort = "usb"): void {
    const bytes = typeof text === "string" ? new TextEncoder().encode(text) : Array.from(text);
    if (port === "usb") for (const b of bytes) this.cdc.sendSerialByte(b);
    else for (const b of bytes) this.chip.uart[port === "uart0" ? 0 : 1]!.feedByte(b);
  }

  private emit(port: PicoSerialPort, text: string): void {
    for (const fn of this.serial[port]) fn(text);
  }

  /** Start measuring the duty cycle of a pin; read it with getDuty. */
  measureDuty(pin: PicoPin): void {
    const i = gpioIndex(pin);
    const meter = new DutyMeter(this.clock.nanos);
    meter.edge(this.readPin(pin), this.clock.nanos);
    meter.reset(this.clock.nanos);
    this.meters.set(i, meter);
  }

  getDuty(pin: PicoPin): number {
    const meter = this.meters.get(gpioIndex(pin));
    if (!meter) throw new Error(`Call measureDuty("${pin}") first`);
    return meter.duty(this.clock.nanos);
  }

  resetDuty(pin: PicoPin): void {
    this.meters.get(gpioIndex(pin))?.reset(this.clock.nanos);
  }

  /** Execute for the given simulated time. Sleeping (WFI/WFE) skips ahead to the next timer. */
  runFor(ms: number): void {
    const { chip, clock } = this;
    const end = clock.nanos + ms * 1e6;
    while (clock.nanos < end && !this.halted) {
      if (chip.core.waiting) {
        const next = clock.nanosToNextAlarm;
        clock.tick(next > 0 ? Math.min(next, end - clock.nanos) : end - clock.nanos);
      } else {
        clock.tick(chip.core.executeInstruction() * CYCLE_NANOS);
      }
    }
  }
}
