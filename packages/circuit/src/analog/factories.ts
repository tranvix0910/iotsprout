import { OpAmp, Regulator, type OpAmpParams, type RegulatorParams } from "./devices/behavioral";
import { Bjt, type BjtParams } from "./devices/bjt";
import { Diode, type DiodeParams } from "./devices/diode";
import { Mosfet, type MosfetParams } from "./devices/mosfet";
import { Optocoupler, type OptocouplerParams } from "./devices/optocoupler";
import {
  Capacitor,
  CurrentSource,
  Inductor,
  Resistor,
  VoltageSource,
  type Signal,
} from "./devices/passive";
import { McuPin, ATMEGA328P, type McuPinSpec, type PinDrive } from "./mcu";
import type { BatteryParams } from "./models";

export const resistor = (id: string, a: string, b: string, ohms: number) =>
  new Resistor(id, a, b, ohms);

/** A capacitor; `polarized` makes it an electrolytic with + on `a`. */
export const capacitor = (
  id: string,
  a: string,
  b: string,
  farads: number,
  opts: { polarized?: boolean } = {},
) => new Capacitor(id, a, b, farads, opts.polarized ?? false);

export const inductor = (id: string, a: string, b: string, henries: number) =>
  new Inductor(id, a, b, henries);

/** Voltage source; `volts` may be a function of time in seconds. */
export const vsource = (id: string, pos: string, neg: string, volts: Signal, seriesOhms = 0) =>
  new VoltageSource(id, pos, neg, volts, seriesOhms);

/** Current source pushing `amps` from `from`, through itself, out of `to`. */
export const isource = (id: string, from: string, to: string, amps: number) =>
  new CurrentSource(id, from, to, amps);

export const battery = (id: string, pos: string, neg: string, p: BatteryParams) =>
  new VoltageSource(id, pos, neg, p.volts, p.resistance);

export const diode = (id: string, anode: string, cathode: string, p: DiodeParams) =>
  new Diode(id, anode, cathode, p);

export const bjt = (id: string, collector: string, base: string, emitter: string, p: BjtParams) =>
  new Bjt(id, collector, base, emitter, p);

export const mosfet = (id: string, drain: string, gate: string, source: string, p: MosfetParams) =>
  new Mosfet(id, drain, gate, source, p);

export const opamp = (
  id: string,
  pins: { plus: string; minus: string; out: string; vPos: string; vNeg: string },
  p: OpAmpParams,
) => new OpAmp(id, pins, p);

export const regulator = (
  id: string,
  pins: { input: string; ref: string; output: string },
  p: RegulatorParams,
) => new Regulator(id, pins, p);

export const optocoupler = (
  id: string,
  pins: { anode: string; cathode: string; collector: string; emitter: string },
  p: OptocouplerParams,
) => new Optocoupler(id, pins, p);

export const mcuPin = (id: string, node: string, drive: PinDrive, spec: McuPinSpec = ATMEGA328P) =>
  new McuPin(id, node, drive, spec);
