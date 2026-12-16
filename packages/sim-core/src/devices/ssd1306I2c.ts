import type { AvrRunner } from "../avr/AvrRunner";
import { SSD1306_I2C_ADDRESS, Ssd1306 } from "./ssd1306";

export interface Ssd1306I2cPins {
  vcc?: string;
  gnd?: string;
  scl?: string;
  sda?: string;
}

/** The TWI pins of each board (ATmega328P PC4/PC5; ATmega2560 PD1/PD0). */
const TWI_PINS = {
  uno: { sda: "A4", scl: "A5" },
  nano: { sda: "A4", scl: "A5" },
  mega: { sda: "D20", scl: "D21" },
} as const;

/**
 * The common 4-pin (GND, VCC, SCL, SDA) 0.96" 128x64 OLED module: an SSD1306 hard-wired for
 * I2C, its reset tied to power-up. It answers at 0x3C, or 0x3D with the address jumper moved.
 * The module only joins the bus when SDA and SCL go to the board's TWI pins (A4/A5 on the Uno)
 * and VCC and GND are connected; otherwise the sketch's begin() gets no ACK.
 */
export class Ssd1306I2c {
  readonly display = new Ssd1306();
  readonly connected: boolean;

  constructor(
    runner: AvrRunner,
    pins: Ssd1306I2cPins,
    readonly address = SSD1306_I2C_ADDRESS,
  ) {
    const twi = TWI_PINS[runner.board.id];
    this.connected =
      pins.vcc === "high" && pins.gnd === "low" && pins.sda === twi.sda && pins.scl === twi.scl;
    if (this.connected) runner.addI2CDevice(address, this.display);
  }
}
