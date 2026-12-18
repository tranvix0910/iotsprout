/*
 * A virtual RC transmitter (T15.11): the keyboard or a gamepad (browser Gamepad API) moves four
 * sticks and two switches, and `channelMicros` turns them into the 1000–2000 µs channel pulses
 * a hobby transmitter sends. The page feeds them to the RC receiver model on the canvas
 * (sim-core `rc-receiver`), which outputs PPM or SBUS to the board, exactly as a real receiver.
 *
 * Channel order is AETR (Futaba/FrSky default, Mode 2 sticks):
 *   1 aileron (roll)  right stick x     keys D / A    (or → / ←)
 *   2 elevator (pitch) right stick y    keys W / S    (or ↑ / ↓)
 *   3 throttle         left stick y     keys R / F    (holds its position, like a real throttle)
 *   4 rudder (yaw)     left stick x     keys E / Q
 *   5 arm switch       gamepad A        key 1
 *   6 mode switch      gamepad B        key 2
 * Channels 1, 2 and 4 spring back to centre; the throttle stays where it was left.
 */

export interface Sticks {
  /** −1…1, right / up positive. */
  roll: number;
  pitch: number;
  yaw: number;
  /** 0…1. */
  throttle: number;
  arm: boolean;
  mode: boolean;
}

export const CENTRED: Sticks = { roll: 0, pitch: 0, yaw: 0, throttle: 0, arm: false, mode: false };

const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Microseconds for a stick at −1…1: 1000 at −1, 1500 centred, 2000 at +1. */
const micros = (v: number) => Math.round(1500 + 500 * clamp(v));

/** Channel pulse widths, µs, channel 1 first (AETR + 2 switches). */
export function channelMicros(s: Sticks): number[] {
  return [
    micros(s.roll),
    micros(s.pitch),
    micros(s.throttle * 2 - 1),
    micros(s.yaw),
    s.arm ? 2000 : 1000,
    s.mode ? 2000 : 1000,
  ];
}

/** A small dead band so a resting gamepad stick reads exactly centred. */
export function deadband(v: number, band = 0.06): number {
  if (Math.abs(v) < band) return 0;
  return (Math.sign(v) * (Math.abs(v) - band)) / (1 - band);
}

/** Keys the transmitter uses (KeyboardEvent.code). Other keys are left to the page. */
export const RC_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyQ",
  "KeyE",
  "KeyR",
  "KeyF",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Digit1",
  "Digit2",
]);

/**
 * Sticks from the keys held down. `throttle` is the previous throttle: R and F move it by
 * `dt` × 0.8 per second, so it ramps like a thumb on a real throttle stick.
 */
export function keyboardSticks(down: ReadonlySet<string>, prev: Sticks, dt: number): Sticks {
  const axis = (pos: string[], neg: string[]) =>
    (pos.some((k) => down.has(k)) ? 1 : 0) - (neg.some((k) => down.has(k)) ? 1 : 0);
  const t = axis(["KeyR"], ["KeyF"]);
  return {
    roll: axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]),
    pitch: axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]),
    yaw: axis(["KeyE"], ["KeyQ"]),
    throttle: clamp(prev.throttle + t * 0.8 * dt, 0, 1),
    arm: prev.arm,
    mode: prev.mode,
  };
}

/**
 * Sticks from a standard-mapping gamepad (W3C Gamepad "standard" layout): axes 0/1 left stick,
 * 2/3 right stick, y down positive. The left stick's y is the throttle, from bottom (0) to top
 * (1). Buttons A (0) and B (1) toggle the switches once per press: pass the buttons' state
 * from the previous poll as `held`.
 */
export function gamepadSticks(
  pad: Pick<Gamepad, "axes" | "buttons">,
  prev: Sticks,
  held: { arm: boolean; mode: boolean },
): { sticks: Sticks; held: { arm: boolean; mode: boolean } } {
  const a = (i: number) => deadband(pad.axes[i] ?? 0);
  const arm = !!pad.buttons[0]?.pressed;
  const mode = !!pad.buttons[1]?.pressed;
  return {
    sticks: {
      roll: a(2),
      pitch: -a(3),
      yaw: a(0),
      throttle: clamp((1 - (pad.axes[1] ?? 1)) / 2, 0, 1),
      arm: arm && !held.arm ? !prev.arm : prev.arm,
      mode: mode && !held.mode ? !prev.mode : prev.mode,
    },
    held: { arm, mode },
  };
}
