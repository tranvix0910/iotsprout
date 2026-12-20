/*
 * Behaviour cloning (A12): learn to steer from camera pictures by copying a driver. Runs in the
 * page (or a test), outside the firmware: an Uno cannot hold a picture, let alone a model.
 *
 *   1. Record: while someone drives (the RC transmitter, or the lane-keeping sketch as a
 *      teacher), keep pairs of (camera frame, steering the driver chose).
 *   2. Train: fit a linear model, steering = w · features + b, by ridge regression (least
 *      squares with a small penalty on large weights, so 257 weights fit from a few hundred
 *      examples without overfitting). Solved exactly with the normal equations.
 *   3. Drive: for each new frame, publish the model's steering on MQTT; a small sketch on the
 *      car turns it into motor commands.
 *
 * The features are the floor rows the lane-keeping sketch looks at, thresholded to 0 (dark) or
 * 1 (a white line): a linear model over "is there a line in this pixel" can learn where the
 * lines should be.
 *
 * Known limits: a linear model, so it can only learn steering that is a weighted sum of
 * line pixels (no curves memory, no speed); it copies the teacher's mistakes; recorded only on
 * the teacher's own path it never sees how to recover from drifting off it, which is why the
 * teacher weaves (it drives a deliberate wobble but records its correct steering).
 */

export const CLONE_ROWS = [15, 22] as const;
export const CLONE_COLS = 32;
export const WHITE = 128;

/** The features of one 32 × 24 frame: the band's pixels, 1 for a line, 0 for the floor. */
export function features(frame: Uint8Array): Float64Array {
  const [first, last] = CLONE_ROWS;
  const f = new Float64Array((last - first + 1) * CLONE_COLS);
  for (let r = first; r <= last; r++)
    for (let c = 0; c < CLONE_COLS; c++)
      f[(r - first) * CLONE_COLS + c] = frame[r * CLONE_COLS + c]! > WHITE ? 1 : 0;
  return f;
}

export interface Model {
  weights: Float64Array;
  bias: number;
}

export interface Sample {
  frame: Uint8Array;
  turn: number;
}

/** Solves A x = y for a symmetric positive definite A (n × n, row major) by Cholesky. */
function solveSpd(a: Float64Array, y: Float64Array, n: number): Float64Array {
  const l = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = a[i * n + j]!;
      for (let k = 0; k < j; k++) s -= l[i * n + k]! * l[j * n + k]!;
      l[i * n + j] = i === j ? Math.sqrt(s) : s / l[j * n + j]!;
    }
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = y[i]!;
    for (let k = 0; k < i; k++) s -= l[i * n + k]! * z[k]!;
    z[i] = s / l[i * n + i]!;
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = z[i]!;
    for (let k = i + 1; k < n; k++) s -= l[k * n + i]! * x[k]!;
    x[i] = s / l[i * n + i]!;
  }
  return x;
}

/**
 * Ridge regression: minimises Σ (w·x + b − turn)² + lambda·|w|². The bias is not penalised
 * (the features are centred first, then b is the mean turn left over).
 */
export function train(samples: Sample[], lambda = 1): Model {
  if (!samples.length) throw new Error("Record some driving first");
  const xs = samples.map((s) => features(s.frame));
  const n = xs[0]!.length;
  const mean = new Float64Array(n);
  for (const x of xs) for (let i = 0; i < n; i++) mean[i]! += x[i]! / xs.length;
  const meanY = samples.reduce((a, s) => a + s.turn, 0) / samples.length;
  const a = new Float64Array(n * n);
  const y = new Float64Array(n);
  const d = new Float64Array(n);
  xs.forEach((x, k) => {
    for (let i = 0; i < n; i++) d[i] = x[i]! - mean[i]!;
    const t = samples[k]!.turn - meanY;
    for (let i = 0; i < n; i++) {
      if (d[i] === 0) continue;
      y[i]! += d[i]! * t;
      for (let j = 0; j < n; j++) a[i * n + j]! += d[i]! * d[j]!;
    }
  });
  for (let i = 0; i < n; i++) a[i * n + i]! += lambda;
  const weights = solveSpd(a, y, n);
  let bias = meanY;
  for (let i = 0; i < n; i++) bias -= weights[i]! * mean[i]!;
  return { weights, bias };
}

export function predict(m: Model, frame: Uint8Array): number {
  const f = features(frame);
  let s = m.bias;
  for (let i = 0; i < f.length; i++) s += m.weights[i]! * f[i]!;
  return s;
}

/** Minimal broker view: what the grader's LoopbackNetwork and the page's link both offer. */
export interface Broker {
  onMessage(fn: (m: { topic: string; payload: Uint8Array }) => void): () => void;
  send(topic: string, payload: string): void;
}

/**
 * Records (frame, steering) pairs from the broker: each "drive/turn" message the teacher
 * publishes is paired with the last whole frame it saw on "camera/cam1/frame".
 */
export function recorder(broker: Broker, samples: Sample[] = []) {
  let last: Uint8Array | undefined;
  const stop = broker.onMessage((m) => {
    if (m.topic === "camera/cam1/frame") last = m.payload;
    else if (m.topic === "drive/turn" && last) {
      const turn = Number(new TextDecoder().decode(m.payload));
      if (Number.isFinite(turn)) samples.push({ frame: last, turn });
    }
  });
  return { samples, stop };
}

/** Drives with the model: every new frame, publishes its steering on "drive/turn". */
export function autopilot(broker: Broker, model: Model) {
  return broker.onMessage((m) => {
    if (m.topic !== "camera/cam1/frame") return;
    broker.send("drive/turn", String(Math.round(predict(model, m.payload))));
  });
}
