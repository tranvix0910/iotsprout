import {
  ADCMuxInputType,
  PinState,
  AVRADC,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  CPU,
  adcConfig,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from "avr8js";
import { I2CBus, type I2CDevice } from "./i2c";
import {
  ARDUINO_PINS,
  type ArduinoPin,
  type PortName,
  adcChannelOf,
  arduinoPinAt,
  pinOf,
} from "./pins";
import { DutyMeter } from "./pwm";

export type PinListener = (port: PortName, pin: number, high: boolean) => void;
export type ArduinoPinListener = (pin: ArduinoPin, high: boolean) => void;
export type SerialListener = (text: string) => void;
/** Called for each SPI byte the sketch sends; return the byte the device sends back. */
export interface PinModes {
  outputs: ArduinoPin[];
  pullups: ArduinoPin[];
}

export type SPIDevice = (byte: number) => number;

export const CLOCK_HZ = 16_000_000;
const VCC = 5;

/** An Arduino Uno (ATmega328P at 16 MHz) running a compiled sketch. */
export class AvrRunner {
  readonly cpu: CPU;
  readonly ports: Record<PortName, AVRIOPort>;
  readonly usart: AVRUSART;
  readonly adc: AVRADC;
  readonly i2c: I2CBus;
  private readonly spi: AVRSPI;
  private listeners: PinListener[] = [];
  private serialListeners: SerialListener[] = [];
  private analog = new Map<number, number | (() => number)>();
  private meters = new Map<string, DutyMeter>();
  private spiDevice: SPIDevice = () => 0xff;
  /** Pins driven from outside (buttons, sensors). Others float. */
  private external = new Map<string, boolean>();

  constructor(program: Uint16Array) {
    this.cpu = new CPU(program);
    new AVRTimer(this.cpu, timer0Config);
    new AVRTimer(this.cpu, timer1Config);
    new AVRTimer(this.cpu, timer2Config);

    this.usart = new AVRUSART(this.cpu, usart0Config, CLOCK_HZ);
    this.usart.onByteTransmit = (byte) => {
      const text = String.fromCharCode(byte);
      for (const fn of this.serialListeners) fn(text);
    };

    this.adc = new AVRADC(this.cpu, adcConfig);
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

    this.i2c = new I2CBus(new AVRTWI(this.cpu, twiConfig, CLOCK_HZ));

    this.spi = new AVRSPI(this.cpu, spiConfig, CLOCK_HZ);
    this.spi.onByte = (byte) => {
      const reply = this.spiDevice(byte);
      this.cpu.addClockEvent(() => this.spi.completeTransfer(reply), this.spi.transferCycles);
    };

    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    for (const name of ["B", "C", "D"] as const) {
      this.ports[name].addListener((value, old) => {
        this.applyPullUps(name);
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

  /** Like onPinChange, but reports Arduino pin names (D0–D13, A0–A5). */
  onArduinoPin(fn: ArduinoPinListener): () => void {
    return this.onPinChange((port, bit, high) => {
      const pin = arduinoPinAt(port, bit);
      if (pin) fn(pin, high);
    });
  }

  /** Output level of a pin as last driven by the sketch. */
  readPin(pin: ArduinoPin): boolean {
    const { port, bit } = pinOf(pin);
    return ((this.cpu.data[this.ports[port].portConfig.PORT] ?? 0) & (1 << bit)) !== 0;
  }

  /** Pins the sketch set as OUTPUT, and inputs with the internal pull-up on. */
  pinModes(): PinModes {
    const modes: PinModes = { outputs: [], pullups: [] };
    for (const pin of ARDUINO_PINS) {
      const { port, bit } = pinOf(pin);
      const state = this.ports[port].pinState(bit);
      if (state === PinState.High || state === PinState.Low) modes.outputs.push(pin);
      else if (state === PinState.InputPullUp) modes.pullups.push(pin);
    }
    return modes;
  }

  /** Drive an input pin from outside, e.g. a button. Ignored while the sketch drives it. */
  setPin(pin: ArduinoPin, high: boolean): void {
    const { port, bit } = pinOf(pin);
    this.external.set(`${port}${bit}`, high);
    this.ports[port].setPin(bit, high);
  }

  /** Stop driving a pin from outside; it floats again (high if its pull-up is on). */
  releasePin(pin: ArduinoPin): void {
    const { port, bit } = pinOf(pin);
    this.external.delete(`${port}${bit}`);
    this.applyPullUps(port);
  }

  // avr8js reads input pins only from setPin, so a floating INPUT_PULLUP pin would read LOW.
  // On real hardware the internal pull-up makes it read HIGH.
  private applyPullUps(port: PortName): void {
    for (let bit = 0; bit < 8; bit++) {
      if (this.external.has(`${port}${bit}`)) continue;
      this.ports[port].setPin(bit, this.ports[port].pinState(bit) === PinState.InputPullUp);
    }
  }

  /** Voltage (0–5 V) seen by analogRead on A0–A5. A function is sampled at each conversion. */
  setAnalog(pin: ArduinoPin, volts: number | (() => number)): void {
    const channel = adcChannelOf(pin);
    if (channel === undefined) throw new Error(`${pin} is not an analog pin`);
    this.analog.set(channel, volts);
  }

  onSerial(fn: SerialListener): () => void {
    this.serialListeners.push(fn);
    return () => {
      this.serialListeners = this.serialListeners.filter((l) => l !== fn);
    };
  }

  /** Queue text for the sketch to read with Serial.read(). */
  writeSerial(text: string): void {
    const bytes = [...new TextEncoder().encode(text)];
    // One byte per character time at the configured baud rate, like a real UART.
    const cyclesPerByte = Math.ceil((CLOCK_HZ / this.usart.baudRate) * 10);
    const next = () => {
      const byte = bytes.shift();
      if (byte === undefined) return;
      this.usart.writeByte(byte);
      this.cpu.addClockEvent(next, cyclesPerByte);
    };
    next();
  }

  /** Start measuring the duty cycle of a pin; read it with getDuty. */
  measureDuty(pin: ArduinoPin): void {
    const { port, bit } = pinOf(pin);
    const meter = new DutyMeter(this.cpu.cycles);
    meter.edge(this.readPin(pin), this.cpu.cycles);
    meter.reset(this.cpu.cycles);
    this.meters.set(`${port}${bit}`, meter);
  }

  /** Duty cycle (0–1) of a measured pin since measureDuty or the last resetDuty. */
  getDuty(pin: ArduinoPin): number {
    const { port, bit } = pinOf(pin);
    const meter = this.meters.get(`${port}${bit}`);
    if (!meter) throw new Error(`Call measureDuty("${pin}") first`);
    return meter.duty(this.cpu.cycles);
  }

  resetDuty(pin: ArduinoPin): void {
    const { port, bit } = pinOf(pin);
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
    while (this.cpu.cycles < end) {
      avrInstruction(this.cpu);
      this.cpu.tick();
    }
  }
}
