import type { AVRTWI, TWIEventHandler } from "avr8js";

/** A device on the I2C bus. Return false from `connect` to NACK the address. */
export interface I2CDevice {
  connect?(write: boolean): boolean;
  write?(byte: number): boolean;
  read?(): number;
  stop?(): void;
}

/** Routes the AVR's TWI peripheral to devices by 7-bit address. */
export class I2CBus implements TWIEventHandler {
  private devices = new Map<number, I2CDevice>();
  private active: I2CDevice | undefined;

  constructor(private readonly twi: AVRTWI) {
    twi.eventHandler = this;
  }

  add(address: number, device: I2CDevice): void {
    this.devices.set(address, device);
  }

  start(): void {
    this.twi.completeStart();
  }

  stop(): void {
    this.active?.stop?.();
    this.active = undefined;
    this.twi.completeStop();
  }

  connectToSlave(addr: number, write: boolean): void {
    const device = this.devices.get(addr);
    const ack = device ? (device.connect?.(write) ?? true) : false;
    this.active = ack ? device : undefined;
    this.twi.completeConnect(ack);
  }

  writeByte(value: number): void {
    this.twi.completeWrite(this.active?.write?.(value) ?? false);
  }

  readByte(): void {
    this.twi.completeRead(this.active?.read?.() ?? 0xff);
  }
}
