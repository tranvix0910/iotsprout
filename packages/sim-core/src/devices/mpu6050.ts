import type { I2CDevice } from "../avr/i2c";

/** I2C address with AD0 low (the module's pull-down); 0x69 with AD0 high. */
export const MPU6050_I2C_ADDRESS = 0x68;

// Register map from the MPU-6000/6050 Register Map and Descriptions, rev 4.2.
const GYRO_CONFIG = 0x1b;
const ACCEL_CONFIG = 0x1c;
const ACCEL_XOUT_H = 0x3b;
const SIGNAL_PATH_RESET = 0x68;
const PWR_MGMT_1 = 0x6b;
const WHO_AM_I = 0x75;
const DEVICE_RESET = 0x80;
const SLEEP = 0x40;

const ACCEL_LSB_PER_G = [16384, 8192, 4096, 2048];
const GYRO_LSB_PER_DPS = [131, 65.5, 32.8, 16.4];

const int16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

/**
 * An MPU6050 accelerometer + gyroscope on I2C. The first byte of a write sets the register
 * pointer, later bytes write registers; reads return registers from the pointer, auto-incrementing.
 * Sensor registers (0x3B–0x48) are sampled when a read starts, so a burst read is consistent, as
 * on the chip. While SLEEP is set (the reset state) they keep their last values.
 * Not modelled: FIFO, DMP, interrupts on the INT pin, the auxiliary I2C bus, self-test.
 */
export class Mpu6050 implements I2CDevice {
  /** Acceleration in g along each axis (a board lying flat reads z = 1). */
  accelX = 0;
  accelY = 0;
  accelZ = 1;
  /** Angular rate in °/s around each axis. */
  rotationX = 0;
  rotationY = 0;
  rotationZ = 0;
  /** Die temperature in °C. */
  temperature = 24;
  readonly registers = new Uint8Array(128);
  private pointer = 0;
  private first = false;

  constructor() {
    this.reset();
  }

  connect(write: boolean): boolean {
    this.first = write;
    if (!write) this.sample();
    return true;
  }

  write(byte: number): boolean {
    if (this.first) {
      this.first = false;
      this.pointer = byte & 0x7f;
      return true;
    }
    this.store(this.pointer, byte);
    this.pointer = (this.pointer + 1) & 0x7f;
    return true;
  }

  read(): number {
    const reg = this.pointer;
    const value = this.registers[reg] ?? 0;
    this.pointer = (this.pointer + 1) & 0x7f;
    return value;
  }

  /** True once the sketch has cleared SLEEP in PWR_MGMT_1. */
  get awake(): boolean {
    return ((this.registers[PWR_MGMT_1] ?? 0) & SLEEP) === 0;
  }

  private reset(): void {
    this.registers.fill(0);
    this.registers[PWR_MGMT_1] = SLEEP;
    this.registers[WHO_AM_I] = MPU6050_I2C_ADDRESS;
  }

  private store(reg: number, value: number): void {
    if (reg === WHO_AM_I || (reg >= ACCEL_XOUT_H && reg < ACCEL_XOUT_H + 14)) return; // read-only
    if (reg === PWR_MGMT_1 && value & DEVICE_RESET) return this.reset(); // the bit clears itself
    if (reg === SIGNAL_PATH_RESET) return; // resets the signal paths only; nothing is latched
    this.registers[reg] = value;
  }

  private sample(): void {
    if (!this.awake) return;
    const afs = ((this.registers[ACCEL_CONFIG] ?? 0) >> 3) & 3;
    const fs = ((this.registers[GYRO_CONFIG] ?? 0) >> 3) & 3;
    const a = ACCEL_LSB_PER_G[afs]!;
    const g = GYRO_LSB_PER_DPS[fs]!;
    const words = [
      this.accelX * a,
      this.accelY * a,
      this.accelZ * a,
      (this.temperature - 36.53) * 340, // datasheet: T = raw / 340 + 36.53
      this.rotationX * g,
      this.rotationY * g,
      this.rotationZ * g,
    ];
    words.forEach((w, i) => {
      const v = int16(w) & 0xffff;
      this.registers[ACCEL_XOUT_H + 2 * i] = v >> 8;
      this.registers[ACCEL_XOUT_H + 2 * i + 1] = v & 0xff;
    });
  }
}
