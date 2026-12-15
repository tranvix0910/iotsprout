import {
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  usart0Config,
} from "avr8js";

export type PinListener = (port: "B" | "C" | "D", pin: number, high: boolean) => void;

const CLOCK_HZ = 16_000_000;

/** Runs an ATmega328P (Arduino Uno) program and reports digital pin changes. */
export class AvrRunner {
  readonly cpu: CPU;
  readonly ports: Record<"B" | "C" | "D", AVRIOPort>;
  readonly usart: AVRUSART;
  private listeners: PinListener[] = [];

  constructor(program: Uint16Array) {
    this.cpu = new CPU(program);
    new AVRTimer(this.cpu, timer0Config);
    this.usart = new AVRUSART(this.cpu, usart0Config, CLOCK_HZ);
    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    for (const name of ["B", "C", "D"] as const) {
      this.ports[name].addListener((value, old) => {
        for (let pin = 0; pin < 8; pin++) {
          const bit = 1 << pin;
          if ((value & bit) !== (old & bit)) {
            for (const fn of this.listeners) fn(name, pin, (value & bit) !== 0);
          }
        }
      });
    }
  }

  onPinChange(fn: PinListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /** Execute for the given simulated time. Call from requestAnimationFrame in the browser. */
  runFor(ms: number): void {
    const end = this.cpu.cycles + Math.round((ms / 1000) * CLOCK_HZ);
    while (this.cpu.cycles < end) {
      avrInstruction(this.cpu);
      this.cpu.tick();
    }
  }
}
