/**
 * Drawing helpers for the analog parts. Every shape here is drawn from scratch for this
 * project: simple package outlines with legs ending exactly on the pin positions.
 */

const escapeText = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function svgDoc(width: number, height: number, body: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">${body}</svg>`
  );
}

export function text(
  x: number,
  y: number,
  s: string,
  size = 6,
  fill = "#fff",
  anchor = "middle",
): string {
  return (
    `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" fill="${fill}" ` +
    `text-anchor="${anchor}">${escapeText(s)}</text>`
  );
}

export const line = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = "#9a9a9a",
  width = 1.6,
) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;

const SI = [
  [1e9, "G"],
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
] as const;

/** 4700 → "4.7k", 1e-7 → "100n". */
export function formatSi(value: number, unit: string): string {
  if (!Number.isFinite(value) || value === 0) return `${value}${unit}`;
  const [scale, prefix] = SI.find(([s]) => Math.abs(value) >= s * 0.9995) ?? SI[SI.length - 1]!;
  const scaled = Number((value / scale).toPrecision(3));
  return `${scaled}${prefix}${unit}`;
}

const PREFIX: Record<string, number> = {
  G: 1e9,
  M: 1e6,
  k: 1e3,
  K: 1e3,
  "": 1,
  m: 1e-3,
  u: 1e-6,
  µ: 1e-6,
  μ: 1e-6,
  n: 1e-9,
  p: 1e-12,
};

/** "4.7k", "4k7", "100 nF" or "1e-7" as a number; undefined when it is not a value in `unit`. */
export function parseSi(input: string, unit: string): number | undefined {
  let s = input.trim().replace(",", ".").replace(/\s+/g, "");
  if (unit && s.endsWith(unit)) s = s.slice(0, -unit.length);
  // The markings printed on parts put the prefix where the decimal point goes: 4k7, 2n2.
  const m =
    /^([+-]?\d+)([GMkKmuµμnp])(\d+)$/.exec(s) ??
    /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([GMkKmuµμnp]?)$/.exec(s);
  if (!m) return undefined;
  const value = Number(m[3] === undefined ? m[1] : `${m[1]}.${m[3]}`) * PREFIX[m[2]!]!;
  return Number.isFinite(value) ? Number(value.toPrecision(12)) : undefined;
}

/** What a meter's screen shows: dashes until the circuit runs, OL above 600 V or 10 A. */
export function meterText(reading: unknown, unit: "V" | "A"): string {
  if (typeof reading !== "number" || !Number.isFinite(reading)) return "----";
  const abs = Math.abs(reading);
  if (abs > (unit === "V" ? 600 : 10)) return "OL";
  const show = (v: number, u: string) =>
    `${v.toFixed(Math.abs(v) < 9.995 ? 2 : Math.abs(v) < 99.95 ? 1 : 0)} ${u}`;
  if (unit === "V")
    return abs < 5e-4 ? "0.00 V" : abs < 0.9995 ? show(reading * 1e3, "mV") : show(reading, "V");
  if (abs < 5e-9) return "0.00 mA";
  if (abs < 0.9995e-3) return show(reading * 1e6, "µA");
  return abs < 0.9995 ? show(reading * 1e3, "mA") : show(reading, "A");
}

const BAND_COLORS = [
  "black",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "violet",
  "grey",
  "white",
] as const;
export const BAND_HEX: Record<string, string> = {
  black: "#1b1b1b",
  brown: "#7a4a24",
  red: "#d12a2a",
  orange: "#ef8a1c",
  yellow: "#f2d21b",
  green: "#2f9a42",
  blue: "#2c5fd1",
  violet: "#8a3fbf",
  grey: "#8d8d8d",
  white: "#f4f4f4",
  gold: "#c9a227",
  silver: "#c7c7c7",
};

/** The four colour bands of a 5 % resistor: two digits, multiplier, tolerance. */
export function resistorBands(ohms: number): string[] {
  if (!(ohms > 0) || !Number.isFinite(ohms)) return ["black", "black", "black", "gold"];
  let exponent = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exponent);
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exponent += 1;
  }
  const multiplier =
    exponent === -2
      ? "silver"
      : exponent === -1
        ? "gold"
        : (BAND_COLORS[Math.min(Math.max(exponent, 0), 9)] ?? "black");
  return [BAND_COLORS[Math.floor(digits / 10)]!, BAND_COLORS[digits % 10]!, multiplier, "gold"];
}

/** Axial two-lead part 60 × 14 with leads on both ends at y = 7. */
export function axial(body: string, fill: string, extras = ""): string {
  return svgDoc(
    60,
    14,
    line(0, 7, 16, 7) +
      line(44, 7, 60, 7) +
      `<rect x="14" y="1.5" width="32" height="11" rx="${body === "resistor" ? 4 : 2}" fill="${fill}"/>` +
      extras,
  );
}

export function resistorSvg(ohms: number): string {
  const bands = resistorBands(ohms)
    .map(
      (c, k) =>
        `<rect data-band="${c}" x="${[19, 24, 29, 38][k]}" y="1.5" width="3" height="11" fill="${BAND_HEX[c]}"/>`,
    )
    .join("");
  return axial("resistor", "#d8bf8a", bands);
}

/** Diode body with the cathode band at the right (pin K). */
export function diodeSvg(fill: string, band: string, label: string, labelFill = "#ddd"): string {
  return axial(
    "diode",
    fill,
    `<rect x="38" y="1.5" width="4" height="11" fill="${band}"/>` +
      text(27, 9.5, label, 5, labelFill),
  );
}

export function inductorSvg(henries: number): string {
  const coil = Array.from(
    { length: 6 },
    (_, k) =>
      `<ellipse cx="${18 + k * 4.8}" cy="7" rx="2.6" ry="5.5" fill="none" stroke="#b5651d" stroke-width="1.4"/>`,
  ).join("");
  return svgDoc(
    60,
    14,
    line(0, 7, 16, 7) +
      line(44, 7, 60, 7) +
      `<rect x="14" y="3" width="32" height="8" rx="2" fill="#2e3b2e"/>` +
      coil +
      `<title>${formatSi(henries, "H")}</title>`,
  );
}

/** Ceramic disc capacitor, 24 × 40, leads to pins 1 (x 7) and 2 (x 17) at the bottom. */
export function ceramicSvg(farads: number): string {
  return svgDoc(
    24,
    40,
    line(7, 18, 7, 40) +
      line(17, 18, 17, 40) +
      `<circle cx="12" cy="11" r="10.5" fill="#d07a2d"/>` +
      `<circle cx="9" cy="8" r="3" fill="#e39a55"/>` +
      text(12, 13, formatSi(farads, "F"), 5.5, "#3a1d05"),
  );
}

/** Radial electrolytic, 26 × 52: + lead at x 8, − lead at x 18, stripe on the − side. */
export function electrolyticSvg(farads: number): string {
  return svgDoc(
    26,
    52,
    line(8, 34, 8, 52) +
      line(18, 34, 18, 52) +
      `<rect x="2" y="1" width="22" height="34" rx="3" fill="#23466f"/>` +
      `<rect x="16" y="1" width="6" height="34" fill="#9fb4cc"/>` +
      text(19, 9, "−", 6, "#23466f") +
      text(19, 30, "−", 6, "#23466f") +
      `<rect x="2" y="1" width="22" height="3" rx="1.5" fill="#c9ced6"/>` +
      text(9, 21, formatSi(farads, "F"), 4.5, "#fff"),
  );
}

/** TO-92 package seen from the flat face, 30 × 46; legs at x 7, 15, 23. */
export function to92Svg(label: string, pins: readonly string[]): string {
  return svgDoc(
    30,
    46,
    line(7, 24, 7, 46) +
      line(15, 24, 15, 46) +
      line(23, 24, 23, 46) +
      `<path d="M3 25 V11 Q3 2 15 2 Q27 2 27 11 V25 Z" fill="#222"/>` +
      text(15, 13, label, 4.6) +
      pins.map((p, k) => text(7 + k * 8, 22, p, 4, "#bbb")).join(""),
  );
}

/** TO-220 package, 40 × 74: metal tab with hole, body, legs at x 10, 20, 30. */
export function to220Svg(label: string, pins: readonly string[]): string {
  return svgDoc(
    40,
    74,
    line(10, 44, 10, 74, "#b8b8b8", 2.2) +
      line(20, 44, 20, 74, "#b8b8b8", 2.2) +
      line(30, 44, 30, 74, "#b8b8b8", 2.2) +
      `<rect x="3" y="0" width="34" height="18" rx="1" fill="#bfc3c7"/>` +
      `<circle cx="20" cy="8" r="4" fill="#5b6166"/>` +
      `<rect x="3" y="15" width="34" height="30" rx="1" fill="#1f1f1f"/>` +
      text(20, 29, label, 5.5) +
      pins.map((p, k) => text(10 + k * 10, 41, p, 3.6, "#bbb")).join(""),
  );
}

/** TO-3 metal can for power transistors, 70 × 50: base and emitter legs below, case is the collector. */
export function to3Svg(label: string): string {
  return svgDoc(
    70,
    50,
    line(35, 0, 35, 6) +
      line(25, 36, 25, 50) +
      line(45, 36, 45, 50) +
      `<ellipse cx="35" cy="22" rx="34" ry="16" fill="#c3c7cb"/>` +
      `<circle cx="7" cy="22" r="3" fill="#7c8288"/>` +
      `<circle cx="63" cy="22" r="3" fill="#7c8288"/>` +
      `<circle cx="35" cy="22" r="12" fill="#d7dadd" stroke="#9aa0a6"/>` +
      text(35, 24, label, 5.5, "#222") +
      text(25, 34, "B", 4, "#333") +
      text(45, 34, "E", 4, "#333") +
      text(40, 6, "C", 4, "#333"),
  );
}

/** DIP package, pins 1…n/2 along the bottom left to right, the rest along the top right to left. */
export function dipGeometry(count: number): {
  width: number;
  height: number;
  pins: { x: number; y: number }[];
} {
  const side = count / 2;
  const width = side * 10;
  const height = 36;
  const pins = Array.from({ length: count }, (_, k) =>
    k < side ? { x: 5 + k * 10, y: height } : { x: 5 + (count - 1 - k) * 10, y: 0 },
  );
  return { width, height, pins };
}

export function dipSvg(count: number, label: string): string {
  const { width, height, pins } = dipGeometry(count);
  const legs = pins
    .map(
      (p) =>
        `<rect x="${p.x - 2}" y="${p.y === 0 ? 0 : height - 7}" width="4" height="7" fill="#b8b8b8"/>`,
    )
    .join("");
  return svgDoc(
    width,
    height,
    legs +
      `<rect x="0.5" y="6" width="${width - 1}" height="${height - 12}" rx="1.5" fill="#262626"/>` +
      `<path d="M0.5 14 A4 4 0 0 1 0.5 22" fill="#4a4a4a"/>` +
      `<circle cx="5" cy="25" r="1.3" fill="#4a4a4a"/>` +
      text(width / 2, height / 2 + 2, label, Math.min(5.5, (width - 4) / (label.length * 0.62))),
  );
}

/** Op-amp symbol, 60 × 50: IN− (0, 15), IN+ (0, 35), OUT (60, 25), V+ (30, 0), V− (30, 50). */
export function opampSymbolSvg(label: string): string {
  return svgDoc(
    60,
    50,
    line(0, 15, 10, 15, "#555") +
      line(0, 35, 10, 35, "#555") +
      line(52, 25, 60, 25, "#555") +
      line(30, 0, 30, 14.5, "#555") +
      line(30, 35.5, 30, 50, "#555") +
      `<path d="M10 5 L10 45 L52 25 Z" fill="#fdfdfd" stroke="#333" stroke-width="1.5" stroke-linejoin="round"/>` +
      text(14, 17, "−", 7, "#333", "start") +
      text(14, 37.5, "+", 7, "#333", "start") +
      text(26, 27.5, label, 5, "#333"),
  );
}

/** 9 V block, 46 × 80, snap terminals on top: + at x 14, − at x 32. */
export function battery9vSvg(): string {
  return svgDoc(
    46,
    80,
    `<rect x="9" y="0" width="10" height="8" rx="1" fill="#c9c9c9"/>` +
      `<path d="M27 4 L29.5 0 H34.5 L37 4 L34.5 8 H29.5 Z" fill="#c9c9c9"/>` +
      `<rect x="1" y="7" width="44" height="73" rx="3" fill="#2a2a2a"/>` +
      `<rect x="1" y="7" width="44" height="18" rx="3" fill="#b8862b"/>` +
      text(23, 50, "9V", 12) +
      text(14, 20, "+", 8, "#2a2a2a") +
      text(32, 20, "−", 8, "#2a2a2a"),
  );
}

/** AA cell in a holder, 90 × 26: − lead at the left, + lead at the right. */
export function batteryAaSvg(): string {
  return svgDoc(
    90,
    26,
    line(0, 13, 10, 13, "#d33", 1.6) +
      line(80, 13, 90, 13, "#d33", 1.6) +
      `<rect x="8" y="2" width="74" height="22" rx="2" fill="#3a3a3a"/>` +
      `<rect x="13" y="5" width="60" height="16" rx="2" fill="#1d1d1d"/>` +
      `<rect x="55" y="5" width="18" height="16" rx="2" fill="#c27a2c"/>` +
      `<rect x="73" y="9" width="3" height="8" fill="#c9c9c9"/>` +
      text(36, 15.5, "AA 1.5V", 6) +
      text(4, 10, "−", 6, "#555") +
      text(86, 10, "+", 6, "#555"),
  );
}

/** CR2032 coin cell, 44 × 50: + lead at x 14, − lead at x 30. */
export function coinCellSvg(): string {
  return svgDoc(
    44,
    50,
    line(14, 36, 14, 50) +
      line(30, 36, 30, 50) +
      `<circle cx="22" cy="20" r="19" fill="#b9bec4"/>` +
      `<circle cx="22" cy="20" r="15" fill="#d5d9dd"/>` +
      text(22, 19, "CR2032", 6, "#333") +
      text(22, 27, "3V  +", 5, "#333"),
  );
}

/** Bench instrument box, 100 × 64, with two binding posts at the bottom (x 35 and 65). */
export function benchSvg(
  screen: string,
  postA: string,
  postB: string,
  labels: [string, string],
): string {
  return svgDoc(
    100,
    64,
    line(35, 52, 35, 64, "#444", 2) +
      line(65, 52, 65, 64, "#444", 2) +
      `<rect x="1" y="1" width="98" height="56" rx="4" fill="#d9dde2" stroke="#8b939c"/>` +
      `<rect x="8" y="7" width="60" height="26" rx="2" fill="#16231a"/>` +
      screen +
      `<circle cx="84" cy="20" r="9" fill="#555"/><circle cx="84" cy="20" r="2" fill="#bbb"/>` +
      `<circle cx="35" cy="46" r="5" fill="${postA}"/>` +
      `<circle cx="65" cy="46" r="5" fill="${postB}"/>` +
      text(24, 49, labels[0], 5, "#333") +
      text(78, 49, labels[1], 5, "#333"),
  );
}

/** A small trace of one period of `shape` for the generator's screen. */
export function waveTrace(shape: string): string {
  const pts: string[] = [];
  for (let k = 0; k <= 40; k++) {
    const phase = k / 40;
    const unit =
      shape === "square"
        ? phase < 0.5
          ? 1
          : -1
        : shape === "triangle"
          ? phase < 0.25
            ? 4 * phase
            : phase < 0.75
              ? 2 - 4 * phase
              : 4 * phase - 4
          : Math.sin(2 * Math.PI * phase);
    pts.push(`${(12 + phase * 52).toFixed(1)},${(20 - unit * 9).toFixed(1)}`);
  }
  return `<polyline points="${pts.join(" ")}" fill="none" stroke="#5df08a" stroke-width="1.2"/>`;
}

/** Handheld meter, 80 × 120, with its two jacks at the bottom (x 25 and 55). */
export function meterSvg(screen: string, unit: "V" | "A", accent: string): string {
  const ticks = [-60, -30, 0, 30, 60]
    .map((deg) => {
      const a = (deg * Math.PI) / 180;
      const at = (r: number) =>
        [40 + r * Math.sin(a), 66 - r * Math.cos(a)].map((v) => v.toFixed(1)).join(",");
      return `<path d="M${at(16)} L${at(19)}" stroke="#d8dde3" stroke-width="1"/>`;
    })
    .join("");
  return svgDoc(
    80,
    120,
    line(25, 100, 25, 120, "#d33", 2.4) +
      line(55, 100, 55, 120, "#222", 2.4) +
      `<rect x="1" y="1" width="78" height="112" rx="9" fill="${accent}" stroke="#8a5a06"/>` +
      `<rect x="6" y="6" width="68" height="102" rx="6" fill="#2b2f34"/>` +
      `<rect x="11" y="11" width="58" height="26" rx="2.5" fill="#b9c8a6" stroke="#14171a"/>` +
      text(40, 28.5, screen, 11.5, "#1b2316") +
      ticks +
      `<circle cx="40" cy="66" r="14" fill="#15181b" stroke="#4a5058"/>` +
      `<rect x="38.4" y="53" width="3.2" height="15" rx="1.4" fill="#e9edf1"/>` +
      text(40, 76, unit, 8, accent) +
      `<circle cx="25" cy="98" r="5.5" fill="#c62828"/><circle cx="25" cy="98" r="2.4" fill="#14171a"/>` +
      `<circle cx="55" cy="98" r="5.5" fill="#0d0f11" stroke="#5a6068" stroke-width="0.8"/><circle cx="55" cy="98" r="2.4" fill="#3a4046"/>` +
      text(25, 90, unit, 5.5, "#e9edf1") +
      text(55, 90, "COM", 5.5, "#e9edf1"),
  );
}

/** Bare PIN photodiode, 40 × 40: a dark die behind a clear window, legs at x 10 (A) and 30 (K). */
export function photodiodeSvg(): string {
  return svgDoc(
    40,
    40,
    line(10, 24, 10, 40) +
      line(30, 24, 30, 40) +
      `<rect x="4" y="2" width="32" height="25" rx="2" fill="#2a2f36" stroke="#14171a"/>` +
      `<rect x="10" y="5" width="20" height="16" rx="1" fill="#4a2f5e" stroke="#c9ced5" stroke-width="0.8"/>` +
      `<path d="M31 2 V27" stroke="#d8dde3" stroke-width="1.6"/>` +
      text(10, 26, "A", 4.5) +
      text(26, 26, "K", 4.5),
  );
}
