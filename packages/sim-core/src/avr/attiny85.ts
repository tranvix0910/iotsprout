/**
 * An ATtiny85 (the Franzininho board's chip) at 16 MHz from its PLL, running a sketch built
 * with ATTinyCore (board "ATTinyCore:avr:attinyx5:chip=85,clock=16pll").
 *
 * Register addresses and vector numbers come from the ATtiny25/45/85 datasheet (Atmel 2586,
 * "Register Summary" and "Interrupt Vectors"); data-space address = I/O address + 0x20.
 * avr8js addresses interrupts by program word; the ATtiny85 has 1-word vectors, so vector n
 * (1-based in the datasheet) sits at word n - 1.
 */
import {
  ADCMuxInputType,
  ADCReference,
  ATtinyTimer1,
  AVRADC,
  AVRIOPort,
  AVRTimer,
  AVRUSI,
  CPU,
  PinState,
  attinyTimer1Config,
  avrInstruction,
  timer0Config,
  type ADCConfig,
  type AVRPortConfig,
  type AVRTimerConfig,
} from "avr8js";
import { loadHex } from "./hex";

export const ATTINY85_CLOCK_HZ = 16_000_000;
const FLASH_BYTES = 8192;
const SRAM_BYTES = 512;
const VCC = 5;

/** Franzininho / ATtiny85 pin names. PB5 is RESET unless the fuse is changed. */
export type TinyPin = `PB${0 | 1 | 2 | 3 | 4 | 5}`;
export const TINY_PINS: readonly TinyPin[] = ["PB0", "PB1", "PB2", "PB3", "PB4", "PB5"];
/** ADC channel of each pin (ADC0 = PB5, ADC1 = PB2, ADC2 = PB4, ADC3 = PB3). */
const ADC_CHANNEL: Partial<Record<TinyPin, number>> = { PB5: 0, PB2: 1, PB4: 2, PB3: 3 };

const portB: AVRPortConfig = {
  PIN: 0x36,
  DDR: 0x37,
  PORT: 0x38,
  pinChange: {
    PCIE: 5, // GIMSK bit 5
    PCICR: 0x5b, // GIMSK
    PCIFR: 0x5a, // GIFR
    PCMSK: 0x35,
    pinChangeInterrupt: 2, // PCINT0, vector 3
    mask: 0x3f,
    offset: 0,
  },
  // INT0 on PB2: GIMSK bit 6, GIFR bit 6, ISC01:0 in MCUCR bits 1:0, vector 2.
  externalInterrupts: [
    null,
    null,
    { EICR: 0x55, EIMSK: 0x5b, EIFR: 0x5a, index: 6, iscOffset: 0, interrupt: 1 },
  ],
};

// Timer/Counter0: same design as the ATmega328P's, at different addresses and TIMSK bits.
const timer0: AVRTimerConfig = {
  ...timer0Config,
  compAInterrupt: 0x0a, // vector 11
  compBInterrupt: 0x0b, // vector 12
  ovfInterrupt: 0x05, // vector 6
  TIFR: 0x58,
  OCRA: 0x49,
  OCRB: 0x48,
  TCNT: 0x52,
  TCCRA: 0x4a,
  TCCRB: 0x53,
  TIMSK: 0x59,
  TOV: 1 << 1,
  OCFA: 1 << 4,
  OCFB: 1 << 3,
  TOIE: 1 << 1,
  OCIEA: 1 << 4,
  OCIEB: 1 << 3,
  compPortA: portB.PORT,
  compPinA: 0, // OC0A = PB0
  compPortB: portB.PORT,
  compPinB: 1, // OC0B = PB1
  externalClockPort: portB.PORT,
  externalClockPin: 2, // T0 = PB2
};

const adc: ADCConfig = {
  ADMUX: 0x27,
  ADCSRA: 0x26,
  ADCSRB: 0x23,
  ADCL: 0x24,
  ADCH: 0x25,
  DIDR0: 0x34,
  adcInterrupt: 0x08, // vector 9
  numChannels: 4,
  muxInputMask: 0x0f,
  muxChannels: {
    0: { type: ADCMuxInputType.SingleEnded, channel: 0 },
    1: { type: ADCMuxInputType.SingleEnded, channel: 1 },
    2: { type: ADCMuxInputType.SingleEnded, channel: 2 },
    3: { type: ADCMuxInputType.SingleEnded, channel: 3 },
    12: { type: ADCMuxInputType.Constant, voltage: 1.1 }, // bandgap
    13: { type: ADCMuxInputType.Constant, voltage: 0 },
    15: { type: ADCMuxInputType.Temperature },
  },
  // REFS1:0 (REFS2 picks 2.56 V when REFS1 is set); VCC, AREF on PB0, internal 1.1 V.
  adcReferences: [
    ADCReference.AVCC,
    ADCReference.AREF,
    ADCReference.Internal1V1,
    ADCReference.Reserved,
    ADCReference.AVCC,
    ADCReference.AREF,
    ADCReference.Internal2V56,
    ADCReference.Internal2V56,
  ],
};

const PLLCSR = 0x47;
const PLOCK = 0x01;

// Analog comparator (datasheet section 16): ACSR at I/O 0x08, ANA_COMP is vector 8.
const ACSR = 0x28;
const ACBG = 1 << 6;
const ACO = 1 << 5;
const ACI = 1 << 4;
const ACIE = 1 << 3;
const ACD = 1 << 7;
const comparatorIrq = {
  address: 0x07,
  flagRegister: ACSR,
  flagMask: ACI,
  enableRegister: ACSR,
  enableMask: ACIE,
};

/** An ATtiny85 running a compiled sketch, with the same pin API as AvrRunner. */
export class Attiny85Runner {
  readonly cpu: CPU;
  readonly port: AVRIOPort;
  readonly adc: AVRADC;
  private analog = new Map<number, number | (() => number)>();
  private external = new Map<number, boolean>();
  private listeners: ((pin: TinyPin, high: boolean) => void)[] = [];
  private serialListeners: ((text: string) => void)[] = [];
  /** Cycle of the current start bit on TX (PB0), while a byte is being received from it. */
  private txStart: number | undefined;

  constructor(hex: string) {
    this.cpu = new CPU(loadHex(hex, FLASH_BYTES), SRAM_BYTES);
    this.port = new AVRIOPort(this.cpu, portB);
    new AVRTimer(this.cpu, timer0);
    new ATtinyTimer1(this.cpu, attinyTimer1Config);
    // avr8js takes the PIN address and derives PORT as PIN + 2. DI/SDA = PB0, SCK/SCL = PB2.
    new AVRUSI(this.cpu, this.port, portB.PIN, 0, 2);
    // The PLL locks at once; the core waits for PLOCK before switching Timer1 to it.
    this.cpu.readHooks[PLLCSR] = () => (this.cpu.data[PLLCSR] ?? 0) | PLOCK;

    // ATTinyCore's Serial receives on PB1 (AIN1) with the comparator interrupt, so model the
    // comparator: + is AIN0 (PB0) or the 1.1 V bandgap, - is AIN1. Only digital levels are seen.
    this.cpu.writeHooks[ACSR] = (value, old) => {
      const flag = value & ACI ? 0 : old & ACI; // ACI clears by writing 1
      this.cpu.data[ACSR] = (value & ~(ACI | ACO)) | flag | (old & ACO);
      if (!flag) this.cpu.clearInterrupt(comparatorIrq, false);
      this.cpu.updateInterruptEnable(comparatorIrq, this.cpu.data[ACSR]!);
      this.updateComparator();
      return true;
    };

    this.adc = new AVRADC(this.cpu, adc);
    this.adc.onADCRead = (input) => {
      const source =
        input.type === ADCMuxInputType.SingleEnded ? (this.analog.get(input.channel) ?? 0) : 0;
      const volts =
        input.type === ADCMuxInputType.SingleEnded
          ? Math.min(VCC, Math.max(0, typeof source === "function" ? source() : source))
          : input.type === ADCMuxInputType.Constant
            ? input.voltage
            : 0;
      const ref = this.referenceVolts();
      const value = Math.min(1023, Math.max(0, Math.round((volts / ref) * 1023)));
      this.cpu.addClockEvent(() => this.adc.completeADCRead(value), this.adc.sampleCycles);
    };

    this.port.addListener((value, old) => {
      if ((value ^ old) & 1) this.txEdge((value & 1) !== 0);
      this.applyPullUps();
      for (let bit = 0; bit < 6; bit++) {
        const mask = 1 << bit;
        if ((value & mask) === (old & mask)) continue;
        for (const fn of this.listeners) fn(`PB${bit}` as TinyPin, (value & mask) !== 0);
      }
    });
  }

  get millis(): number {
    return (this.cpu.cycles / ATTINY85_CLOCK_HZ) * 1000;
  }

  onPin(fn: (pin: TinyPin, high: boolean) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /**
   * ATTinyCore's `Serial` is a software UART: TX on PB0, RX on PB1, 8N1. Text is decoded from
   * the TX pin's edges at `baud` (the rate the sketch passes to Serial.begin).
   */
  onSerial(fn: (text: string) => void, baud = 9600): () => void {
    this.baud = baud;
    this.serialListeners.push(fn);
    return () => {
      this.serialListeners = this.serialListeners.filter((l) => l !== fn);
    };
  }

  /** Bits sent to RX (PB1) for the sketch's Serial.read(), as a terminal at `baud` would. */
  writeSerial(text: string | ArrayLike<number>, baud = this.baud): void {
    const bitCycles = ATTINY85_CLOCK_HZ / baud;
    const bits: boolean[] = [];
    for (const byte of typeof text === "string"
      ? new TextEncoder().encode(text)
      : Array.from(text)) {
      bits.push(false); // start bit
      for (let i = 0; i < 8; i++) bits.push(((byte >> i) & 1) === 1);
      // Stop bit, then a frame of idle line. The core's UART is half duplex: while the sketch
      // echoes a byte, interrupts are off and the next start bit would be missed.
      bits.push(...Array<boolean>(11).fill(true));
    }
    let i = 0;
    const next = () => {
      if (i >= bits.length) return;
      this.setPin("PB1", bits[i++]!);
      this.cpu.addClockEvent(next, bitCycles);
    };
    next();
  }

  private baud = 9600;
  private txLevels: { cycle: number; high: boolean }[] = [];

  // A falling edge on an idle line starts a byte; sample its bits once the frame is over.
  private txEdge(high: boolean): void {
    if (!this.serialListeners.length || !this.isOutput("PB0")) return;
    const now = this.cpu.cycles;
    if (this.txStart === undefined) {
      if (high) return;
      this.txStart = now;
      this.txLevels = [{ cycle: now, high: false }];
      const bitCycles = ATTINY85_CLOCK_HZ / this.baud;
      this.cpu.addClockEvent(() => this.txByte(bitCycles), Math.round(bitCycles * 9.5));
      return;
    }
    this.txLevels.push({ cycle: now, high });
  }

  private txByte(bitCycles: number): void {
    const start = this.txStart!;
    const levelAt = (cycle: number) => {
      let high = false;
      for (const l of this.txLevels) if (l.cycle <= cycle) high = l.high;
      return high;
    };
    let byte = 0;
    for (let i = 0; i < 8; i++) if (levelAt(start + (i + 1.5) * bitCycles)) byte |= 1 << i;
    this.txStart = undefined;
    // An edge between the last data bit and now belongs to the stop bit; a later low starts the next byte.
    const last = this.txLevels.at(-1);
    this.txLevels = [];
    const text = String.fromCharCode(byte);
    for (const fn of this.serialListeners) fn(text);
    if (last && !last.high && last.cycle > start + 9 * bitCycles) this.txEdge(false);
  }

  /** Output level of a pin as last driven by the sketch. */
  readPin(pin: TinyPin): boolean {
    return ((this.cpu.data[portB.PORT] ?? 0) & (1 << bitOf(pin))) !== 0;
  }

  /** Pins the sketch set as outputs, and inputs with the pull-up on. */
  pinModes(): { outputs: TinyPin[]; pullups: TinyPin[] } {
    const modes = { outputs: [] as TinyPin[], pullups: [] as TinyPin[] };
    for (const [bit, pin] of TINY_PINS.entries()) {
      const state = this.port.pinState(bit);
      if (state === PinState.High || state === PinState.Low) modes.outputs.push(pin);
      else if (state === PinState.InputPullUp) modes.pullups.push(pin);
    }
    return modes;
  }

  /** Whether the sketch has made the pin an output. */
  isOutput(pin: TinyPin): boolean {
    return ((this.cpu.data[portB.DDR] ?? 0) & (1 << bitOf(pin))) !== 0;
  }

  setPin(pin: TinyPin, high: boolean): void {
    const bit = bitOf(pin);
    this.external.set(bit, high);
    this.port.setPin(bit, high);
    this.updateComparator();
  }

  releasePin(pin: TinyPin): void {
    this.external.delete(bitOf(pin));
    this.applyPullUps();
    this.updateComparator();
  }

  /** Sets ACO from the input levels and raises ACI on the edge ACIS1:0 selects. */
  private updateComparator(): void {
    const acsr = this.cpu.data[ACSR] ?? 0;
    if (acsr & ACD) return;
    const level = (bit: number) => ((this.cpu.data[portB.PIN] ?? 0) & (1 << bit) ? VCC : 0);
    const plus = acsr & ACBG ? 1.1 : level(0);
    const out = plus > level(1);
    if (out === !!(acsr & ACO)) return;
    this.cpu.data[ACSR] = out ? acsr | ACO : acsr & ~ACO;
    const mode = acsr & 0x03; // 0 toggle, 2 falling, 3 rising
    if (mode === 0 || (mode === 2 && !out) || (mode === 3 && out))
      this.cpu.setInterruptFlag(comparatorIrq);
  }

  /** Voltage (0–5 V) seen by analogRead on PB2–PB5. A function is sampled at each conversion. */
  setAnalog(pin: TinyPin, volts: number | (() => number)): void {
    const channel = ADC_CHANNEL[pin];
    if (channel === undefined) throw new Error(`${pin} has no ADC channel`);
    this.analog.set(channel, volts);
  }

  runFor(ms: number): void {
    const end = this.cpu.cycles + Math.round((ms / 1000) * ATTINY85_CLOCK_HZ);
    while (this.cpu.cycles < end) {
      avrInstruction(this.cpu);
      this.cpu.tick();
    }
  }

  /**
   * ADC reference from ADMUX (datasheet table 17-3). avr8js looks for REFS2 at bit 3, but the
   * ATtiny85 has REFS2 at bit 4 and MUX3 at bit 3, so the reference is decoded here.
   */
  private referenceVolts(): number {
    const admux = this.cpu.data[adc.ADMUX] ?? 0;
    const refs = ((admux >> 6) & 0x03) | ((admux & 0x10) >> 2);
    switch (adc.adcReferences[refs]) {
      case ADCReference.Internal1V1:
        return 1.1;
      case ADCReference.Internal2V56:
        return 2.56;
      default:
        return VCC; // VCC, AREF (PB0, taken as tied to VCC) and the reserved code
    }
  }

  // Same as AvrRunner: avr8js reads inputs only from setPin, so emulate the pull-ups.
  private applyPullUps(): void {
    for (let bit = 0; bit < 6; bit++) {
      if (this.external.has(bit)) continue;
      this.port.setPin(bit, this.port.pinState(bit) === PinState.InputPullUp);
    }
  }
}

function bitOf(pin: TinyPin): number {
  const bit = TINY_PINS.indexOf(pin);
  if (bit < 0) throw new Error(`Unknown ATtiny85 pin: ${pin}`);
  return bit;
}

/**
 * Board models by the name in a board part's `model` field: the compiler board to build for
 * and the runner that executes the result. The RP2040 boards join once the Pico runner lands.
 */
export const BOARD_MODELS = {
  attiny85: {
    fqbn: "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
    create: (hex: string) => new Attiny85Runner(hex),
  },
} as const;
