import { BREADBOARD_FULL, BREADBOARD_MINI, type BreadboardDef } from "../breadboard";
import { logicPart, type LogicPartDef } from "./parts";

/*
 * Original SVG drawings for the logic parts and breadboards, as markup strings so they stay
 * free of the DOM. Sizes match the part definitions, so pin positions line up with the art.
 */

const INK = "#1f2933";
const PAPER = "#ffffff";
const LEAD = `stroke="${INK}" stroke-width="2"`;
const BODY = `fill="${PAPER}" stroke="${INK}" stroke-width="2"`;
const FONT = `font-family="Arial, sans-serif" fill="${INK}"`;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** Leads from each pin to the body edge (inputs) or from the body to the pin (outputs). */
function leads(def: LogicPartDef, inEnd: number, outStart: number): string {
  return def.pins
    .map((p) =>
      p.x === 0
        ? `<line x1="0" y1="${p.y}" x2="${inEnd}" y2="${p.y}" ${LEAD}/>`
        : `<line x1="${outStart}" y1="${p.y}" x2="${p.x}" y2="${p.y}" ${LEAD}/>`,
    )
    .join("");
}

const bubble = (x: number, y: number) => `<circle cx="${x + 3}" cy="${y}" r="3" ${BODY}/>`;

function drawGate(def: LogicPartDef): string {
  const kind = def.type.split("-")[1]!;
  const h = def.height;
  const top = 4;
  const bottom = h - 4;
  const mid = h / 2;
  const inverted = kind === "not" || kind.startsWith("n") || kind === "xnor";
  let shape: string;
  let end: number;
  if (kind === "not") {
    shape = `<path d="M14,${mid - 12} L42,${mid} L14,${mid + 12} Z" ${BODY}/>`;
    end = 42;
  } else if (kind.endsWith("and")) {
    const r = (bottom - top) / 2;
    shape = `<path d="M14,${top} H28 A${r},${r} 0 0 1 28,${bottom} H14 Z" ${BODY}/>`;
    end = 28 + r;
  } else {
    // OR family: concave back, two curves meeting in a point.
    shape = `<path d="M12,${top} Q22,${mid} 12,${bottom} Q38,${bottom} 48,${mid} Q38,${top} 12,${top} Z" ${BODY}/>`;
    if (kind.startsWith("x"))
      shape += `<path d="M7,${top} Q17,${mid} 7,${bottom}" fill="none" ${LEAD}/>`;
    end = 48;
  }
  const out = inverted ? end + 6 : end;
  return svg(
    def.width,
    h,
    leads(def, kind === "not" || kind.endsWith("and") ? 14 : 16, out) +
      shape +
      (inverted ? bubble(end, mid) : ""),
  );
}

function drawFlipFlop(def: LogicPartDef): string {
  const labels = def.pins
    .map((p) => {
      const left = p.x === 0;
      const text = p.name === "QN" ? "Q̅" : p.name === "CLK" ? "" : p.name;
      return `<text x="${left ? 15 : 45}" y="${p.y + 4}" font-size="10" text-anchor="${left ? "start" : "end"}" ${FONT}>${text}</text>`;
    })
    .join("");
  const clk = def.pins.find((p) => p.name === "CLK")!.y;
  const triangle = `<path d="M10,${clk - 5} L17,${clk} L10,${clk + 5}" fill="none" ${LEAD}/>`;
  return svg(
    def.width,
    def.height,
    leads(def, 10, 50) +
      `<rect x="10" y="4" width="40" height="${def.height - 8}" ${BODY}/>` +
      labels +
      triangle,
  );
}

function drawIc(def: LogicPartDef): string {
  const w = def.width;
  const legs = def.pins
    .map(
      (p) => `<rect x="${p.x - 2}" y="${p.y === 0 ? 0 : 24}" width="4" height="6" fill="#9aa5b1"/>`,
    )
    .join("");
  const name = def.label.split(" ")[0]!;
  return svg(
    w,
    def.height,
    legs +
      `<rect x="3" y="5" width="${w - 6}" height="20" rx="2" fill="#2d3239"/>` +
      `<path d="M3,11 A4,4 0 0 1 3,19 Z" fill="#596170"/>` +
      `<circle cx="10" cy="21" r="1.5" fill="#cbd2d9"/>` +
      `<text x="${w / 2}" y="18" font-size="7" text-anchor="middle" font-family="Arial, sans-serif" fill="#e4e7eb">${name}</text>`,
  );
}

function drawBreadboard(bb: BreadboardDef): string {
  const holes = bb.holes
    .map((h) => `<rect x="${h.x - 2}" y="${h.y - 2}" width="4" height="4" fill="#3e4c59"/>`)
    .join("");
  const ys = [...new Set(bb.holes.filter((h) => /^[tb][pn]/.test(h.name)).map((h) => h.y))];
  // Rail lines: red next to +, blue next to −.
  const rails = bb.holes
    .filter((h) => /^[tb][pn]1$/.test(h.name))
    .map((h) => {
      const plus = h.name[1] === "p";
      const y = h.name[0] === "t" ? (plus ? h.y + 5 : h.y - 5) : plus ? h.y - 5 : h.y + 5;
      return `<line x1="20" y1="${y}" x2="${bb.width - 20}" y2="${y}" stroke="${plus ? "#d64545" : "#2f6fd6"}" stroke-width="1"/>`;
    })
    .join("");
  const e = bb.holes.find((h) => h.name === "e1")!.y;
  return svg(
    bb.width,
    bb.height,
    `<rect x="0" y="0" width="${bb.width}" height="${bb.height}" rx="4" fill="#f5f3ee" stroke="#c9c4b8"/>` +
      `<rect x="4" y="${e + 12}" width="${bb.width - 8}" height="6" fill="#dedad0"/>` +
      (ys.length ? rails : "") +
      holes,
  );
}

const junction = () => svg(20, 20, `<circle cx="10" cy="10" r="3.5" fill="${INK}"/>`);

/** SVG markup for a logic part or breadboard type. */
export function drawPart(type: string): string {
  const def = logicPart(type);
  if (!def) throw new Error(`no drawing for part type ${type}`);
  if (type === "breadboard-full") return drawBreadboard(BREADBOARD_FULL);
  if (type === "breadboard-mini") return drawBreadboard(BREADBOARD_MINI);
  if (type === "wire-junction") return junction();
  if (type.endsWith("-flipflop")) return drawFlipFlop(def);
  if (type.startsWith("logic-")) return drawGate(def);
  return drawIc(def);
}
