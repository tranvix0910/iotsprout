import type { Behavior, PartDef } from "../types";
import type { Part } from "../../schema";
import { PCB_BLUE, board, header, hole, led, pin, svg, text } from "./art";

/**
 * Whether channel `n` of a relay module is energized. The input stage is an optocoupler: with
 * `trigger` "low" (the usual jumper setting) current flows from VCC into a LOW IN; with "high"
 * a HIGH IN drives it to GND. The circuit model reports both as `low<n>`/`high<n>`.
 */
export const relayModuleOn = (part: Part, n: number) =>
  part.props[`${part.props.trigger === "high" ? "high" : "low"}${n}`] === true;

function relayModule(channels: 1 | 2): PartDef {
  const width = 110;
  const height = channels === 1 ? 60 : 110;
  const inputs = [
    pin("VCC", "power", 0, channels === 1 ? 10 : 30),
    pin("GND", "ground", 0, channels === 1 ? 20 : 40),
    ...Array.from({ length: channels }, (_, i) =>
      pin(`IN${i + 1}`, "digital", 0, (channels === 1 ? 30 : 50) + i * 10),
    ),
  ];
  const contacts = Array.from({ length: channels }, (_, i) => {
    const top = 10 + i * 50;
    return [
      pin(`NO${i + 1}`, "passive", width, top + 10),
      pin(`COM${i + 1}`, "passive", width, top + 20),
      pin(`NC${i + 1}`, "passive", width, top + 30),
    ];
  }).flat();
  const behaviors: Behavior[] = [];
  const defaults: Part["props"] = { trigger: "low" };
  for (let n = 1; n <= channels; n++) {
    behaviors.push(
      { kind: "load", signal: "VCC", ground: `IN${n}`, channel: `low${n}` },
      { kind: "load", signal: `IN${n}`, ground: "GND", channel: `high${n}` },
      { kind: "link", a: `COM${n}`, b: `NO${n}`, closed: (p) => relayModuleOn(p, n) },
      { kind: "link", a: `COM${n}`, b: `NC${n}`, closed: (p) => !relayModuleOn(p, n) },
    );
    Object.assign(defaults, { [`low${n}`]: false, [`high${n}`]: false });
  }
  const live: Record<string, boolean> = { ledPower: false };
  for (let n = 1; n <= channels; n++) live[`energized${n}`] = false;
  const type = `relay-module-${channels}`;
  const relayArt = (n: number) => {
    const top = 6 + (n - 1) * 50;
    const y = (k: number) => top + 10 * k + 4;
    return (
      // A KS2E-style sealed relay, its LED, and the switch drawn on the terminal block.
      `<rect x="34" y="${top}" width="44" height="40" rx="2" fill="#2f5fb3" stroke="#18356b"/>` +
      text(56, top + 17, "KS2E-M-DC5", 5.5) +
      text(56, top + 26, "5VDC", 5.5) +
      led(26, top + 34, "#ff3b30", `energized${n}`) +
      `<rect x="84" y="${top + 6}" width="18" height="30" rx="1" fill="#2a7de1" stroke="#18356b"/>` +
      `<circle cx="90" cy="${y(1)}" r="1.6" fill="#fff"/><circle cx="90" cy="${y(2)}" r="1.6" fill="#fff"/><circle cx="90" cy="${y(3)}" r="1.6" fill="#fff"/>` +
      `<line data-show="energized${n}" style="display:none" x1="90" y1="${y(2)}" x2="96" y2="${y(1)}" stroke="#fff" stroke-width="1.5"/>` +
      `<line data-hide="energized${n}" x1="90" y1="${y(2)}" x2="96" y2="${y(3)}" stroke="#fff" stroke-width="1.5"/>`
    );
  };
  return {
    type,
    element: `iotsprout-${type}`,
    label: `Relay module (${channels} channel${channels > 1 ? "s" : ""})`,
    keywords: "relay switch module optocoupler ks2e mains load",
    group: "output",
    width,
    height,
    pins: [...inputs, ...contacts],
    behaviors,
    defaults,
    model: "relay-module",
    live,
    draw: () =>
      svg(
        width,
        height,
        board(width, height, PCB_BLUE) +
          hole(24, 8, 3) +
          hole(24, height - 8, 3) +
          Array.from({ length: channels }, (_, i) => relayArt(i + 1)).join("") +
          led(14, height - 16, "#22c55e", "ledPower") +
          text(14, height - 6, "PWR", 4.5) +
          header(inputs, "left") +
          contacts.map((p) => text(p.x - 10, p.y + 2, p.name, 4, "#fff", "end")).join(""),
      ),
  };
}

export const relayModule1 = relayModule(1);
export const relayModule2 = relayModule(2);
