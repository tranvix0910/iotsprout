/**
 * AVR boards the simulator can run: which chip peripherals exist and how Arduino pin names map
 * to port bits. The Uno and Nano share the ATmega328P; the Mega uses the ATmega2560.
 *
 * ATmega2560 register addresses and vector numbers come from its datasheet (and avr-libc
 * iomxx0_1.h); the Arduino pin map comes from the Arduino AVR core's "mega" variant.
 * avr8js addresses interrupts by program word, so vector n is at address 2n.
 */
import {
  ADCMuxInputType,
  ADCReference,
  adcConfig,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  type ADCConfig,
  type ADCMuxConfiguration,
  type AVRExternalInterrupt,
  type AVRPinChangeInterrupt,
  type AVRPortConfig,
  type AVRTimerConfig,
  type SPIConfig,
  type TWIConfig,
} from "avr8js";

export type AvrPortName = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "J" | "K" | "L";
type USARTConfig = typeof usart0Config;

/** A board pin: a port bit, an ADC channel, or both. */
export interface AvrPinDef {
  port?: AvrPortName;
  bit?: number;
  adc?: number;
}

export interface AvrBoard<Pin extends string = string> {
  id: "uno" | "nano" | "mega" | "promini" | "leonardo" | "micro";
  /** arduino-cli board name to compile for. */
  fqbn: string;
  flashBytes: number;
  /** Data memory above the 256 bytes of registers (avr8js adds those itself). */
  sramBytes: number;
  pins: Readonly<Record<Pin, AvrPinDef>>;
  ports: Partial<Record<AvrPortName, AVRPortConfig>>;
  timers: AVRTimerConfig[];
  /** USART0 first; Serial1–Serial3 follow on the Mega. */
  usarts: USARTConfig[];
  adc: ADCConfig;
  spi: SPIConfig;
  twi: TWIConfig;
  /** ATmega32U4: `Serial` is the chip's USB port and USARTs are Serial1 onwards. */
  usb?: boolean;
  /** Extra registers that must read back a fixed bit, e.g. a PLL lock flag. */
  lockBits?: Record<number, number>;
  /** ADCSRB bit of MUX5 when it is not bit 3, where avr8js looks for it (bit 5 on the 32U4). */
  mux5Bit?: number;
  /** Board pins of the hardware I2C and SPI buses, for devices that need them wired. */
  buses: { sda: Pin; scl: Pin; mosi: Pin; miso: Pin; sck: Pin };
}

// --- ATmega328P: Uno and Nano ------------------------------------------------------------------

export type UnoPin =
  `D${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13}` | `A${0 | 1 | 2 | 3 | 4 | 5}`;

const UNO_PINS = {
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((b) => [`D${b}`, { port: "D", bit: b }])),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((b) => [`D${b + 8}`, { port: "B", bit: b }])),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((b) => [`A${b}`, { port: "C", bit: b, adc: b }])),
} as Record<UnoPin, AvrPinDef>;

const atmega328 = {
  flashBytes: 0x8000,
  sramBytes: 8192, // avr8js default; the sketch sets SP to the real 2 KB RAMEND itself
  ports: { B: portBConfig, C: portCConfig, D: portDConfig },
  timers: [timer0Config, timer1Config, timer2Config],
  usarts: [usart0Config],
  adc: adcConfig,
  spi: spiConfig,
  twi: twiConfig,
};

/** The Nano adds A6 and A7, which are analog inputs only (no digital I/O). */
export type NanoPin = UnoPin | "A6" | "A7";
export type MegaPin = `D${number}` | `A${number}`;

export const UNO: AvrBoard<UnoPin> = {
  id: "uno",
  fqbn: "arduino:avr:uno",
  ...atmega328,
  pins: UNO_PINS,
  buses: { sda: "A4", scl: "A5", mosi: "D11", miso: "D12", sck: "D13" },
};

export const NANO: AvrBoard<NanoPin> = {
  id: "nano",
  fqbn: "arduino:avr:nano",
  ...atmega328,
  pins: { ...UNO_PINS, A6: { adc: 6 }, A7: { adc: 7 } },
  buses: { sda: "A4", scl: "A5", mosi: "D11", miso: "D12", sck: "D13" },
};

// --- ATmega2560: Mega --------------------------------------------------------------------------

const vec = (n: number) => n * 2;

const extInt = (index: number): AVRExternalInterrupt => ({
  EICR: index < 4 ? 0x69 : 0x6a, // EICRA, EICRB
  EIMSK: 0x3d,
  EIFR: 0x3c,
  index,
  iscOffset: (index % 4) * 2,
  interrupt: vec(index + 1),
});

const pcint = (n: 0 | 1 | 2, mask = 0xff, offset = 0): AVRPinChangeInterrupt => ({
  PCIE: n,
  PCICR: 0x68,
  PCIFR: 0x3b,
  PCMSK: 0x6b + n,
  pinChangeInterrupt: vec(9 + n),
  mask,
  offset,
});

const io = (base: AVRPortConfig, extra: Partial<AVRPortConfig> = {}): AVRPortConfig => ({
  PIN: base.PIN,
  DDR: base.DDR,
  PORT: base.PORT,
  externalInterrupts: [],
  ...extra,
});

const megaPorts: Partial<Record<AvrPortName, AVRPortConfig>> = {
  A: io(portAConfig),
  B: io(portBConfig, { pinChange: pcint(0) }),
  C: io(portCConfig),
  D: io(portDConfig, { externalInterrupts: [0, 1, 2, 3].map(extInt) }),
  E: io(portEConfig, {
    pinChange: pcint(1, 0x01), // PE0 is PCINT8
    externalInterrupts: [null, null, null, null, ...[4, 5, 6, 7].map(extInt)],
  }),
  F: io(portFConfig),
  G: io(portGConfig),
  H: io(portHConfig),
  J: io(portJConfig, { pinChange: pcint(1, 0x7f, 1) }), // PJ0–PJ6 are PCINT9–PCINT15
  K: io(portKConfig, { pinChange: pcint(2) }),
  L: io(portLConfig),
};

const PORT = (p: AvrPortName) => megaPorts[p]!.PORT;

/** 16-bit Timer 1/3/4/5 with three compare channels. `regs` is TCCRnA; `vector` is TIMERn_CAPT. */
function timer16(
  regs: number,
  tifr: number,
  timsk: number,
  vector: number,
  out: [AvrPortName, number][],
  clock: [AvrPortName, number],
): AVRTimerConfig {
  const [[pa, ba], [pb, bb], [pc, bc]] = out as [
    [AvrPortName, number],
    [AvrPortName, number],
    [AvrPortName, number],
  ];
  return {
    ...timer1Config,
    captureInterrupt: vec(vector),
    compAInterrupt: vec(vector + 1),
    compBInterrupt: vec(vector + 2),
    compCInterrupt: vec(vector + 3),
    ovfInterrupt: vec(vector + 4),
    TIFR: tifr,
    TIMSK: timsk,
    TCCRA: regs,
    TCCRB: regs + 1,
    TCCRC: regs + 2,
    TCNT: regs + 4,
    ICR: regs + 6,
    OCRA: regs + 8,
    OCRB: regs + 10,
    OCRC: regs + 12,
    OCFC: 8,
    OCIEC: 8,
    compPortA: PORT(pa),
    compPinA: ba,
    compPortB: PORT(pb),
    compPinB: bb,
    compPortC: PORT(pc),
    compPinC: bc,
    externalClockPort: PORT(clock[0]),
    externalClockPin: clock[1],
  };
}

const megaTimers: AVRTimerConfig[] = [
  {
    ...timer0Config,
    compAInterrupt: vec(21),
    compBInterrupt: vec(22),
    ovfInterrupt: vec(23),
    compPortA: PORT("B"),
    compPinA: 7, // OC0A, pin 13
    compPortB: PORT("G"),
    compPinB: 5, // OC0B, pin 4
    externalClockPort: PORT("D"),
    externalClockPin: 7,
  },
  timer16(
    0x80,
    0x36,
    0x6f,
    16,
    [
      ["B", 5],
      ["B", 6],
      ["B", 7],
    ],
    ["D", 6],
  ),
  {
    ...timer2Config,
    compAInterrupt: vec(13),
    compBInterrupt: vec(14),
    ovfInterrupt: vec(15),
    compPortA: PORT("B"),
    compPinA: 4, // OC2A, pin 10
    compPortB: PORT("H"),
    compPinB: 6, // OC2B, pin 9
  },
  timer16(
    0x90,
    0x38,
    0x71,
    31,
    [
      ["E", 3],
      ["E", 4],
      ["E", 5],
    ],
    ["E", 6],
  ),
  timer16(
    0xa0,
    0x39,
    0x72,
    41,
    [
      ["H", 3],
      ["H", 4],
      ["H", 5],
    ],
    ["H", 7],
  ),
  timer16(
    0x120,
    0x3a,
    0x73,
    46,
    [
      ["L", 3],
      ["L", 4],
      ["L", 5],
    ],
    ["L", 2],
  ),
];

const usart = (base: number, rxVector: number): USARTConfig => ({
  rxCompleteInterrupt: vec(rxVector),
  dataRegisterEmptyInterrupt: vec(rxVector + 1),
  txCompleteInterrupt: vec(rxVector + 2),
  UCSRA: base,
  UCSRB: base + 1,
  UCSRC: base + 2,
  UBRRL: base + 4,
  UBRRH: base + 5,
  UDR: base + 6,
});

const megaChannels: ADCMuxConfiguration = {
  ...Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c, { type: ADCMuxInputType.SingleEnded, channel: c }]),
  ),
  ...Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [
      0x20 + c, // MUX5 set: ADC8–ADC15
      { type: ADCMuxInputType.SingleEnded, channel: 8 + c },
    ]),
  ),
  0x1e: { type: ADCMuxInputType.Constant, voltage: 1.1 },
  0x1f: { type: ADCMuxInputType.Constant, voltage: 0 },
};

// Arduino pin n → port bit, from the Mega variant's digital_pin_to_port/bit_mask tables.
const MEGA_DIGITAL: [AvrPortName, number][] = [
  ["E", 0],
  ["E", 1],
  ["E", 4],
  ["E", 5],
  ["G", 5],
  ["E", 3],
  ["H", 3],
  ["H", 4], // 0–7
  ["H", 5],
  ["H", 6],
  ["B", 4],
  ["B", 5],
  ["B", 6],
  ["B", 7],
  ["J", 1],
  ["J", 0], // 8–15
  ["H", 1],
  ["H", 0],
  ["D", 3],
  ["D", 2],
  ["D", 1],
  ["D", 0], // 16–21
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((b) => ["A", b] as [AvrPortName, number]), // 22–29
  ...[7, 6, 5, 4, 3, 2, 1, 0].map((b) => ["C", b] as [AvrPortName, number]), // 30–37
  ["D", 7],
  ["G", 2],
  ["G", 1],
  ["G", 0], // 38–41
  ...[7, 6, 5, 4, 3, 2, 1, 0].map((b) => ["L", b] as [AvrPortName, number]), // 42–49
  ["B", 3],
  ["B", 2],
  ["B", 1],
  ["B", 0], // 50–53
];

export const MEGA: AvrBoard<MegaPin> = {
  id: "mega",
  fqbn: "arduino:avr:mega",
  flashBytes: 0x40000,
  sramBytes: 0x2100, // data space ends at RAMEND 0x21FF
  pins: {
    ...Object.fromEntries(MEGA_DIGITAL.map(([port, bit], i) => [`D${i}`, { port, bit }])),
    ...Object.fromEntries(
      Array.from({ length: 16 }, (_, i) => [
        `A${i}`,
        { port: i < 8 ? "F" : "K", bit: i % 8, adc: i },
      ]),
    ),
  } as Record<MegaPin, AvrPinDef>,
  ports: megaPorts,
  timers: megaTimers,
  usarts: [usart(0xc0, 25), usart(0xc8, 36), usart(0xd0, 51), usart(0x130, 54)],
  adc: {
    ...adcConfig,
    adcInterrupt: vec(29),
    numChannels: 16,
    muxInputMask: 0x3f,
    muxChannels: megaChannels,
    adcReferences: [
      ADCReference.AREF,
      ADCReference.AVCC,
      ADCReference.Internal1V1,
      ADCReference.Internal2V56,
    ],
  },
  spi: { ...spiConfig, spiInterrupt: vec(24) },
  twi: { ...twiConfig, twiInterrupt: vec(39) },
  buses: { sda: "D20", scl: "D21", mosi: "D51", miso: "D50", sck: "D52" },
};

/** Arduino Pro Mini 5 V / 16 MHz: the Nano's ATmega328P and pins, without USB. */
export const PRO_MINI: AvrBoard<NanoPin> = {
  ...NANO,
  id: "promini",
  fqbn: "arduino:avr:pro:cpu=16MHzatmega328",
};

// --- ATmega32U4: Leonardo and Micro ------------------------------------------------------------
// Register addresses and vector numbers from avr-libc iom32u4.h; the pin map from the Arduino
// AVR core's "leonardo" variant (the "micro" variant includes it unchanged).

export type LeonardoPin = `D${number}` | `A${number}`;

const port32u4 = (pin: number, extra: Partial<AVRPortConfig> = {}): AVRPortConfig => ({
  PIN: pin,
  DDR: pin + 1,
  PORT: pin + 2,
  externalInterrupts: [],
  ...extra,
});

const int32u4 = (index: number): AVRExternalInterrupt => ({
  EICR: index < 4 ? 0x69 : 0x6a,
  EIMSK: 0x3d,
  EIFR: 0x3c,
  index,
  iscOffset: (index % 4) * 2,
  interrupt: vec(index + 1),
});

const ports32u4: Partial<Record<AvrPortName, AVRPortConfig>> = {
  B: port32u4(0x23, { pinChange: { ...pcint(0), pinChangeInterrupt: vec(9) } }),
  C: port32u4(0x26),
  D: port32u4(0x29, { externalInterrupts: [0, 1, 2, 3].map(int32u4) }),
  E: port32u4(0x2c, { externalInterrupts: [null, null, null, null, null, null, int32u4(6)] }),
  F: port32u4(0x2f),
};
const PORT32 = (p: AvrPortName) => ports32u4[p]!.PORT;

// Arduino pin n → port bit (digital_pin_to_port_PGM / digital_pin_to_bit_mask_PGM).
const LEONARDO_DIGITAL: { port: AvrPortName; bit: number }[] = (
  [
    ["D", 2],
    ["D", 3],
    ["D", 1],
    ["D", 0],
    ["D", 4],
    ["C", 6],
    ["D", 7],
    ["E", 6], // 0–7
    ["B", 4],
    ["B", 5],
    ["B", 6],
    ["B", 7],
    ["D", 6],
    ["C", 7], // 8–13
    ["B", 3],
    ["B", 1],
    ["B", 2],
    ["B", 0], // 14–17: MISO, SCK, MOSI, SS (RX LED)
  ] as [AvrPortName, number][]
).map(([port, bit]) => ({ port, bit }));
// A0–A5 are their own pins (PF7–PF4, PF1, PF0). A6–A11 are the ADC channels of D4, D6, D8, D9,
// D10 and D12 (analog_pin_to_channel_PGM): those D pins carry the channel, and A6–A11 name it
// for analogRead only, so pin events keep the D name.
const LEONARDO_A: [AvrPortName, number, number][] = [
  ["F", 7, 7],
  ["F", 6, 6],
  ["F", 5, 5],
  ["F", 4, 4],
  ["F", 1, 1],
  ["F", 0, 0],
];
const LEONARDO_SHARED_ADC: [number, number][] = [
  [4, 8],
  [6, 10],
  [8, 11],
  [9, 12],
  [10, 13],
  [12, 9],
];

// ADC0–ADC7 are MUX 0–7; ADC8–ADC13 need MUX5, which avr8js reports as channel 0x20 + MUX.
const channels32u4: ADCMuxConfiguration = {
  ...Object.fromEntries(
    [0, 1, 4, 5, 6, 7].map((c) => [c, { type: ADCMuxInputType.SingleEnded, channel: c }]),
  ),
  ...Object.fromEntries(
    [0, 1, 2, 3, 4, 5].map((c) => [
      0x20 + c,
      { type: ADCMuxInputType.SingleEnded, channel: 8 + c },
    ]),
  ),
  0x1e: { type: ADCMuxInputType.Constant, voltage: 1.1 },
  0x1f: { type: ADCMuxInputType.Constant, voltage: 0 },
};

const timers32u4: AVRTimerConfig[] = [
  {
    ...timer0Config,
    compAInterrupt: vec(21),
    compBInterrupt: vec(22),
    ovfInterrupt: vec(23),
    compPortA: PORT32("B"),
    compPinA: 7, // OC0A, pin 11
    compPortB: PORT32("D"),
    compPinB: 0, // OC0B, pin 3
    externalClockPort: PORT32("D"),
    externalClockPin: 7,
  },
  {
    ...timer16(
      0x80,
      0x36,
      0x6f,
      16,
      [
        ["B", 5],
        ["B", 6],
        ["B", 7],
      ],
      ["D", 6],
    ),
    compPortA: PORT32("B"),
    compPortB: PORT32("B"),
    compPortC: PORT32("B"),
    externalClockPort: PORT32("D"),
  },
  {
    ...timer16(
      0x90,
      0x38,
      0x71,
      31,
      [
        ["C", 6],
        ["C", 6],
        ["C", 6],
      ],
      ["C", 7],
    ),
    compPortA: PORT32("C"),
    compPortB: 0, // OC3B and OC3C are not bonded out
    compPortC: 0,
    externalClockPort: PORT32("C"),
  },
  // Timer 4 (10-bit high speed: PWM on pins 6 and 13) is not emulated by avr8js.
];

const atmega32u4 = {
  flashBytes: 0x8000,
  sramBytes: 0xa00, // data space ends at RAMEND 0x0AFF
  pins: {
    ...Object.fromEntries(LEONARDO_DIGITAL.map((def, i) => [`D${i}`, def])),
    ...Object.fromEntries(LEONARDO_A.map(([port, bit, adc], i) => [`A${i}`, { port, bit, adc }])),
    ...Object.fromEntries(
      LEONARDO_SHARED_ADC.flatMap(([d, adc], i) => [
        [`D${d}`, { ...LEONARDO_DIGITAL[d]!, adc }],
        [`A${i + 6}`, { adc }],
      ]),
    ),
  } as Record<LeonardoPin, AvrPinDef>,
  ports: ports32u4,
  timers: timers32u4,
  usarts: [usart(0xc8, 25)],
  adc: {
    ...adcConfig,
    adcInterrupt: vec(29),
    numChannels: 14,
    muxInputMask: 0x3f,
    muxChannels: channels32u4,
    adcReferences: [
      ADCReference.AREF,
      ADCReference.AVCC,
      ADCReference.Reserved,
      ADCReference.Internal2V56,
    ],
  },
  spi: { ...spiConfig, spiInterrupt: vec(24) },
  twi: { ...twiConfig, twiInterrupt: vec(36) },
  // SDA/SCL are D2/D3 (PD1/PD0); SPI is only on the ICSP header, pins 14–16.
  buses: {
    sda: "D2",
    scl: "D3",
    mosi: "D16",
    miso: "D14",
    sck: "D15",
  } as AvrBoard<LeonardoPin>["buses"],
  usb: true,
  mux5Bit: 5,
  lockBits: { 0x49: 0x01 }, // PLLCSR.PLOCK: the USB PLL locks at once
};

export const LEONARDO: AvrBoard<LeonardoPin> = {
  id: "leonardo",
  fqbn: "arduino:avr:leonardo",
  ...atmega32u4,
};

export const MICRO: AvrBoard<LeonardoPin> = { ...LEONARDO, id: "micro", fqbn: "arduino:avr:micro" };

export const AVR_BOARDS = {
  uno: UNO,
  nano: NANO,
  mega: MEGA,
  promini: PRO_MINI,
  leonardo: LEONARDO,
  micro: MICRO,
} as const;
