import type { WorldSpecInput } from "../worldSpec";

/*
 * Sandboxes for boats and underwater robots (S1–S6). The floor is the bottom of the lake or
 * tank; `water.level` is the surface height above it. Goal zones are buoys (floor circles the
 * grader checks against the boat's position on the surface). Frames as in worldSpec.ts: +x
 * east, −z north for GPS.
 *
 * Known limits: the water is still apart from a uniform current (no eddies near the banks, no
 * waves); the tank and pool walls are boxes standing on the floor; the darkening with depth is
 * only drawn by the page, sensors do not see it.
 */

/** A buoy marker: a goal zone and a small float drawn on the surface. */
const buoy = (id: string, center: [number, number], radius: number, color = "#f97316") => ({
  id,
  center,
  radius,
  color,
});

/** Walls round a rectangle [x0, z0]–[x1, z1], `height` tall. */
function walls(x0: number, z0: number, x1: number, z1: number, height: number, color: string) {
  return [
    { from: [x0, z0], to: [x1, z0], height, thickness: 0.1, color },
    { from: [x1, z0], to: [x1, z1], height, thickness: 0.1, color },
    { from: [x1, z1], to: [x0, z1], height, thickness: 0.1, color },
    { from: [x0, z1], to: [x0, z0], height, thickness: 0.1, color },
  ] as WorldSpecInput["walls"];
}

/** S1, S2: a 6 × 4 m pool, 0.5 m of still water, a finish buoy 3 m ahead and one to turn around. */
export function pool(): WorldSpecInput {
  return {
    version: 1,
    name: "Pool",
    floor: { kind: "flat", size: [6, 4], color: "#7fb3d5" },
    walls: walls(-3, -2, 3, 2, 0.7, "#ecf0f1"),
    water: { level: 0.5, current: [0, 0] },
    spawn: { position: [-2, 0], heading: 0, elevation: 0.45 },
    goals: [buoy("finish", [1.2, 0], 0.35, "#16a34a"), buoy("turn", [0.6, -1.0], 0.3)],
  };
}

/** Buoys of the lake, as floor points: north-east, east, then back near the start. */
export const LAKE_BUOYS: [number, number][] = [
  [4, -3],
  [6, 2],
  [0, 1],
];

/**
 * S3: a 16 × 12 m lake with a geographic origin (a lake in Paris's Bois de Boulogne), 1 m deep,
 * a 0.15 m/s current to the south (+z), and three buoys of 1.5 m radius.
 */
export function lake(): WorldSpecInput {
  return {
    version: 1,
    name: "Lake with a current",
    floor: { kind: "flat", size: [16, 12], color: "#5d6d5b" },
    geoOrigin: { lat: 48.8634, lon: 2.2525, alt: 30 },
    water: { level: 1, current: [0, 0.15] },
    spawn: { position: [-4, 0], heading: 0, elevation: 0.95 },
    goals: LAKE_BUOYS.map((c, i) => buoy(`buoy${i + 1}`, c, 1.5)),
  };
}

/**
 * S4: a 30 × 30 m sailing lake with a steady 4 m/s wind blowing from the north (toward +z), so
 * the windward buoy 12 m north cannot be reached sailing straight: the boat has to tack.
 */
export function sailingLake(): WorldSpecInput {
  return {
    version: 1,
    name: "Sailing lake",
    floor: { kind: "flat", size: [30, 30], color: "#5d6d5b" },
    water: { level: 1, current: [0, 0] },
    wind: { velocity: [0, 0, 4], gust: 0 },
    // Close-hauled on port tack (compass 315°), so it starts moving rather than head to wind.
    spawn: { position: [0, 6], heading: 135, elevation: 0.92 },
    goals: [buoy("windward", [0, -6], 2.5, "#dc2626")],
  };
}

/** S5: a 4 × 4 m dive tank, 2 m deep, with a target depth marker at 1 m. */
export function diveTank(): WorldSpecInput {
  return {
    version: 1,
    name: "Dive tank",
    floor: { kind: "flat", size: [4, 4], color: "#34495e" },
    walls: walls(-2, -2, 2, 2, 2.2, "#bdc3c7"),
    water: { level: 2, current: [0, 0] },
    spawn: { position: [-1, 0], heading: 0, elevation: 1.85 },
  };
}

/** S6: a 4 × 2 m fish tank, 0.4 m deep, a finish zone 1.2 m ahead. */
export function fishTank(): WorldSpecInput {
  return {
    version: 1,
    name: "Fish tank",
    floor: { kind: "flat", size: [4, 2], color: "#d5dbdb" },
    walls: walls(-2, -1, 2, 1, 0.5, "#ecf0f1"),
    water: { level: 0.4, current: [0, 0] },
    spawn: { position: [-1.4, 0], heading: 0, elevation: 0.33 },
    goals: [buoy("finish", [-0.2, 0], 0.3, "#16a34a")],
  };
}
