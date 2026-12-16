/**
 * The ATmega32U4's USB device controller, with a USB host that opens the sketch's CDC serial
 * port, so `Serial` works on the Leonardo and Micro.
 *
 * Only what the Arduino AVR core (USBCore.cpp, CDC.cpp) needs is modelled: bus reset, the
 * SET_CONFIGURATION and SET_CONTROL_LINE_STATE requests on endpoint 0, and bulk transfers on the
 * CDC endpoints. The host takes every IN bank at once and is never busy, so the sketch never
 * waits on it. Register addresses and bits come from avr-libc iom32u4.h.
 *
 * shortcut: no descriptors, SET_ADDRESS or device-to-host control requests; PluggableUSB devices
 * (Keyboard, Mouse) are not enumerated. Upgrade if a lesson needs them.
 */
import type { CPU } from "avr8js";

const USBCON = 0xd8;
const UDCON = 0xe0;
const UDINT = 0xe1;
const UDIEN = 0xe2;
const UDFNUML = 0xe4;
const UDFNUMH = 0xe5;
const UEINTX = 0xe8;
const UENUM = 0xe9;
const UERST = 0xea;
const UECONX = 0xeb;
const UECFG0X = 0xec;
const UECFG1X = 0xed;
const UEIENX = 0xf0;
const UEDATX = 0xf1;
const UEBCLX = 0xf2;
const UEBCHX = 0xf3;
const UEINT = 0xf4;

// USBCON, UDCON
const USBE = 1 << 7;
const FRZCLK = 1 << 5;
const DETACH = 1 << 0;
// UDINT / UDIEN
const SOFI = 1 << 2;
const EORSTI = 1 << 3;
// UEINTX
const TXINI = 1 << 0;
const RXOUTI = 1 << 2;
const RXSTPI = 1 << 3;
const RWAL = 1 << 5;
const FIFOCON = 1 << 7;
/** UEINTX bits the firmware can clear (by writing 0). RWAL is read-only. */
const CLEARABLE = 0xff & ~RWAL;
// UEIENX
const RXSTPE = 1 << 3;
// UECFG0X
const EPDIR_IN = 1 << 0;

const BANK = 64;
const MAX_ENDPOINTS = 7;
const CDC_RX = 2; // CDC_ENDPOINT_OUT in USBDesc.h
/** USB_GEN_vect (10) and USB_COM_vect (11), at two program words per vector. */
const GEN_VECTOR = 20;
const COM_VECTOR = 22;

const SET_CONFIGURATION = [0x00, 0x09, 1, 0, 0, 0, 0, 0];
/** CDC SET_CONTROL_LINE_STATE with DTR and RTS: a terminal has opened the port. */
const OPEN_PORT = [0x21, 0x22, 3, 0, 0, 0, 0, 0];

interface Endpoint {
  ueintx: number;
  ueconx: number;
  cfg0: number;
  cfg1: number;
  ueienx: number;
  /** Bytes in the current bank: written by the sketch (IN) or waiting to be read (OUT, SETUP). */
  bank: number[];
}

const endpoint = (): Endpoint => ({ ueintx: 0, ueconx: 0, cfg0: 0, cfg1: 0, ueienx: 0, bank: [] });

/** An interrupt queued directly; flagMask 0 so avr8js clears nothing when it runs. */
const irq = (address: number) => ({
  address,
  enableRegister: UDIEN,
  enableMask: 0,
  flagRegister: UDIEN,
  flagMask: 0,
});

export class Usb32u4 {
  private eps: Endpoint[] = Array.from({ length: MAX_ENDPOINTS }, endpoint);
  private udint = 0;
  private frame = 0;
  private attached = false;
  /** Control requests the host still has to send, in order. */
  private setups: number[][] = [];
  /** Bytes the host has for the sketch's Serial.read(). */
  private toDevice: number[] = [];
  private readonly gen = irq(GEN_VECTOR);
  private readonly com = irq(COM_VECTOR);

  /** Called with what the sketch sends on its CDC IN endpoint. */
  onData: (bytes: number[]) => void = () => {};

  constructor(
    private readonly cpu: CPU,
    private readonly clockHz: number,
  ) {
    cpu.data[UDCON] = DETACH; // reset value
    const ep = () => this.eps[cpu.data[UENUM]! & 7] ?? endpoint();

    cpu.writeHooks[USBCON] = (value) => {
      cpu.data[USBCON] = value;
      this.checkAttach();
      return true;
    };
    cpu.writeHooks[UDCON] = (value) => {
      cpu.data[UDCON] = value;
      this.checkAttach();
      return true;
    };
    cpu.readHooks[UDINT] = () => this.udint;
    cpu.writeHooks[UDINT] = (value) => {
      this.udint &= value; // flags clear by writing 0
      this.updateGen();
      return true;
    };
    cpu.writeHooks[UDIEN] = (value) => {
      cpu.data[UDIEN] = value;
      this.updateGen();
      return true;
    };
    cpu.readHooks[UDFNUML] = () => this.frame & 0xff;
    cpu.readHooks[UDFNUMH] = () => (this.frame >> 8) & 0x07;

    cpu.readHooks[UEINTX] = () => this.ueintx(ep());
    cpu.writeHooks[UEINTX] = (value) => {
      this.writeUeintx(ep(), value);
      return true;
    };
    cpu.readHooks[UECONX] = () => ep().ueconx;
    cpu.writeHooks[UECONX] = (value) => {
      ep().ueconx = value;
      return true;
    };
    cpu.readHooks[UECFG0X] = () => ep().cfg0;
    cpu.writeHooks[UECFG0X] = (value) => {
      ep().cfg0 = value;
      return true;
    };
    cpu.readHooks[UECFG1X] = () => ep().cfg1;
    cpu.writeHooks[UECFG1X] = (value) => {
      const e = ep();
      e.cfg1 = value;
      this.resetEndpoint(e);
      return true;
    };
    cpu.readHooks[UEIENX] = () => ep().ueienx;
    cpu.writeHooks[UEIENX] = (value) => {
      ep().ueienx = value;
      this.updateCom();
      return true;
    };
    cpu.writeHooks[UERST] = (value) => {
      for (let i = 1; i < MAX_ENDPOINTS; i++)
        if (value & (1 << i)) this.resetEndpoint(this.eps[i]!);
      cpu.data[UERST] = value;
      return true;
    };
    cpu.readHooks[UEDATX] = () => ep().bank.shift() ?? 0;
    cpu.writeHooks[UEDATX] = (value) => {
      const e = ep();
      if (e.bank.length < BANK) e.bank.push(value);
      return true;
    };
    cpu.readHooks[UEBCLX] = () => ep().bank.length & 0xff;
    cpu.readHooks[UEBCHX] = () => 0;
    cpu.readHooks[UEINT] = () =>
      this.eps.reduce((m, e, i) => (e.ueintx & e.ueienx ? m | (1 << i) : m), 0);
  }

  /** Queue text for the sketch's Serial.read(). Delivered a bank at a time once the port is open. */
  write(bytes: number[]): void {
    this.toDevice.push(...bytes);
    this.fillOut();
  }

  /** An IN endpoint (and endpoint 0) starts with a free bank; OUT banks fill when the host sends. */
  private resetEndpoint(e: Endpoint): void {
    const isIn = (e.cfg0 & EPDIR_IN) !== 0;
    e.bank = [];
    e.ueintx = isIn ? TXINI | FIFOCON : e === this.eps[0] ? TXINI : 0;
    if (e === this.eps[CDC_RX]) this.fillOut();
  }

  private ueintx(e: Endpoint): number {
    const isIn = (e.cfg0 & EPDIR_IN) !== 0;
    const rwal = isIn ? e.bank.length < BANK : e.bank.length > 0;
    return (e.ueintx & ~RWAL) | (rwal ? RWAL : 0);
  }

  private writeUeintx(e: Endpoint, value: number): void {
    const before = e.ueintx;
    e.ueintx &= value | ~CLEARABLE;
    const isIn = (e.cfg0 & EPDIR_IN) !== 0;
    const index = this.eps.indexOf(e);
    if (index === 0) {
      // Control endpoint: the host acknowledges status and data stages at once. The next
      // request comes with the next frame, so a request never arrives inside the handler.
      e.ueintx |= TXINI;
    } else if (isIn && before & FIFOCON && !(e.ueintx & FIFOCON)) {
      // Bank released: the host reads it immediately and the bank is free again.
      const sent = e.bank;
      e.bank = [];
      e.ueintx |= TXINI | FIFOCON;
      if (sent.length) this.onData(sent);
    } else if (!isIn && before & FIFOCON && !(e.ueintx & FIFOCON)) {
      e.bank = [];
      if (index === CDC_RX) this.fillOut();
    }
    this.updateCom();
  }

  private checkAttach(): void {
    const d = this.cpu.data;
    const on = !!(d[USBCON]! & USBE) && !(d[USBCON]! & FRZCLK) && !(d[UDCON]! & DETACH);
    if (on === this.attached) return;
    this.attached = on;
    if (!on) return;
    // The host resets the bus, configures the device and opens the port, then sends a start of
    // frame every millisecond (the core flushes Serial on it).
    this.udint |= EORSTI;
    this.setups = [SET_CONFIGURATION, OPEN_PORT];
    this.updateGen();
    const frameCycles = this.clockHz / 1000;
    const sof = () => {
      if (!this.attached) return;
      this.frame = (this.frame + 1) & 0x7ff;
      this.udint |= SOFI;
      this.updateGen();
      this.nextSetup();
      this.cpu.addClockEvent(sof, frameCycles);
    };
    this.cpu.addClockEvent(sof, frameCycles);
  }

  /** Sends the next control request once endpoint 0 is set up and idle. */
  private nextSetup(): void {
    const ep0 = this.eps[0]!;
    if (!this.setups.length || !(ep0.ueienx & RXSTPE) || ep0.ueintx & RXSTPI) return;
    ep0.bank = [...this.setups.shift()!];
    ep0.ueintx |= RXSTPI;
    this.updateCom();
  }

  /** Moves waiting host bytes into the CDC OUT bank when it is free. */
  private fillOut(): void {
    const e = this.eps[CDC_RX]!;
    if (!e.cfg1 || e.bank.length || !this.toDevice.length) return;
    e.bank = this.toDevice.splice(0, BANK);
    e.ueintx |= RXOUTI | FIFOCON;
  }

  private updateGen(): void {
    if (this.udint & (this.cpu.data[UDIEN] ?? 0)) this.cpu.queueInterrupt(this.gen);
    else this.cpu.clearInterrupt(this.gen, false);
  }

  private updateCom(): void {
    const pending = this.eps.some((e) => e.ueintx & e.ueienx & 0x7f);
    if (pending) this.cpu.queueInterrupt(this.com);
    else this.cpu.clearInterrupt(this.com, false);
  }
}
