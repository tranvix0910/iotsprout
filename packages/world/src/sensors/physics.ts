/*
 * Physics of the sandbox's sensors, from textbooks and datasheets. Pure functions on plain
 * vectors, so they are tested without Rapier. Frames follow the world package: y up, the robot's
 * body frame +x forward, +y up, +z right.
 */
import { rotate, type Quat, type V3 } from "../math";

/** Conjugate (inverse) of a unit quaternion. */
export const conj = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
/** World vector into the body frame of a body with orientation q. */
export const toBody = (q: Quat, v: V3): V3 => rotate(conj(q), v);

/** Standard gravity, m/s²: the "g" accelerometers count in. */
export const G0 = 9.80665;

/**
 * Accelerometer reading (specific force) in the body frame, in units of standard g:
 * f = R^T (a − g⃗), with g⃗ = (0, −gravity, 0). At rest on level ground on Earth it reads +1 g on
 * the up axis; in free fall, 0.
 */
export function specificForce(q: Quat, accel: V3, gravity: number): V3 {
  const f = toBody(q, { x: accel.x, y: accel.y + gravity, z: accel.z });
  return { x: f.x / G0, y: f.y / G0, z: f.z / G0 };
}

/**
 * An IMU chip mounted flat on the chassis with the module's printed axes: chip X forward,
 * chip Y to the left, chip Z up. Body frame (x fwd, y up, z right) to chip frame.
 */
export const bodyToChip = (v: V3): V3 => ({ x: v.x, y: -v.z, z: v.y });

/**
 * International Standard Atmosphere (ICAO Doc 7488, troposphere): pressure in hPa at altitude h
 * m above sea level, p = p0 (1 − L h / T0)^(g M / (R L)).
 */
export function isaPressure(h: number, p0 = 1013.25): number {
  const T0 = 288.15;
  const L = 0.0065;
  const exponent = (9.80665 * 0.0289644) / (8.31446 * L);
  return p0 * Math.pow(Math.max(0.01, 1 - (L * Math.min(h, 11000)) / T0), exponent);
}

/** ISA temperature in °C at altitude h m. */
export const isaTemperature = (h: number) => 15 - 0.0065 * Math.min(h, 11000);

/** Mean Earth radius, m (WGS-84 authalic). */
const EARTH_R = 6371008.8;

/**
 * Latitude and longitude of a floor point, for a sandbox whose origin is at `origin`: +x is east
 * and −z is north (world README). Local tangent plane (equirectangular) approximation, accurate
 * to centimetres over a sandbox of a few hundred metres.
 */
export function geoOf(
  origin: { lat: number; lon: number; alt: number },
  x: number,
  z: number,
  y = 0,
): { lat: number; lon: number; alt: number } {
  const north = -z;
  const east = x;
  const lat = origin.lat + (north / EARTH_R) * (180 / Math.PI);
  const lon =
    origin.lon + (east / (EARTH_R * Math.cos((origin.lat * Math.PI) / 180))) * (180 / Math.PI);
  return { lat, lon, alt: origin.alt + y };
}

/**
 * GPS course over ground (° clockwise from north) and speed (km/h) of a horizontal velocity
 * (vx east, vz south).
 */
export function courseAndSpeed(vx: number, vz: number): { course: number; speed: number } {
  const speed = Math.hypot(vx, vz) * 3.6;
  const course = ((Math.atan2(vx, -vz) * 180) / Math.PI + 360) % 360;
  return { course, speed };
}

/**
 * The Earth's field in the body frame for a robot with orientation q, with magnetic north
 * along −z of the world (the geographic north of the sandbox) and the field dipping `dip`
 * degrees below the horizon. Returns µT.
 */
export function earthFieldBody(q: Quat, total = 49.2, dip = 66): V3 {
  const d = (dip * Math.PI) / 180;
  return toBody(q, { x: 0, y: -total * Math.sin(d), z: -total * Math.cos(d) });
}

/** Reflectance (0 black, 1 white) of a "#rrggbb" colour: its relative luminance. */
export function reflectance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return 0.5;
  const [r, g, b] = [m[1], m[2], m[3]].map((c) => parseInt(c!, 16) / 255);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/**
 * Directions of the rays in a sonar cone of full angle `cone` degrees around +x: the axis and
 * two rings at a third and the whole half angle, 8 rays each. HC-SR04 datasheet: a 15° cone.
 */
export function coneRays(cone: number): V3[] {
  const half = ((cone / 2) * Math.PI) / 180;
  const rays: V3[] = [{ x: 1, y: 0, z: 0 }];
  for (const f of [1 / 3, 1]) {
    const a = half * f;
    for (let i = 0; i < 8; i++) {
      const phi = (i * Math.PI) / 4;
      rays.push({ x: Math.cos(a), y: Math.sin(a) * Math.sin(phi), z: Math.sin(a) * Math.cos(phi) });
    }
  }
  return rays;
}

/** Rotation for a sensor mount: yaw about +y (positive to the left), then pitch (positive up). */
export function mountQuat(yawDeg: number, pitchDeg: number): Quat {
  const y = (yawDeg * Math.PI) / 360;
  const p = (pitchDeg * Math.PI) / 360;
  // q = yaw(y) · pitch(p) with pitch about +z (x towards +y is "up").
  const qy = { x: 0, y: Math.sin(y), z: 0, w: Math.cos(y) };
  const qp = { x: 0, y: 0, z: Math.sin(p), w: Math.cos(p) };
  return mul(qy, qp);
}

/** Hamilton product a · b. */
export function mul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
