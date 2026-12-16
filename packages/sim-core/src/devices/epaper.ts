import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";
import type { PicoPin, PicoRunner } from "../rp2040/PicoRunner";

/** What an e-paper controller needs from the board it is wired to. */
export interface EpdHost {
  readonly millis: number;
  /** Level the sketch drives on a pin, or undefined while the pin is not an output. */
  level(pin: string): boolean | undefined;
  /** Drive a board input (the panel's BUSY output). */
  drive(pin: string, high: boolean): void;
  /** Run `fn` after `ms` of simulated time. */
  after(ms: number, fn: () => void): void;
  onPin(fn: (pin: string, high: boolean) => void): void;
}

/** Board pins of an e-paper module. CS unwired counts as tied LOW, RST as tied HIGH. */
export interface EpdPins {
  cs?: string;
  dc?: string;
  rst?: string;
  busy?: string;
}

export function avrEpdHost(runner: AvrRunner): EpdHost {
  return {
    get millis() {
      return runner.millis;
    },
    level: (pin) => {
      const p = pin as ArduinoPin;
      return runner.isOutput(p) ? runner.readPin(p) : undefined;
    },
    drive: (pin, high) => runner.setPin(pin as ArduinoPin, high),
    after: (ms, fn) =>
      runner.cpu.addClockEvent(fn, Math.max(1, Math.round((ms / 1000) * CLOCK_HZ))),
    onPin: (fn) => runner.onArduinoPin(fn),
  };
}

export function picoEpdHost(runner: PicoRunner): EpdHost {
  return {
    get millis() {
      return runner.millis;
    },
    level: (pin) => {
      const p = pin as PicoPin;
      return runner.isOutput(p) ? runner.readPin(p) : undefined;
    },
    drive: (pin, high) => runner.setPin(pin as PicoPin, high),
    after: (ms, fn) => runner.chip.clock.createAlarm(fn).schedule(Math.max(1, ms * 1e6)),
    onPin: (fn) => runner.onPin(fn),
  };
}

/** Route a Pico SPI peripheral (0 = SPI, 1 = SPI1) to a device; returns the device's MISO. */
export function attachPicoSpi(runner: PicoRunner, transfer: (byte: number) => number, bus = 0) {
  const spi = runner.chip.spi[bus]!;
  spi.onTransmit = (value) => spi.completeTransmit(transfer(value & 0xff));
}

/**
 * Shared behaviour of SPI e-paper controllers: 4-wire SPI where D/C LOW marks a command byte
 * and HIGH its parameters or image data, a hardware reset on RST LOW, and a BUSY output while
 * the controller works. While busy, the controller ignores the bus (the host must wait).
 */
export abstract class EpaperController {
  /** True while the controller is busy (a refresh, reset or power sequence). */
  busy = false;
  /** Number of completed display refreshes. */
  refreshes = 0;
  protected command = -1;
  protected params: number[] = [];
  private busyGeneration = 0;

  constructor(
    protected readonly host: EpdHost,
    protected readonly pins: EpdPins,
    /** BUSY level while busy: HIGH on SSD16xx, LOW (BUSY_N) on UC81xx. */
    private readonly busyLevel: boolean,
  ) {
    if (pins.busy) host.drive(pins.busy, !busyLevel);
    if (pins.rst) {
      const rst = pins.rst;
      host.onPin((pin, high) => {
        if (pin === rst && !high) this.hardwareReset();
      });
    }
  }

  /** One SPI byte from the sketch; returns MISO (these panels are write-only here). */
  readonly transfer = (byte: number): number => {
    const cs = this.pins.cs === undefined ? false : this.host.level(this.pins.cs);
    if (cs !== false || this.busy) return 0xff;
    const dc = this.pins.dc === undefined ? true : this.host.level(this.pins.dc);
    if (dc === false) {
      this.command = byte;
      this.params = [];
      this.onCommand(byte);
    } else {
      this.params.push(byte);
      this.onData(byte, this.params.length - 1);
    }
    return 0xff;
  };

  protected abstract onCommand(cmd: number): void;
  protected abstract onData(byte: number, index: number): void;
  protected abstract resetState(): void;

  protected startBusy(ms: number, done?: () => void): void {
    const generation = ++this.busyGeneration;
    this.busy = true;
    if (this.pins.busy) this.host.drive(this.pins.busy, this.busyLevel);
    this.host.after(ms, () => {
      if (generation !== this.busyGeneration) return;
      this.busy = false;
      if (this.pins.busy) this.host.drive(this.pins.busy, !this.busyLevel);
      done?.();
    });
  }

  /** Stay busy until a hardware reset (deep sleep on SSD16xx keeps BUSY HIGH). */
  protected holdBusy(): void {
    this.busyGeneration++;
    this.busy = true;
    if (this.pins.busy) this.host.drive(this.pins.busy, this.busyLevel);
  }

  private hardwareReset(): void {
    // A reset aborts whatever was running; BUSY drops until the next operation.
    this.busyGeneration++;
    this.busy = false;
    if (this.pins.busy) this.host.drive(this.pins.busy, !this.busyLevel);
    this.command = -1;
    this.params = [];
    this.resetState();
  }
}

/** Power on/off sequence time; the specification gives no figure, so this is a short guess. */
const POWER_MS = 20;

/**
 * Shared command decoding of UltraChip-style controllers (UC8179, and the 5.65" ACeP driver,
 * which uses the same command numbers): PSR 0x00, POF 0x02, PON 0x04, DSLP 0x07 (check code
 * 0xA5), DTM1 0x10, DSP 0x11, DRF 0x12, DTM2 0x13, CDI 0x50, TRES 0x61. BUSY_N is LOW while
 * the controller works. Image data is written row by row from the window's top-left byte.
 */
export abstract class UcController extends EpaperController {
  sleeping = false;
  powered = false;
  protected psr = 0;
  protected cdi = 0;
  protected hres: number;
  protected vres: number;
  protected writeIndex = 0;

  constructor(
    host: EpdHost,
    pins: EpdPins,
    readonly width: number,
    readonly height: number,
    protected readonly timeScale: number,
  ) {
    super(host, pins, false);
    this.hres = width;
    this.vres = height;
  }

  protected resetState(): void {
    this.sleeping = false;
    this.powered = false;
    this.psr = this.defaultPsr();
    this.cdi = this.defaultCdi();
    this.hres = this.width;
    this.vres = this.height;
  }

  protected abstract defaultPsr(): number;
  protected abstract defaultCdi(): number;
  protected abstract refreshMs(): number;
  protected abstract refresh(): void;
  protected abstract writeData(command: number, byte: number): void;

  protected onCommand(cmd: number): void {
    if (this.sleeping) return;
    this.writeIndex = 0;
    if (cmd === 0x04) {
      this.powered = true;
      this.startBusy(POWER_MS * this.timeScale);
    } else if (cmd === 0x02) {
      this.powered = false;
      this.startBusy(POWER_MS * this.timeScale);
    } else if (cmd === 0x12) {
      // A refresh needs the booster on (PON); without it the glass does not change.
      const run = this.powered;
      this.startBusy(this.refreshMs() * this.timeScale, () => {
        if (!run) return;
        this.refresh();
        this.refreshes++;
      });
    } else this.onOtherCommand(cmd);
  }

  protected onOtherCommand(cmd: number): void {
    void cmd;
  }

  protected onData(byte: number, i: number): void {
    if (this.sleeping) return;
    const p = this.params;
    switch (this.command) {
      case 0x00:
        if (i === 0) this.psr = byte;
        return;
      case 0x07:
        if (byte === 0xa5) {
          this.sleeping = true;
          this.powered = false;
        }
        return;
      case 0x10:
      case 0x13:
        return this.writeData(this.command, byte);
      case 0x50:
        if (i === 0) this.cdi = byte;
        return;
      case 0x61:
        if (i === 1) this.hres = ((p[0]! & 0x03) << 8) | p[1]!;
        else if (i === 3) this.vres = ((p[2]! & 0x03) << 8) | p[3]!;
        return;
      default:
        this.onOtherData(byte, i);
    }
  }

  protected onOtherData(byte: number, i: number): void {
    void byte;
    void i;
  }
}
