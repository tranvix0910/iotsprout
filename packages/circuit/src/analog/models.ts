/**
 * Device parameters, each from the manufacturer's datasheet named beside it (25 °C, typical
 * values unless noted). Where a datasheet gives only a range, the value used is inside it.
 */
import type { OpAmpParams, RegulatorParams } from "./devices/behavioral";
import type { BjtParams } from "./devices/bjt";
import { diodeFromPoints, type DiodeParams } from "./devices/diode";
import type { MosfetParams } from "./devices/mosfet";
import type { OptocouplerParams } from "./devices/optocoupler";

export type DiodeModel = "generic" | "1N4007" | "1N4148" | "1N5817" | "1N5819" | "1N4733";

export const DIODES: Record<DiodeModel, DiodeParams> = {
  /** Textbook silicon junction: Is = 10 fA, n = 1 (about 0.65 V at 1 mA). */
  generic: { is: 1e-14, n: 1 },
  /** Typical forward curve: about 0.70 V at 10 mA and 0.93 V at 1 A (VF max 1.1 V at 1 A). */
  "1N4007": diodeFromPoints(0.7, 0.01, 0.93, 1),
  /** About 0.62 V at 1 mA and 0.72 V at 5 mA (VF max 1 V at 10 mA). */
  "1N4148": diodeFromPoints(0.62, 0.001, 0.72, 0.005),
  /** Schottky, typical curve about 0.30 V at 0.1 A and 0.40 V at 1 A (VF max 0.45 V at 1 A). */
  "1N5817": diodeFromPoints(0.3, 0.1, 0.4, 1),
  /** Schottky, typical curve about 0.40 V at 0.1 A and 0.50 V at 1 A (VF max 0.6 V at 1 A). */
  "1N5819": diodeFromPoints(0.4, 0.1, 0.5, 1),
  /** 1 W Zener: VZ 5.1 V at IZT 49 mA, ZZT 7 Ω; forward about 0.75 V at 10 mA (VF max 1.2 V at 200 mA). */
  "1N4733": { ...diodeFromPoints(0.75, 0.01, 0.95, 0.2), zener: { vz: 5.1, izt: 0.049, zzt: 7 } },
};

/**
 * 5 mm indicator LEDs, for the playground's LED parts when a circuit is solved in analog.
 * Two points from the typical forward curves of 5 mm datasheets (Kingbright L-53 family):
 * red, orange and yellow (GaAsP/AlInGaP) about 1.75 V at 1 mA and 2.0 V at 20 mA; green
 * (GaP) 1.85 V and 2.2 V; blue, white and purple (InGaN) 2.65 V and 3.2 V.
 */
export const LEDS: Record<string, DiodeParams> = {
  red: diodeFromPoints(1.75, 0.001, 2.0, 0.02),
  orange: diodeFromPoints(1.75, 0.001, 2.0, 0.02),
  yellow: diodeFromPoints(1.75, 0.001, 2.05, 0.02),
  green: diodeFromPoints(1.85, 0.001, 2.2, 0.02),
  blue: diodeFromPoints(2.65, 0.001, 3.2, 0.02),
  white: diodeFromPoints(2.65, 0.001, 3.2, 0.02),
  purple: diodeFromPoints(2.65, 0.001, 3.2, 0.02),
};

/**
 * BPW34 PIN photodiode: 50 µA at 1 klx (VR = 5 V, illuminant A) and an open-circuit voltage of
 * 350 mV at that light, which gives Is = 50 µA / e^(0.35 V / VT).
 */
export const PHOTODIODE_AMPS_PER_LUX = 50e-9;
export const PHOTODIODE: DiodeParams = { is: 6.6e-11, n: 1 };

/** An LED counts as lit above this forward current (a 5 mm LED is visible from about 0.5 mA). */
export const LED_LIT_AMPS = 0.5e-3;

export type BjtModel = "2N2222" | "2N3055" | "2N3906" | "BC547" | "BC557";

export const BJTS: Record<BjtModel, BjtParams> = {
  /** hFE 100–300 at 150 mA, VCE(sat) ≤ 0.3 V at 150 mA / 15 mA. */
  "2N2222": { polarity: "npn", is: 1e-14, bf: 200, br: 3 },
  /** Power NPN (TO-3): hFE 20–70 at 4 A. */
  "2N3055": { polarity: "npn", is: 5e-12, bf: 45, br: 2 },
  /** hFE 100–300 at 10 mA, VCE(sat) ≤ 0.25 V at 10 mA / 1 mA. */
  "2N3906": { polarity: "pnp", is: 1e-14, bf: 180, br: 4 },
  /** hFE 110–800 across gain groups A–C; group B is 200–450. */
  BC547: { polarity: "npn", is: 2e-14, bf: 290, br: 5 },
  /** PNP complement of the BC547, hFE 125–800; group B is 220–475. */
  BC557: { polarity: "pnp", is: 2e-14, bf: 250, br: 5 },
};

export type MosfetModel = "2N7000" | "IRF540" | "IRF9540" | "FQP27P06";

/** K is chosen so 1/(K·(VGS − Vth)) is the typical RDS(on) at the datasheet's test VGS. */
export const MOSFETS: Record<MosfetModel, MosfetParams> = {
  /** VGS(th) 0.8–3 V (2.1 typ), RDS(on) 1.2 Ω typ at VGS = 10 V. */
  "2N7000": { polarity: "n", vth: 2.1, k: 1 / (1.2 * 7.9) },
  /** VGS(th) 2–4 V, RDS(on) ≤ 77 mΩ at VGS = 10 V (55 mΩ used). */
  IRF540: { polarity: "n", vth: 3, k: 1 / (0.055 * 7) },
  /** P-channel, VGS(th) −2 to −4 V, RDS(on) ≤ 0.2 Ω at VGS = −10 V (0.15 Ω used). */
  IRF9540: { polarity: "p", vth: 3, k: 1 / (0.15 * 7) },
  /** P-channel, VGS(th) −2 to −4 V, RDS(on) ≤ 70 mΩ at VGS = −10 V (55 mΩ used). */
  FQP27P06: { polarity: "p", vth: 3, k: 1 / (0.055 * 7) },
};

export type OpAmpModel = "ideal" | "LM324" | "LM358" | "LM741" | "TL072";

export const OPAMPS: Record<OpAmpModel, OpAmpParams> = {
  /** Gain 10⁶, rail-to-rail output, almost no output resistance. */
  ideal: { gain: 1e6, rout: 1e-3, headroomHigh: 0, headroomLow: 0 },
  /** AVOL 100 V/mV; output swings from about 5 mV to VCC − 1.5 V. */
  LM324: { gain: 1e5, rout: 50, headroomHigh: 1.5, headroomLow: 0.005 },
  /** Same output stage as the LM324. */
  LM358: { gain: 1e5, rout: 50, headroomHigh: 1.5, headroomLow: 0.005 },
  /** AVOL 200 V/mV, output ±14 V typ at ±15 V into 10 kΩ, about 75 Ω open-loop output. */
  LM741: { gain: 2e5, rout: 75, headroomHigh: 1, headroomLow: 1 },
  /** AVOL 200 V/mV, output ±13.5 V typ at ±15 V into 10 kΩ. */
  TL072: { gain: 2e5, rout: 50, headroomHigh: 1.5, headroomLow: 1.5 },
};

export type RegulatorModel = "7805" | "7812" | "7905" | "LM317";

export const REGULATORS: Record<RegulatorModel, RegulatorParams> = {
  /** 4.8–5.2 V, dropout 2 V typ at 1 A, quiescent current 5 mA typ. */
  "7805": { polarity: "positive", vout: 5, dropout: 2, iref: 0.005, rout: 0.02 },
  /** 11.5–12.5 V, dropout 2 V typ, quiescent current 5.1 mA typ. */
  "7812": { polarity: "positive", vout: 12, dropout: 2, iref: 0.0051, rout: 0.03 },
  /** −4.8 to −5.2 V, dropout 1.1 V typ at 1 A, quiescent current 3 mA typ. */
  "7905": { polarity: "negative", vout: 5, dropout: 1.1, iref: 0.003, rout: 0.02 },
  /** VREF 1.25 V from OUT to ADJ, IADJ 50 µA, dropout about 1.7 V at 1 A (typical curve). */
  LM317: { polarity: "positive", vout: 1.25, dropout: 1.7, iref: 50e-6, rout: 0.01 },
};

export type OptocouplerModel = "4N25" | "PC817";

export const OPTOCOUPLERS: Record<OptocouplerModel, OptocouplerParams> = {
  /** CTR ≥ 20 % at IF = 10 mA (50 % used); VF about 1.15 V at 10 mA, 1.3 V at 50 mA. */
  "4N25": {
    led: diodeFromPoints(1.15, 0.01, 1.3, 0.05),
    ctr: 0.5,
    transistor: { is: 1e-14, bf: 300, br: 5 },
  },
  /** CTR 50–600 % at IF = 5 mA by rank (100 % used); VF 1.2 V typ at 20 mA. */
  PC817: {
    led: diodeFromPoints(1.1, 0.005, 1.2, 0.02),
    ctr: 1,
    transistor: { is: 1e-14, bf: 300, br: 5 },
  },
};

export interface BatteryParams {
  volts: number;
  /** Internal resistance, Ω. */
  resistance: number;
}

export type BatteryModel = "9V" | "AA" | "CR2032";

/** Fresh cells; internal resistance from alkaline and lithium coin-cell datasheets. */
export const BATTERIES: Record<BatteryModel, BatteryParams> = {
  "9V": { volts: 9, resistance: 1.7 },
  AA: { volts: 1.5, resistance: 0.15 },
  CR2032: { volts: 3, resistance: 15 },
};
