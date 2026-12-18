import type { PinDef } from "../types";

/*
 * Building blocks for the module drawings IoTSprout makes itself (the `draw` of a part), drawn
 * from each module's datasheet outline. They are SVG markup strings, free of the DOM. Elements
 * carry data attributes that the web component updates while a sketch runs:
 *   data-show="key" / data-hide="key"   shown while the live value `key` is truthy / falsy
 *   data-rotate="key" data-cx data-cy   rotated by `key` degrees about (cx, cy)
 *   data-text="key"                     text set to `key`
 *   data-opacity="key"                  opacity set to `key` (0–1), e.g. LED brightness
 *   data-fill="key"                     fill colour set to `key` (a CSS colour), e.g. a swatch
 *   <canvas data-screen>                a display's pixels (ImageData, one byte per pixel)
 */

export const FONT = `font-family="Arial, sans-serif"`;
export const PCB_BLUE = "#1d4f91";
export const PCB_GREEN = "#1f6b3a";
export const PCB_RED = "#a3242b";
export const PCB_BLACK = "#24272b";

export const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

export const board = (w: number, h: number, color: string) =>
  `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${color}" stroke="#0b1320" stroke-opacity="0.4"/>`;

export const hole = (x: number, y: number, r = 4) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#e9e5da" stroke="#c7a84b" stroke-width="1.5"/>`;

export const text = (
  x: number,
  y: number,
  s: string,
  size = 7,
  fill = "#ffffff",
  anchor = "middle",
) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${fill}" ${FONT}>${s}</text>`;

/** Header pads with their printed names. Labels go inward from the edge the pins sit on. */
export function header(pins: PinDef[], edge: "top" | "bottom" | "left" | "right"): string {
  // Inward direction from the edge: pads sit 5 px in, labels run on from there.
  const inward: Record<typeof edge, [number, number]> = {
    top: [0, 1],
    bottom: [0, -1],
    left: [1, 0],
    right: [-1, 0],
  };
  const [dx, dy] = inward[edge];
  return pins
    .map((p) => {
      const cx = p.x + dx * 5;
      const cy = p.y + dy * 5;
      const pad = `<rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" rx="1" fill="#d4b45a"/><circle cx="${cx}" cy="${cy}" r="1.4" fill="#3a2f12"/>`;
      const lx = cx + dx * 6;
      const ly = cy + dy * 6;
      const vertical = dy !== 0;
      const anchor = dx + dy > 0 ? "start" : "end";
      const label = vertical
        ? `<text x="${lx}" y="${ly}" font-size="5" fill="#fff" ${FONT} text-anchor="${dy > 0 ? "end" : "start"}" dominant-baseline="central" transform="rotate(-90 ${lx} ${ly})">${p.name}</text>`
        : text(lx, ly + 1.8, p.name, 5, "#fff", anchor);
      return pad + label;
    })
    .join("");
}

/** A display area: an HTML canvas of the panel's pixels, scaled into the drawing. */
export const screen = (x: number, y: number, w: number, h: number, px: number, py: number) =>
  `<foreignObject x="${x}" y="${y}" width="${w}" height="${h}"><canvas xmlns="http://www.w3.org/1999/xhtml" data-screen="" width="${px}" height="${py}" style="display:block;width:${w}px;height:${h}px;image-rendering:pixelated"></canvas></foreignObject>`;

/** A small SMD LED: dark when off, with a glow shown while `key` is truthy. */
export const led = (x: number, y: number, color: string, key: string) =>
  `<rect x="${x - 3}" y="${y - 2}" width="6" height="4" fill="#5b5f66"/>` +
  `<g data-show="${key}" style="display:none"><circle cx="${x}" cy="${y}" r="5" fill="${color}" fill-opacity="0.45"/><rect x="${x - 3}" y="${y - 2}" width="6" height="4" fill="${color}"/></g>`;

/** A black IC package with its marking. */
export const chip = (x: number, y: number, w: number, h: number, label: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#1c1e21"/>` +
  `<circle cx="${x + 3}" cy="${y + 3}" r="1" fill="#6b7078"/>` +
  text(x + w / 2, y + h / 2 + 2.5, label, Math.min(7, w / (label.length * 0.62)), "#c9ccd1");

/** A pin at (x, y). */
export const pin = (name: string, kind: PinDef["kind"], x: number, y: number): PinDef => ({
  name,
  kind,
  x,
  y,
});

/** Pins in a row, 10 px apart (the canvas and breadboard grid). */
export function row(
  names: [string, PinDef["kind"]][],
  start: { x: number; y: number },
  along: "x" | "y" = "x",
): PinDef[] {
  return names.map(([name, kind], i) =>
    pin(name, kind, start.x + (along === "x" ? i * 10 : 0), start.y + (along === "y" ? i * 10 : 0)),
  );
}
