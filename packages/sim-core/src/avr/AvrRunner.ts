import {
  ADCMuxInputType,
  PinState,
  AVRADC,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  AVREEPROM,
  CPU,
  EEPROMMemoryBackend,
  avrInstruction,
} from "avr8js";
import { UNO, type AvrBoard, type AvrPinDef, type AvrPortName } from "./boards";
import { I2CBus, type I2CDevice } from "./i2c";
import type { ArduinoPin, PortName } from "./pins";
import { DutyMeter } from "./pwm";
import { Usb32u4 } from "./usb";

export type PinListener = (port: AvrPortName, pin: number, high: boolean) => void;
export type ArduinoPinListener<Pin extends string = ArduinoPin> = (pin: Pin, high: boolean) => void;
export type SerialListener = (text: string) => void;
/** Called for each SPI byte the sketch sends; return the byte the device sends back. */
export interface PinModes<Pin extends string = ArduinoPin> {
  outputs: Pin[];
  pullups: Pin[];
}

export type SPIDevice = (byte: number) => number;

export const CLOCK_HZ = 16_000_000;
const VCC = 5;

/**
 * An AVR Arduino (16 MHz) running a compiled sketch: the Uno by default, or the Nano or Mega
 * when their board config is passed in. Pin names follow the board ("D13", "A0").
 */
export class AvrRunner<Pin extends string = ArduinoPin> {
  readonly cpu: CPU;
  readonly board: AvrBoard<Pin>;
  /** I/O ports by letter. The Uno and Nano have B, C and D; the Mega has A–L (no I). */
  readonly ports: Record<PortName, AVRIOPort> & Partial<Record<AvrPortName, AVRIOPort>>;
  /** USART0, which `Serial` uses. */
  readonly usart: AVRUSART;
  /** Every USART: index 1–3 are Serial1–Serial3 on the Mega. */
  readonly usarts: AVRUSART[];
  /** The ATmega32U4's USB port, which is `Serial` on the Leonardo and Micro. */
  readonly usb: Usb32u4 | undefined;
  readonly adc: AVRADC;
  readonly i2c: I2CBus;
  /**
   * The chip's EEPROM (1 KB on the ATmega328P, 4 KB on the Mega), erased (0xFF) at start.
   * Several robots running one sketch read their robot number from byte 0 (T15.27).
   */
  readonly eeprom: EEPROMMemoryBackend;
  private readonly spi: AVRSPI;
  private listeners: PinListener[] = [];
  private portWriteListeners: (() => void)[] = [];
  private serialListeners: SerialListener[][];
  private analog = new Map<number, number | (() => number)>();
  private meters = new Map<string, DutyMeter>();
  private spiDevice: SPIDevice = () => 0xff;
  /** Pins driven from outside (buttons, sensors). Others float. */
  private external = new Map<string, boolean>();

  constructor(
    /** The firmware it was made with (another board of a fleet runs the same, T15.27). */
    readonly program: Uint16Array,
    board: AvrBoard<Pin> = UNO as unknown as AvrBoard<Pin>,
  ) {
    this.board = board;
    if (program.length * 2 > board.flashBytes)
      throw new Error(`Program is larger than the ${board.id} flash`);
    // avr8js needs the full flash size to know the PC width (22 bits on the 256 KB Mega).
    const flash = new Uint16Array(board.flashBytes / 2);
    flash.set(program);
    this.cpu = new CPU(flash, board.sramBytes);
    // Ports first: timers look up their output-compare pins by port when created.
    const ports: Partial<Record<AvrPortName, AVRIOPort>> = {};
    for (const [name, config] of Object.entries(board.ports))
      ports[name as AvrPortName] = new AVRIOPort(this.cpu, config);
    this.ports = ports as AvrRunner["ports"];
    for (const config of board.timers) new AVRTimer(this.cpu, config);

    this.usarts = board.usarts.map((config) => new AVRUSART(this.cpu, config, CLOCK_HZ));
    // Serial port numbers as sketches see them: on USB boards Serial is USB, USARTs start at 1.
    const first = board.usb ? 1 : 0;
    this.serialListeners = Array.from({ length: this.usarts.length + first }, () => []);
    const emit = (port: number, text: string) => {
      for (const fn of this.serialListeners[port]!) fn(text);
    };
    this.usarts.forEach((usart, i) => {
      usart.onByteTransmit = (byte) => emit(i + first, String.fromCharCode(byte));
    });
    this.usart = this.usarts[0]!;
    if (board.usb) {
      this.usb = new Usb32u4(this.cpu, CLOCK_HZ);
      this.usb.onData = (bytes) => emit(0, String.fromCharCode(...bytes));
    }
    for (const [addr, bits] of Object.entries(board.lockBits ?? {}))
      this.cpu.readHooks[Number(addr)] = (a) => (this.cpu.data[a] ?? 0) | bits;

    this.adc = new AVRADC(this.cpu, board.adc);
    if (board.mux5Bit !== undefined) {
      // The sketch reads ADCSRB back, so keep its value and hand avr8js MUX5 at bit 3.
      const at = board.adc.ADCSRB;
      const mask = 1 << board.mux5Bit;
      let written = 0;
      this.cpu.readHooks[at] = () => written;
      this.cpu.writeHooks[at] = (value) => {
        written = value;
        this.cpu.data[at] = (value & ~(mask | 0x08)) | (value & mask ? 0x08 : 0);
        return true;
      };
    }
    this.adc.onADCRead = (input) => {
      const source =
        input.type === ADCMuxInputType.SingleEnded ? (this.analog.get(input.channel) ?? 0) : 0;
      const volts = typeof source === "function" ? source() : source;
      const value = Math.round((volts / VCC) * 1023);
      // A real conversion takes 13 ADC clocks; deliver it after that delay.
      this.cpu.addClockEvent(
        () => this.adc.completeADCRead(Math.min(1023, Math.max(0, value))),
        this.adc.sampleCycles,
      );
    };

    this.i2c = new I2CBus(new AVRTWI(this.cpu, board.twi, CLOCK_HZ));
    // The EEPROM registers sit at the same addresses on the 328P, the 2560 and the 32U4.
    this.eeprom = new EEPROMMemoryBackend(board.id === "mega" ? 4096 : 1024);
    new AVREEPROM(this.cpu, this.eeprom);

    this.spi = new AVRSPI(this.cpu, board.spi, CLOCK_HZ);
    this.spi.onByte = (byte) => {
      const reply = this.spiDevice(byte);
      this.cpu.addClockEvent(() => this.spi.completeTransfer(reply), this.spi.transferCycles);
    };

    for (const [name, port] of Object.entries(ports) as [AvrPortName, AVRIOPort][]) {
      port.addListener((value, old) => {
        this.applyPullUps(name);
        for (const fn of this.portWriteListeners) fn();
        for (let bit = 0; bit < 8; bit++) {
          const mask = 1 << bit;
          if ((value & mask) === (old & mask)) continue;
          const high = (value & mask) !== 0;
          this.meters.get(`${name}${bit}`)?.edge(high, this.cpu.cycles);
          for (const fn of this.listeners) fn(name, bit, high);
        }
      });
    }
  }

  /** Simulated time in milliseconds since reset. */
  get millis(): number {
    return (this.cpu.cycles / CLOCK_HZ) * 1000;
  }

  onPinChange(fn: PinListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /**
   * Called after every write to a port's PORT or DDR register that changes the pins, including
   * pinMode() changes that leave the level alone (a keypad scan, a DHT22 start pulse).
   */
  onPortWrite(fn: () => void): () => void {
    this.portWriteListeners.push(fn);
    return () => {
      this.portWriteListeners = this.portWriteListeners.filter((l) => l !== fn);
    };
  }

  /** Whether the board has a pin by this name ("D13", "A0"). */
  hasPin(pin: string): pin is Pin {
    return Object.hasOwn(this.board.pins, pin);
  }

  /** ADC channel of a pin, or undefined for digital-only pins. */
  adcChannel(pin: Pin): number | undefined {
    return (this.board.pins[pin] as AvrPinDef | undefined)?.adc;
  }

  /** Like onPinChange, but reports the board's Arduino pin names (D0–D13, A0–A5 on the Uno). */
  onArduinoPin(fn: ArduinoPinListener<Pin>): () => void {
    const byBit = new Map<string, Pin>();
    for (const [name, def] of Object.entries(this.board.pins) as [Pin, AvrPinDef][])
      if (def.port) byBit.set(`${def.port}${def.bit}`, name);
    return this.onPinChange((port, bit, high) => {
      const pin = byBit.get(`${port}${bit}`);
      if (pin) fn(pin, high);
    });
  }

  private portBit(pin: Pin): { port: AvrPortName; bit: number } {
    const def = this.board.pins[pin] as AvrPinDef | undefined;
    if (!def) throw new Error(`Unknown Arduino pin: ${pin}`);
    if (!def.port || def.bit === undefined) throw new Error(`${pin} is an analog-only pin`);
    return { port: def.port, bit: def.bit };
  }

  // Nano A6/A7 have no digital input buffer, so a level wired to them only matters to analogRead.
  private analogOnly(pin: Pin): boolean {
    const def = this.board.pins[pin] as AvrPinDef | undefined;
    return def !== undefined && def.port === undefined;
  }

  private port(name: AvrPortName): AVRIOPort {
    return this.ports[name]!;
  }

  /** Output level of a pin as last driven by the sketch. */
  readPin(pin: Pin): boolean {
    const { port, bit } = this.portBit(pin);
    return ((this.cpu.data[this.port(port).portConfig.PORT] ?? 0) & (1 << bit)) !== 0;
  }

  /** True if the sketch set the pin as an OUTPUT. */
  isOutput(pin: Pin): boolean {
    const { port, bit } = this.portBit(pin);
    return ((this.cpu.data[this.port(port).portConfig.DDR] ?? 0) & (1 << bit)) !== 0;
  }

  /** Pins the sketch set as OUTPUT, and inputs with the internal pull-up on. */
  pinModes(): PinModes<Pin> {
    const modes: PinModes<Pin> = { outputs: [], pullups: [] };
    for (const [pin, def] of Object.entries(this.board.pins) as [Pin, AvrPinDef][]) {
      if (!def.port || def.bit === undefined) continue;
      const state = this.port(def.port).pinState(def.bit);
      if (state === PinState.High || state === PinState.Low) modes.outputs.push(pin);
      else if (state === PinState.InputPullUp) modes.pullups.push(pin);
    }
    return modes;
  }

  /** Drive an input pin from outside, e.g. a button. Ignored while the sketch drives it. */
  setPin(pin: Pin, high: boolean): void {
    if (this.analogOnly(pin)) return;
    const { port, bit } = this.portBit(pin);
    this.external.set(`${port}${bit}`, high);
    this.port(port).setPin(bit, high);
  }

  /** Stop driving a pin from outside; it floats again (high if its pull-up is on). */
  releasePin(pin: Pin): void {
    if (this.analogOnly(pin)) return;
    const { port, bit } = this.portBit(pin);
    this.external.delete(`${port}${bit}`);
    this.applyPullUps(port);
  }

  // avr8js reads input pins only from setPin, so a floating INPUT_PULLUP pin would read LOW.
  // On real hardware the internal pull-up makes it read HIGH.
  private applyPullUps(name: AvrPortName): void {
    const port = this.port(name);
    for (let bit = 0; bit < 8; bit++) {
      if (this.external.has(`${name}${bit}`)) continue;
      port.setPin(bit, port.pinState(bit) === PinState.InputPullUp);
    }
  }

  /**
   * Voltage (0–5 V) seen by analogRead on an analog pin (A0–A5 on the Uno). A function is
   * sampled at each conversion.
   */
  setAnalog(pin: Pin, volts: number | (() => number)): void {
    const channel = (this.board.pins[pin] as AvrPinDef | undefined)?.adc;
    if (channel === undefined) throw new Error(`${pin} is not an analog pin`);
    this.analog.set(channel, volts);
  }

  /** Listen to Serial (USB on the Leonardo and Micro), or Serial1–Serial3 with `port` 1–3. */
  onSerial(fn: SerialListener, port = 0): () => void {
    const list = this.serialListeners[port];
    if (!list) throw new Error(`The ${this.board.id} has no Serial${port || ""}`);
    list.push(fn);
    return () => {
      this.serialListeners[port] = this.serialListeners[port]!.filter((l) => l !== fn);
    };
  }

  /**
   * Queue text (UTF-8) or raw bytes for the sketch to read with Serial.read() (or
   * Serial1–Serial3).
   */
  writeSerial(text: string | ArrayLike<number>, port = 0): void {
    const bytes = typeof text === "string" ? [...new TextEncoder().encode(text)] : Array.from(text);
    if (this.usb && port === 0) return this.usb.write(bytes);
    const usart = this.usarts[port - (this.usb ? 1 : 0)];
    if (!usart) throw new Error(`The ${this.board.id} has no Serial${port || ""}`);
    // One byte per character time at the configured baud rate, like a real UART.
    const cyclesPerByte = Math.ceil((CLOCK_HZ / usart.baudRate) * 10);
    const next = () => {
      const byte = bytes.shift();
      if (byte === undefined) return;
      usart.writeByte(byte);
      this.cpu.addClockEvent(next, cyclesPerByte);
    };
    next();
  }

  /** Start measuring the duty cycle of a pin; read it with getDuty. */
  measureDuty(pin: Pin): void {
    const { port, bit } = this.portBit(pin);
    const meter = new DutyMeter(this.cpu.cycles);
    // The real pin level: a PWM pin is driven by its timer, not by the PORT register.
    meter.edge(this.port(port).pinState(bit) === PinState.High, this.cpu.cycles);
    meter.reset(this.cpu.cycles);
    this.meters.set(`${port}${bit}`, meter);
  }

  /** Duty cycle (0–1) of a measured pin since measureDuty or the last resetDuty. */
  getDuty(pin: Pin): number {
    const { port, bit } = this.portBit(pin);
    const meter = this.meters.get(`${port}${bit}`);
    if (!meter) throw new Error(`Call measureDuty("${pin}") first`);
    return meter.duty(this.cpu.cycles);
  }

  resetDuty(pin: Pin): void {
    const { port, bit } = this.portBit(pin);
    this.meters.get(`${port}${bit}`)?.reset(this.cpu.cycles);
  }

  addI2CDevice(address: number, device: I2CDevice): void {
    this.i2c.add(address, device);
  }

  setSPIDevice(device: SPIDevice): void {
    this.spiDevice = device;
  }

  /** Execute for the given simulated time. */
  runFor(ms: number): void {
    const end = this.cpu.cycles + Math.round((ms / 1000) * CLOCK_HZ);
    // Locals: this loop runs 16 million times per simulated second, and an imported name is a
    // getter call each time under Vitest.
    const cpu = this.cpu;
    const step = avrInstruction;
    while (cpu.cycles < end) {
      step(cpu);
      cpu.tick();
    }
  }
}
