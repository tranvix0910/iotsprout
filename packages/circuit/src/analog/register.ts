import type { Part } from "../schema";
import type { PartDef } from "../parts/types";
import { ANALOG_PARTS } from "./parts";
import type { AnalogGroup } from "./parts/types";

/** Extra palette search words per analog section. */
const KEYWORDS: Record<AnalogGroup, string> = {
  passives: "analog passive",
  semiconductors: "analog semiconductor",
  ics: "analog chip ic",
  power: "analog power source",
};

/** Custom element tag that draws an analog part (`iotsprout-analog-*`, defined by the web app). */
export const analogElement = (type: string) => `iotsprout-analog-${type}`;

/**
 * The analog parts as playground parts. The analog catalog's resistor is left out: the
 * playground already has one, and the analog solver uses its resistance.
 */
export const ANALOG_PART_DEFS: readonly PartDef[] = ANALOG_PARTS.filter(
  (a) => a.type !== "resistor",
).map((a) => ({
  type: a.type,
  element: analogElement(a.type),
  label: a.label,
  keywords: a.keywords ? `${KEYWORDS[a.group]} ${a.keywords}` : KEYWORDS[a.group],
  group: a.group === "power" ? "power" : "analog",
  width: a.width,
  height: a.height,
  pins: a.pins.map((p) => ({ name: p.name, kind: "passive", x: p.x, y: p.y })),
  behaviors: [],
  ...(a.defaults && { defaults: a.defaults as Part["props"] }),
  // A meter's screen goes back to dashes when a run stops.
  ...(a.meter && { live: { reading: "" } }),
  analog: a,
}));
