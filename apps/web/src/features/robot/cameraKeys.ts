/**
 * Keyboard camera for the orbit view (T15.31): J/L turn around the target, I/K tilt, U/O zoom.
 * None of these drive the RC transmitter (gamepad.ts RC_KEYS), so both work at once.
 */
export const CAMERA_KEYS = new Set(["KeyJ", "KeyL", "KeyI", "KeyK", "KeyU", "KeyO"]);

const TURN = Math.PI / 24; // 7.5° a press
const ZOOM = 1.15;
const MIN_POLAR = 0.05;
const MAX_POLAR = Math.PI / 2 - 0.02; // as OrbitControls' maxPolarAngle in Scene3D

/** The camera's offset from the target after one key press, or undefined for other keys. */
export function orbitKey(
  code: string,
  offset: [number, number, number],
): [number, number, number] | undefined {
  if (!CAMERA_KEYS.has(code)) return undefined;
  const [x, y, z] = offset;
  let r = Math.hypot(x, y, z);
  let polar = Math.acos(Math.min(1, Math.max(-1, y / (r || 1))));
  let azimuth = Math.atan2(x, z);
  if (code === "KeyJ") azimuth -= TURN;
  if (code === "KeyL") azimuth += TURN;
  if (code === "KeyI") polar -= TURN;
  if (code === "KeyK") polar += TURN;
  if (code === "KeyU") r /= ZOOM;
  if (code === "KeyO") r *= ZOOM;
  polar = Math.min(MAX_POLAR, Math.max(MIN_POLAR, polar));
  r = Math.min(200, Math.max(0.05, r));
  const s = Math.sin(polar);
  return [r * s * Math.sin(azimuth), r * Math.cos(polar), r * s * Math.cos(azimuth)];
}
