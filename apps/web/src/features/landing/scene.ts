/**
 * The start page's pixel scene: a self-driving car stops at a red light, then waits while a drone
 * lifts a box off the road. Everything is a function of the time, so the loop has no seam.
 */
export const LOOP = 14; // seconds
export const VIEW = { width: 171, height: 100 };
/** One lap of the road in pixels; a multiple of every layer's repeat, so the loop closes. */
export const LAP = 456;

const ROAD = 74;
const LIGHT_X = 340;
const BOX_X = 478;
const GREEN_AT = 6;
const GRAB_AT = 10.6;

type Key = readonly [time: number, value: number];
const SPEED: Key[] = [
  [0, 1],
  [3, 1],
  [4, 0],
  [6.4, 0],
  [7, 1],
  [8.6, 1],
  [9.4, 0],
  [12.4, 0],
  [13.2, 1],
  [LOOP, 1],
];

function between(keys: Key[], t: number, smooth = false): number {
  const i = Math.max(
    1,
    keys.findIndex(([time]) => t <= time),
  );
  const [t0, a] = keys[i - 1]!;
  const [t1, b] = keys[i]!;
  const u = (t - t0) / (t1 - t0);
  return a + (b - a) * (smooth ? u * u * (3 - 2 * u) : u);
}

/** The car's speed, 0 to 1. */
export const speed = (t: number) => between(SPEED, ((t % LOOP) + LOOP) % LOOP);

const STEPS = 2800;
const travelled = [0];
for (let i = 0; i < STEPS; i++) travelled.push(travelled[i]! + speed(((i + 0.5) * LOOP) / STEPS));

/** How far the car has driven, in pixels: 0 at the start of the loop, LAP at its end. */
export const position = (t: number) =>
  (travelled[Math.round((t / LOOP) * STEPS)]! / travelled[STEPS]!) * LAP;

/** Pixels (shown as cm) to what the car has to stop for, or undefined on a clear road. */
export function distance(t: number): number | undefined {
  const target = t > 1 && t < GREEN_AT ? LIGHT_X : t > 6.6 && t < GRAB_AT + 0.1 ? BOX_X : undefined;
  const d = target && target - position(t) - 72;
  return d && d < 150 ? Math.round(d) : undefined;
}

export function status(t: number): { text: string; color: string } {
  if (t >= 2.6 && t < 4) return { text: "Red light ahead. Slowing down.", color: "#ef4444" };
  if (t >= 4 && t < GREEN_AT) return { text: "Red light. Waiting.", color: "#ef4444" };
  if (t >= GREEN_AT && t < 6.4) return { text: "Green light. Driving on.", color: "#22c55e" };
  if (t >= 8.5 && t < GRAB_AT)
    return { text: "Box on the road. Calling the drone.", color: "#fbbf24" };
  if (t >= GRAB_AT && t < 12.3) return { text: "The drone lifts the box away.", color: "#38bdf8" };
  return { text: "Road is clear. Driving.", color: "#22c55e" };
}

/** A fixed "random" number from 0 to 1 for star places, building heights and lit windows. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5;
  return s - Math.floor(s);
};

type Rect = (color: string, x: number, y: number, w: number, h: number, alpha?: number) => void;

export function drawScene(g: CanvasRenderingContext2D, t: number) {
  const r: Rect = (color, x, y, w, h, alpha = 1) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const x = position(t);
  const tick = Math.floor(t * 10);
  drawCity(r, x, tick);
  drawLight(r, LIGHT_X - x, t);

  const hover = t > 9.6 && t < 11 ? 0 : Math.round(Math.sin(t * 4));
  const boxX = BOX_X - position(GRAB_AT);
  const droneX = between(
    [
      [0, -34],
      [2.4, 58],
      [6.9, 58],
      [8.6, 100],
      [9.8, boxX - 9],
      [12.2, boxX - 9],
      [13.8, VIEW.width + 12],
      [LOOP, VIEW.width + 12],
    ],
    t,
    true,
  );
  const droneY =
    hover +
    between(
      [
        [0, 12],
        [8.6, 12],
        [9.6, 20],
        [10.5, ROAD - 13],
        [10.8, ROAD - 13],
        [12.2, 14],
        [LOOP, 10],
      ],
      t,
      true,
    );
  if (t >= GRAB_AT) drawBox(r, droneX + 9, droneY + 18);
  else if (t > 3) drawBox(r, BOX_X - x, ROAD + 5);
  drawCar(r, x, t, tick);
  drawDrone(r, droneX, droneY, tick);
  if (t > 9.8 && t < GRAB_AT)
    r("#38bdf8", droneX + 9, droneY + 11, 12, Math.max(0, Math.round(ROAD - 6 - droneY)), 0.25);
}

function drawCity(r: Rect, x: number, tick: number) {
  const { width, height } = VIEW;
  r("#12101c", 0, 0, width, 26);
  r("#1a1629", 0, 26, width, 22);
  r("#241c38", 0, 48, width, 30);
  for (let i = 0; i < 34; i++)
    if (noise(i + 9) > 0.25 || tick % 14 > 2)
      r(i % 5 ? "#6b6485" : "#fde68a", noise(i) * width, noise(i + 50) * 44, 1, 1);
  r("#fde68a", 140, 8, 10, 14);
  r("#fde68a", 138, 10, 14, 10);
  r("#e9c65a", 142, 12, 3, 3);
  r("#e9c65a", 147, 16, 2, 2);

  /** Draws a strip that repeats every `every` pixels and moves at `rate` of the car's speed. */
  const layer = (every: number, rate: number, draw: (left: number) => void) => {
    for (let left = -(Math.round(x * rate) % every); left < width; left += every) draw(left);
  };
  layer(152, 1 / 3, (left) => {
    for (let i = 0; i < 8; i++) {
      const h = Math.floor(12 + noise(i + 3) * 24);
      r("#2d2447", left + i * 19, ROAD - h, 17, h);
    }
  });
  layer(228, 1 / 2, (left) => {
    for (let i = 0; i < 9; i++) {
      const h = Math.floor(8 + noise(i + 21) * 22);
      const at = Math.round(left + (i * 228) / 9);
      r("#1b172a", at, ROAD - h, 18, h);
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < (h - 4) / 5; b++)
          if (noise(i * 31 + a * 7 + b) > 0.52)
            r("#c98a1e", at + 2 + a * 4, ROAD - h + 3 + b * 5, 2, 2);
    }
  });
  r("#3f7d3a", 0, ROAD - 2, width, 3);
  r("#6cc24a", 0, ROAD - 2, width, 1);
  layer(76, 1, (left) => {
    r("#3f7d3a", left + 30, ROAD - 7, 2, 5);
    r("#6cc24a", left + 26, ROAD - 10, 4, 3);
    r("#a5e36f", left + 32, ROAD - 11, 4, 3);
  });
  r("#292524", 0, ROAD + 1, width, height - ROAD);
  r("#44403c", 0, ROAD + 1, width, 1);
  layer(19, 1, (left) => r("#fbbf24", left, ROAD + 21, 10, 1));
}

function drawLight(r: Rect, x: number, t: number) {
  r("#57534e", x + 5, ROAD - 26, 2, 27);
  r("#0c0a09", x, ROAD - 56, 12, 32);
  r("#44403c", x, ROAD - 56, 12, 1);
  const lamps = [
    { on: "#ef4444", off: "#3f1d1d", lit: t > 1.4 && t <= GREEN_AT },
    { on: "#fbbf24", off: "#3d2f12", lit: t <= 1.4 },
    { on: "#22c55e", off: "#14301f", lit: t > GREEN_AT },
  ];
  lamps.forEach(({ on, off, lit }, i) => {
    const y = ROAD - 56 + i * 10;
    if (lit) r(on, x - 2, y, 16, 12, 0.25);
    r(lit ? on : off, x + 3, y + 2, 6, 8);
    r(lit ? on : off, x + 2, y + 3, 8, 6);
  });
  for (let i = 0; i < 5; i++) r("#a8a29e", x - 8, ROAD + 5 + i * 5, 5, 2);
}

function drawBox(r: Rect, x: number, y: number) {
  r("#b45309", x, y, 12, 11);
  r("#d97706", x, y, 12, 3);
  r("#fde68a", x + 5, y, 2, 11);
}

function drawCar(r: Rect, driven: number, t: number, tick: number) {
  const x = 34;
  const y = ROAD - 5 - (speed(t) > 0.3 && tick % 4 === 0 ? 1 : 0);
  const near = (distance(t) ?? Infinity) < 60;
  for (let i = 0; i < 3; i++) {
    const q = 6 + ((tick * 2 + i * 9) % 27);
    const h = 3 + (q >> 2);
    r(near ? "#ef4444" : "#38bdf8", x + 38 + q, y + 10 - h, 1, h * 2, 1 - q / 34);
  }
  r("#1c1917", x, y + 22, 40, 2);
  r("#fbbf24", x, y + 7, 38, 10);
  r("#fde68a", x, y + 7, 38, 1);
  r("#d97706", x, y + 15, 38, 2);
  r("#fbbf24", x + 8, y, 20, 7);
  r("#fde68a", x + 8, y, 20, 1);
  for (const w of [x + 10, x + 19]) {
    r("#1e3a5f", w, y + 2, 7, 5);
    r("#7dd3fc", w, y + 2, 2, 2);
  }
  // The turning distance sensor on the roof, the headlight and the brake light.
  r("#a8a29e", x + 16, y - 3, 5, 3);
  r(tick % 4 < 2 ? "#38bdf8" : "#0369a1", x + 15 + (tick % 4), y - 5, 4, 2);
  r("#fafaf9", x + 36, y + 9, 2, 3);
  r((t > 3 && t < 6.4) || (t > 8.6 && t < 12.4) ? "#ff5a5a" : "#7f1d1d", x, y + 9, 2, 4);
  const upright = Math.floor(driven / 3) % 2 === 1;
  for (const w of [x + 5, x + 25]) {
    r("#0c0a09", w, y + 13, 9, 9);
    r("#0c0a09", w - 1, y + 14, 11, 7);
    r("#a8a29e", w + 3, y + 16, 3, 3);
    if (upright) r("#57534e", w + 4, y + 15, 1, 5);
    else r("#57534e", w + 3, y + 17, 3, 1);
  }
}

function drawDrone(r: Rect, x: number, y: number, tick: number) {
  const wide = tick % 2 === 1;
  for (const [blade, arm] of [
    [x - 2, x + 4],
    [x + 19, x + 25],
  ] as const) {
    r(wide ? "#d6d3d1" : "#78716c", blade + (wide ? 0 : 3), y, wide ? 13 : 7, 1);
    r("#78716c", arm, y + 1, 1, 4);
  }
  r("#a8a29e", x + 4, y + 5, 22, 2);
  r("#f97316", x + 9, y + 3, 12, 7);
  r("#fdba74", x + 9, y + 3, 12, 1);
  r("#0c0a09", x + 13, y + 5, 5, 3);
  r("#38bdf8", x + 15, y + 6, 2, 1);
  r("#78716c", x + 9, y + 10, 1, 8);
  r("#78716c", x + 20, y + 10, 1, 8);
}
