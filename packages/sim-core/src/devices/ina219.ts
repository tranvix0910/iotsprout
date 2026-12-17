import type { I2CDevice } from "../avr/i2c";

/** 7-bit I2C address with A0 and A1 low; A0 adds 1 and A1 adds 4. */
export const INA219_I2C_ADDRESS = 0x40;

const CONFIG = 0;
const SHUNT = 1;
const BUS = 2;
const POWER = 3;
const CURRENT = 4;
const CALIBRATION = 5;
/** Power-on configuration (datasheet 8.6.2.1): 32 V range, ±320 mV, 12-bit, continuous. */
const CONFIG_RESET = 0x399f;
/** Shunt voltage full scale for PGA bits 12:11, V. */
const PGA_RANGE = [0.04, 0.08, 0.16, 0.32];

const int16 = (v: number) => Math.max(-32768, Math.min(32767, Math.trunc(v)));

/**
 * A TI INA219 high-side current and power monitor on I2C, from its datasheet (SBOS448). The
 * module's shunt is `shunt` ohms (0.1 Ω on the common breakout). Registers are 16 bits, MSB
 * first, chosen by a pointer byte: 0 configuration, 1 shunt voltage (10 µV per LSB, two's
 * complement, clipped to the PGA range), 2 bus voltage (bits 15:3 in 4 mV steps, CNVR bit 1, OVF
 * bit 0), 3 power, 4 current, 5 calibration. As in datasheet 8.5.1, current = shunt × CAL / 4096
 * and power = current × bus / 5000, both 0 until the sketch writes a calibration. Setting bit 15
 * of the configuration resets every register.
 *
 * Known limits: no conversion time or averaging (readings follow `busVoltage` and `current`
 * immediately), no noise; CNVR is always set and is not cleared by reading the power register.
 */
export class Ina219 implements I2CDevice {
  /** Voltage on VIN−, V (the load side of the shunt). */
  busVoltage = 5;
  /** Current through the shunt from VIN+ to VIN−, A. */
  current = 0;
  /** Shunt resistor, Ω. */
  shunt = 0.1;
  private readonly regs = new Uint16Array(6);
  private pointer = 0;
  private bytes: number[] = [];
  private out: number[] = [];

  constructor() {
    this.regs[CONFIG] = CONFIG_RESET;
  }

  connect(write: boolean): boolean {
    if (write) this.bytes = [];
    else {
      const v = this.value(this.pointer);
      this.out = [(v >> 8) & 0xff, v & 0xff];
    }
    return true;
  }

  write(byte: number): boolean {
    this.bytes.push(byte);
    if (this.bytes.length === 1) this.pointer = byte % 6;
    else if (this.bytes.length === 3) this.store(this.pointer, (this.bytes[1]! << 8) | byte);
    return true;
  }

  read(): number {
    return this.out.shift() ?? 0;
  }

  private store(reg: number, value: number): void {
    if (reg === CONFIG) {
      if (value & 0x8000) {
        this.regs.fill(0);
        this.regs[CONFIG] = CONFIG_RESET;
      } else this.regs[CONFIG] = value;
    } else if (reg === CALIBRATION) this.regs[CALIBRATION] = value & 0xfffe; // bit 0 is fixed 0
  }

  /** Shunt voltage register (10 µV LSB), clipped to the PGA range. */
  private shuntRaw(): number {
    const range = PGA_RANGE[(this.regs[CONFIG]! >> 11) & 3]!;
    const v = Math.max(-range, Math.min(range, this.current * this.shunt));
    return int16(Math.round(v / 10e-6));
  }

  private value(reg: number): number {
    const brng = (this.regs[CONFIG]! >> 13) & 1 ? 32 : 16;
    const bus = Math.max(0, Math.min(brng, this.busVoltage));
    const busRaw = Math.round(bus / 0.004);
    const shunt = this.shuntRaw();
    const cal = this.regs[CALIBRATION]!;
    const current = int16((shunt * cal) / 4096);
    switch (reg) {
      case SHUNT:
        return shunt & 0xffff;
      case BUS: {
        const range = PGA_RANGE[(this.regs[CONFIG]! >> 11) & 3]!;
        const ovf = Math.abs(this.current * this.shunt) > range ? 1 : 0;
        return ((busRaw << 3) | 0x02 | ovf) & 0xffff;
      }
      case POWER:
        return Math.min(0xffff, Math.trunc((Math.abs(current) * busRaw) / 5000));
      case CURRENT:
        return current & 0xffff;
      default:
        return this.regs[reg]!;
    }
  }
}
