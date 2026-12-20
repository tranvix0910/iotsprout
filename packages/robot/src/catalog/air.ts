import { box, capsule, cyl, definePart, extrude, polygon, snap, type MechPart } from "./types";

/*
 * Brushless motors, propellers, multirotor frames, wings, control surfaces, rotor heads and
 * blimp envelopes (plan 3.5). Rotors spin about +y (thrust up). Motor numbers are vendor
 * specs; propeller C_T and C_P are static values in the range of the UIUC Propeller Data Site
 * measurements for these sizes (C_T ≈ 0.1, C_P ≈ 0.04–0.05).
 */

const CARBON = "#2b2b2b";
const WHITE = "#f4f4f4";
const FOAM = "#ecf0f1";
const ALU_COLOR = "#b8bec6";

function brushless(
  id: string,
  name: string,
  mass: number,
  r: number,
  h: number,
  kv: number,
  maxCurrent: number,
  resistance: number,
  source: string,
): MechPart {
  return definePart({
    id,
    name,
    category: "propulsion",
    mass,
    geometry: [
      cyl(r, h, [0, h / 2, 0], { color: "#8e44ad" }),
      cyl(0.0025, h * 0.4, [0, h + h * 0.2, 0], { color: "#bdc3c7", weight: 0.05 }),
    ],
    snaps: [snap("base", [0, 0, 0], [0, -1, 0]), snap("prop", [0, h * 1.4, 0], [0, 1, 0], "prop")],
    source,
    brushless: { kv, maxCurrent, resistance },
  });
}

/** A two-blade propeller: a thin hub plus two blades as flat boxes (visual), disc mass as one. */
function prop(
  id: string,
  name: string,
  mass: number,
  inches: number,
  pitchIn: number,
  ct: number,
  cp: number,
  color: string,
  source: string,
): MechPart {
  const d = inches * 0.0254;
  return definePart({
    id,
    name,
    category: "propulsion",
    mass,
    geometry: [
      cyl(0.006, 0.006, [0, 0, 0], { color }),
      box([d, 0.002, d * 0.09], [0, 0, 0], { color, collide: false }),
    ],
    snaps: [snap("hub", [0, -0.003, 0], [0, -1, 0], "prop")],
    source,
    prop: {
      diameter: d,
      pitch: pitchIn * 0.0254,
      ct,
      cp,
      ...(id.endsWith("-ccw") && { ccw: true }),
    },
  });
}

/** A multirotor frame: centre plate plus n arms, motor mounts at radius r. */
function multirotor(
  id: string,
  name: string,
  mass: number,
  n: number,
  r: number,
  phaseDeg: number,
  source: string,
): MechPart {
  const mounts = polygon(n, r, phaseDeg);
  return definePart({
    id,
    name,
    category: "frame",
    mass,
    geometry: [
      extrude(polygon(Math.max(n, 6), r * 0.35, phaseDeg), 0.003, [0, 0, 0], {
        color: CARBON,
        weight: 3,
      }),
      ...mounts.map(([x, z]) =>
        box([r, 0.004, 0.012], [x / 2, 0, z / 2], {
          rot: [0, (-Math.atan2(z, x) * 180) / Math.PI, 0],
          color: CARBON,
        }),
      ),
    ],
    snaps: [
      ...mounts.map(([x, z], i) => snap(`motor-${i + 1}`, [x, 0.002, z], [0, 1, 0])),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
      snap("bottom", [0, -0.0015, 0], [0, -1, 0]),
    ],
    source,
  });
}

export const AIR: MechPart[] = [
  brushless(
    "motor-2205",
    "2205 brushless motor (2300 KV)",
    0.028,
    0.0135,
    0.016,
    2300,
    25,
    0.085,
    "2205 2300 KV racing motor: 28 g, 25 A, 85 mΩ",
  ),
  brushless(
    "motor-2306",
    "2306 brushless motor (2450 KV)",
    0.032,
    0.0145,
    0.018,
    2450,
    35,
    0.07,
    "2306 2450 KV racing motor: 32 g, 35 A, 70 mΩ",
  ),
  brushless(
    "motor-2212",
    "2212 brushless motor (920 KV)",
    0.055,
    0.014,
    0.026,
    920,
    15,
    0.15,
    "2212 920 KV motor for 450 frames and planes: 55 g, 15 A, 150 mΩ",
  ),
  brushless(
    "motor-1104",
    "1104 brushless motor (4000 KV)",
    0.006,
    0.007,
    0.01,
    4000,
    6,
    0.5,
    "1104 micro motor for 3 in quads and tricopter tails: 6 g",
  ),
  prop(
    "prop-5045",
    "5045 propeller",
    0.004,
    5,
    4.5,
    0.11,
    0.05,
    "#e67e22",
    "5 × 4.5 in tri-/two-blade race prop, 4 g",
  ),
  prop(
    "prop-5045-ccw",
    "5045 propeller (reverse)",
    0.004,
    5,
    4.5,
    0.11,
    0.05,
    "#2980b9",
    "5 × 4.5 in prop, counter-clockwise",
  ),
  prop(
    "prop-1045",
    "1045 propeller",
    0.012,
    10,
    4.5,
    0.11,
    0.045,
    "#f1c40f",
    "10 × 4.5 in slow-fly prop for 450 quads and planes, 12 g",
  ),
  prop(
    "prop-1045-ccw",
    "1045 propeller (reverse)",
    0.012,
    10,
    4.5,
    0.11,
    0.045,
    "#16a085",
    "10 × 4.5 in prop, counter-clockwise",
  ),
  // Planes fly fast: a coarser pitch keeps the prop pushing at cruise speed (J₀ = P/D = 0.67).
  prop(
    "prop-9060",
    "9060 sport propeller",
    0.011,
    9,
    6,
    0.1,
    0.05,
    "#34495e",
    "9 × 6 in electric sport prop for 1 m planes, 11 g",
  ),
  prop("prop-3020", "3020 propeller", 0.001, 3, 2, 0.1, 0.045, "#e74c3c", "3 × 2 in micro prop"),
  prop(
    "prop-3020-ccw",
    "3020 propeller (reverse)",
    0.001,
    3,
    2,
    0.1,
    0.045,
    "#3498db",
    "3 × 2 in micro prop, counter-clockwise",
  ),
  multirotor(
    "frame-quad-x-250",
    "250 mm X quad frame",
    0.12,
    4,
    0.125,
    45,
    "250-class carbon racing frame, 120 g",
  ),
  multirotor(
    "frame-quad-plus-250",
    "250 mm + quad frame",
    0.12,
    4,
    0.125,
    0,
    "250-class frame flown in + configuration",
  ),
  multirotor(
    "frame-quad-450",
    "450 mm quad frame (F450)",
    0.28,
    4,
    0.225,
    45,
    "DJI F450-style glass-fibre frame, 282 g",
  ),
  multirotor(
    "frame-hexa-550",
    "550 mm hexacopter frame",
    0.5,
    6,
    0.275,
    0,
    "F550-style hexa frame, 500 g",
  ),
  multirotor(
    "frame-octo-650",
    "650 mm octocopter frame",
    0.8,
    8,
    0.325,
    22.5,
    "650-class octo frame, 800 g",
  ),
  definePart({
    id: "frame-tri",
    name: "Tricopter frame with tilting tail",
    category: "frame",
    mass: 0.15,
    geometry: [
      extrude(polygon(6, 0.05), 0.003, [0, 0, 0], { color: CARBON, weight: 3 }),
      box([0.18, 0.004, 0.012], [0.09 * Math.cos(Math.PI / 6), 0, -0.09 * Math.sin(Math.PI / 6)], {
        rot: [0, 30, 0],
        color: CARBON,
      }),
      box([0.18, 0.004, 0.012], [0.09 * Math.cos(Math.PI / 6), 0, 0.09 * Math.sin(Math.PI / 6)], {
        rot: [0, -30, 0],
        color: CARBON,
      }),
      box([0.2, 0.004, 0.012], [-0.1, 0, 0], { color: CARBON }),
    ],
    snaps: [
      snap("motor-left", [0.156, 0.002, -0.09], [0, 1, 0]),
      snap("motor-right", [0.156, 0.002, 0.09], [0, 1, 0]),
      snap("tail-servo", [-0.2, 0.002, 0], [0, 1, 0]),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
    ],
    source: "Y3 tricopter frame, 180 mm front arms, 200 mm tail boom",
  }),
  definePart({
    id: "frame-coax",
    name: "Coaxial drone body",
    category: "frame",
    mass: 0.1,
    geometry: [cyl(0.03, 0.12, [0, 0, 0], { color: WHITE })],
    snaps: [
      snap("rotor-top", [0, 0.06, 0], [0, 1, 0]),
      snap("rotor-bottom", [0, -0.06, 0], [0, -1, 0]),
      snap("vane-servos", [0, -0.04, 0.03], [0, 0, 1]),
    ],
    source: "Coaxial ducted drone tube, 60 mm diameter",
  }),
  definePart({
    id: "rig-gimbal",
    name: "Single-axis test rig (bar on a pivot)",
    category: "frame",
    mass: 0.15,
    geometry: [box([0.4, 0.01, 0.02], [0, 0, 0], { color: CARBON })],
    snaps: [
      snap("pivot", [0, 0, 0], [0, 0, 1], "hinge"),
      snap("motor-left", [-0.18, 0.005, 0], [0, 1, 0]),
      snap("motor-right", [0.18, 0.005, 0], [0, 1, 0]),
    ],
    source: "Drone PID test bench: 400 mm bar pivoting on a bearing",
  }),
  definePart({
    id: "rig-gimbal-stand",
    name: "Test rig stand (base and post)",
    category: "frame",
    mass: 1.5,
    geometry: [
      // A heavy plywood base so the rig never lifts off, and a post up to the bearing.
      box([0.3, 0.02, 0.2], [0, 0.01, 0], { color: "#a0785a", weight: 6 }),
      box([0.02, 0.28, 0.04], [0, 0.16, 0], { color: "#7f8c8d" }),
    ],
    snaps: [
      snap("bearing", [0, 0.3, 0], [0, 0, 1], "hinge"),
      snap("bottom", [0, 0, 0], [0, -1, 0]),
    ],
    source: "Bench stand for a single-axis rig: 300 × 200 mm base, bearing 300 mm up, 1.5 kg",
  }),
  definePart({
    id: "landing-skids-450",
    name: "Landing skids (450 class)",
    category: "frame",
    mass: 0.05,
    geometry: [
      // Two skids 200 mm long, 160 mm apart, on legs 110 mm tall.
      box([0.2, 0.008, 0.008], [0, -0.11, -0.08], { color: CARBON }),
      box([0.2, 0.008, 0.008], [0, -0.11, 0.08], { color: CARBON }),
      ...[-0.06, 0.06].flatMap((x) =>
        [-0.08, 0.08].map((z) =>
          box([0.006, 0.11, 0.006], [x, -0.055, z], { color: CARBON, weight: 0.5 }),
        ),
      ),
    ],
    snaps: [snap("top", [0, 0, 0], [0, 1, 0])],
    source: "Tall landing gear for F450 frames: 50 g, 110 mm clearance under the plate",
  }),
  definePart({
    id: "payload-parcel",
    name: "Parcel (100 g)",
    category: "frame",
    mass: 0.1,
    geometry: [
      box([0.06, 0.04, 0.06], [0, 0, 0], { color: "#c8a165" }),
      box([0.004, 0.012, 0.004], [0, 0.026, 0], { color: "#7f8c8d", weight: 0.02 }),
    ],
    snaps: [snap("loop", [0, 0.032, 0], [0, 1, 0], "hinge")],
    source: "A 60 mm cardboard box with a wire loop for the release hook, 100 g",
  }),
  definePart({
    id: "fuselage-plane",
    name: "Foam fuselage (1 m trainer)",
    category: "aero",
    mass: 0.25,
    geometry: [
      capsule(0.04, 0.6, [0, 0, 0], { rot: [0, 0, 90], color: FOAM }),
      box([0.4, 0.02, 0.02], [-0.5, 0, 0], { color: CARBON, weight: 0.3 }),
    ],
    snaps: [
      snap("wing", [0.05, 0.04, 0], [0, 1, 0]),
      snap("nose", [0.34, 0, 0], [1, 0, 0], "prop"),
      snap("tail", [-0.7, 0, 0], [-1, 0, 0]),
      snap("inside", [0, -0.02, 0], [0, 1, 0]),
    ],
    source: "EPO foam trainer fuselage with a carbon tail boom",
    // A streamlined 80 mm pod (C_D ≈ 0.1 on its frontal area) plus the boom: Hoerner ch. 6.
    dragArea: 0.0012,
  }),
  definePart({
    id: "wing-1000",
    name: "Main wing (1000 mm span)",
    category: "aero",
    mass: 0.18,
    geometry: [box([0.18, 0.015, 1.0], [0, 0, 0], { color: FOAM })],
    snaps: [
      snap("root", [0, -0.0075, 0], [0, -1, 0]),
      snap("aileron-left", [-0.09, 0, -0.35], [-1, 0, 0], "hinge"),
      snap("aileron-right", [-0.09, 0, 0.35], [-1, 0, 0], "hinge"),
    ],
    source: "Clark-Y foam trainer wing, 1000 × 180 mm (AR 5.6)",
    // a = 2π·AR/(AR + 2) for AR = 5.6 (Anderson, "Fundamentals of Aerodynamics", eq. 5.69 simplified)
    // Clark-Y: zero lift at −3.5°, so the wing lifts C_L ≈ 0.27 at zero incidence.
    wing: {
      area: 0.18,
      span: 1.0,
      clAlpha: (2 * Math.PI * 5.56) / 7.56,
      stallDeg: 15,
      cd0: 0.02,
      alpha0Deg: -3.5,
      dihedralDeg: 5,
      strips: 8,
    },
  }),
  definePart({
    id: "wing-flying-800",
    name: "Flying wing (1000 mm span)",
    category: "aero",
    mass: 0.26,
    geometry: [
      // Two swept panels: the planform is a chevron, which is not convex as one hull.
      ...[1, -1].map((side) =>
        extrude(
          [
            [0.15, 0],
            [0.0, 0.5 * side],
            [-0.13, 0.5 * side],
            [-0.11, 0],
          ],
          0.03,
          [0, 0, 0],
          { color: "#95a5a6" },
        ),
      ),
    ],
    snaps: [
      snap("elevon-left", [-0.12, 0, -0.33], [-1, 0, 0], "hinge"),
      snap("elevon-right", [-0.12, 0, 0.33], [-1, 0, 0], "hinge"),
      snap("pusher", [-0.11, 0, 0], [-1, 0, 0], "prop"),
      snap("inside", [0, -0.015, 0], [0, 1, 0]),
    ],
    source:
      "Swept EPP flying wing (Zagi-style), 1000 mm span, root chord 260 mm, tip 130 mm, 0.195 m²",
    // A reflexed section (zero lift at 0°) swept back 20°: the swept tips behind the centre of
    // mass act as the tail, which is what makes a flying wing stable in pitch.
    wing: {
      // AR = 1² / 0.195 = 5.1.
      area: 0.195,
      span: 1.0,
      clAlpha: (2 * Math.PI * 5.1) / 7.1,
      stallDeg: 13,
      cd0: 0.025,
      // The quarter-chord line: 85 mm ahead of the origin at the root (0.15 − 0.26/4), swept
      // back 19° to −0.035 at the tips; the neutral point is about 25 mm ahead of the origin.
      at: [0.085, 0, 0],
      sweepDeg: 19,
      strips: 8,
    },
    dragArea: 0.0015,
  }),
  definePart({
    id: "wing-vtol-1200",
    name: "VTOL wing with motor booms (1200 mm)",
    category: "aero",
    mass: 0.4,
    geometry: [
      box([0.2, 0.018, 1.2], [0, 0, 0], { color: FOAM }),
      box([0.5, 0.012, 0.012], [0, -0.012, -0.25], { color: CARBON }),
      box([0.5, 0.012, 0.012], [0, -0.012, 0.25], { color: CARBON }),
    ],
    snaps: [
      snap("motor-front-left", [0.25, -0.006, -0.25], [0, 1, 0]),
      snap("motor-front-right", [0.25, -0.006, 0.25], [0, 1, 0]),
      snap("motor-rear-left", [-0.25, -0.006, -0.25], [0, 1, 0]),
      snap("motor-rear-right", [-0.25, -0.006, 0.25], [0, 1, 0]),
      snap("root", [0, -0.009, 0], [0, -1, 0]),
      snap("aileron-left", [-0.1, 0, -0.42], [-1, 0, 0], "hinge"),
      snap("aileron-right", [-0.1, 0, 0.42], [-1, 0, 0], "hinge"),
    ],
    source: "Quad-plane VTOL wing, 1200 × 200 mm, two booms for four lift motors",
    wing: {
      area: 0.24,
      span: 1.2,
      clAlpha: (2 * Math.PI * 6) / 8,
      stallDeg: 15,
      cd0: 0.025,
      alpha0Deg: -3,
      strips: 8,
    },
    // The booms and the four stopped props drag in cruise.
    dragArea: 0.004,
  }),
  definePart({
    id: "tail-h-stab",
    name: "Horizontal stabiliser",
    category: "aero",
    mass: 0.025,
    geometry: [box([0.1, 0.005, 0.35], [0, 0, 0], { color: FOAM })],
    snaps: [
      snap("root", [0, -0.0025, 0], [0, -1, 0]),
      snap("elevator", [-0.05, 0, 0], [-1, 0, 0], "hinge"),
    ],
    source: "Foam tailplane, 350 × 100 mm",
    wing: {
      area: 0.035,
      span: 0.35,
      clAlpha: (2 * Math.PI * 3.5) / 5.5,
      stallDeg: 14,
      cd0: 0.02,
      strips: 2,
    },
  }),
  definePart({
    id: "tail-v-fin",
    name: "Vertical fin",
    category: "aero",
    mass: 0.015,
    geometry: [box([0.1, 0.14, 0.005], [0, 0.07, 0], { color: FOAM })],
    snaps: [
      snap("root", [0, 0, 0], [0, -1, 0]),
      snap("rudder", [-0.05, 0.07, 0], [-1, 0, 0], "hinge"),
    ],
    source: "Foam fin, 140 × 100 mm",
    // A fin lifts sideways: its normal is +z, its span runs up from the boom.
    wing: {
      area: 0.014,
      span: 0.14,
      clAlpha: (2 * Math.PI * 1.4) / 3.4,
      stallDeg: 16,
      cd0: 0.02,
      at: [0, 0.07, 0],
      normal: [0, 0, 1],
      strips: 2,
    },
  }),
  ...(
    [
      ["surface-aileron", "Aileron", 0.3, 0.04, 0.008, 25],
      ["surface-elevator", "Elevator", 0.33, 0.035, 0.005, 25],
      ["surface-rudder", "Rudder", 0.13, 0.04, 0.004, 30],
      ["surface-elevon", "Elevon", 0.3, 0.05, 0.01, 25],
    ] as const
  ).map(([id, name, span, chord, mass, deflection]) =>
    definePart({
      id,
      name,
      category: "aero",
      mass,
      geometry: [box([chord, 0.004, span], [-chord / 2, 0, 0], { color: "#bdc3c7" })],
      snaps: [
        snap("hinge", [0, 0, 0], [1, 0, 0], "hinge"),
        snap("horn", [-chord / 3, 0.002, 0], [0, 1, 0], "horn"),
      ],
      source: `${name}, ${span * 1000} × ${chord * 1000} mm foam surface`,
      surface: { area: span * chord, span, chord, maxDeflection: deflection },
    }),
  ),
  definePart({
    id: "rotor-head-450",
    name: "Helicopter rotor head (450 size)",
    category: "propulsion",
    mass: 0.12,
    geometry: [
      cyl(0.012, 0.04, [0, 0, 0], { color: "#7f8c8d" }),
      box([0.71, 0.004, 0.035], [0, 0.022, 0], { color: CARBON, collide: false }),
    ],
    snaps: [
      snap("shaft", [0, -0.02, 0], [0, -1, 0], "shaft"),
      snap("swashplate", [0, -0.01, 0.012], [0, 0, 1], "horn"),
    ],
    source: "450-class collective-pitch head with 325 mm blades (rotor radius 0.36 m)",
    // A flybarless head on stiff dampers: about 4 N·m per radian of disc tilt.
    rotorHead: {
      blades: 2,
      radius: 0.36,
      chord: 0.035,
      collective: [-12, 12],
      cyclic: 8,
      tau: 0.6,
      hubStiffness: 4,
      lock: 3,
    },
  }),
  definePart({
    id: "rotor-tail-450",
    name: "Helicopter tail rotor (450 size)",
    category: "propulsion",
    mass: 0.02,
    geometry: [
      cyl(0.006, 0.02, [0, 0, 0], { rot: [90, 0, 0], color: "#7f8c8d" }),
      box([0.19, 0.016, 0.002], [0, 0, 0.01], { color: CARBON, collide: false }),
    ],
    snaps: [
      snap("boom", [0, 0, -0.01], [0, 0, -1]),
      snap("pitch", [0, 0.008, 0], [0, 1, 0], "horn"),
    ],
    source: "450-class tail rotor, 60 mm blades on a 35 mm hub (radius 95 mm)",
    // It spins about the part's z, as drawn; positive pitch pushes toward −z.
    rotorHead: {
      blades: 2,
      radius: 0.095,
      chord: 0.016,
      collective: [-20, 20],
      tau: 0.05,
      axis: [0, 0, -1],
    },
  }),
  definePart({
    id: "fuselage-heli-450",
    name: "Helicopter frame and tail boom (450 size)",
    category: "frame",
    mass: 0.35,
    geometry: [
      box([0.2, 0.1, 0.07], [0, 0, 0], { color: "#2c3e50" }),
      cyl(0.008, 0.4, [-0.3, 0.02, 0], { rot: [0, 0, 90], color: ALU_COLOR }),
      box([0.24, 0.006, 0.008], [0, -0.07, -0.04], { color: ALU_COLOR }),
      box([0.24, 0.006, 0.008], [0, -0.07, 0.04], { color: ALU_COLOR }),
    ],
    snaps: [
      snap("main-shaft", [0, 0.05, 0], [0, 1, 0], "shaft"),
      snap("tail", [-0.5, 0.02, 0], [-1, 0, 0]),
      snap("servos", [0.05, 0, 0.035], [0, 0, 1]),
    ],
    source: "450-class heli frame with landing skids and a 400 mm boom",
  }),
  definePart({
    id: "motor-heli-450",
    name: "450 helicopter motor (3500 KV) with pinion",
    category: "propulsion",
    mass: 0.07,
    geometry: [cyl(0.014, 0.035, [0, -0.0175, 0], { color: "#8e44ad" })],
    snaps: [snap("base", [0, 0, 0], [0, 1, 0])],
    source: "450-class heli motor: 3500 KV, 70 g, 13-tooth pinion on a 150-tooth main gear",
    brushless: { kv: 3500, maxCurrent: 35, resistance: 0.05 },
  }),
  definePart({
    id: "gear-plane-main",
    name: "Main landing gear (wire, 1 m trainer)",
    category: "aero",
    mass: 0.04,
    // The wire legs are drawn but do not collide: their boxes reach almost to the ground under
    // the axles, and on a firm touchdown their corners caught the grass and flipped the plane.
    // The wheels are the only contact, as on the real gear; the mounting block at the top
    // collides (it sits inside the fuselage).
    geometry: [
      box([0.03, 0.01, 0.04], [0, -0.005, 0], { color: ALU_COLOR }),
      box([0.01, 0.11, 0.01], [0, -0.05, -0.09], {
        rot: [-50, 0, 0],
        color: ALU_COLOR,
        collide: false,
      }),
      box([0.01, 0.11, 0.01], [0, -0.05, 0.09], {
        rot: [50, 0, 0],
        color: ALU_COLOR,
        collide: false,
      }),
      // Axle stubs out to the wheels, drawn only (no mass, no contact). Longer weighted legs to
      // the axles moved the gear's mass outward and the trainer cartwheeled on touchdown.
      cyl(0.003, 0.04, [0, -0.095, -0.14], {
        rot: [90, 0, 0],
        color: ALU_COLOR,
        collide: false,
        weight: 0,
      }),
      cyl(0.003, 0.04, [0, -0.095, 0.14], {
        rot: [90, 0, 0],
        color: ALU_COLOR,
        collide: false,
        weight: 0,
      }),
    ],
    snaps: [
      snap("top", [0, 0, 0], [0, 1, 0]),
      snap("axle-left", [0, -0.095, -0.16], [0, 0, -1], "axle"),
      snap("axle-right", [0, -0.095, 0.16], [0, 0, 1], "axle"),
    ],
    source: "3 mm piano-wire main gear, 240 mm track, 95 mm tall",
  }),
  definePart({
    id: "gear-plane-nose",
    name: "Nose gear leg (1 m trainer)",
    category: "aero",
    mass: 0.02,
    geometry: [
      box([0.02, 0.01, 0.02], [0, -0.005, 0], { color: ALU_COLOR }),
      box([0.008, 0.1, 0.008], [0, -0.05, 0], { color: ALU_COLOR, collide: false }),
    ],
    snaps: [snap("top", [0, 0, 0], [0, 1, 0]), snap("axle", [0, -0.1, 0], [0, 0, 1], "axle")],
    source: "Nose leg in a steering block, 100 mm",
  }),
  definePart({
    id: "wheel-plane-55",
    name: "55 mm foam plane wheel",
    category: "wheel",
    mass: 0.012,
    geometry: [cyl(0.0275, 0.018, [0, 0, 0], { rot: [90, 0, 0], color: "#2b2b2b" })],
    snaps: [
      snap("hub-left", [0, 0, -0.009], [0, 0, -1], "axle"),
      snap("hub-right", [0, 0, 0.009], [0, 0, 1], "axle"),
    ],
    source: "55 mm × 18 mm EVA foam wheel, 12 g",
    // Small wheels on short grass: C_rr ≈ 0.1 (rolling resistance tables for turf).
    wheel: { kind: "plain", radius: 0.0275, width: 0.018, friction: 0.9, rollingResistance: 0.1 },
  }),
  definePart({
    id: "skid-flying-wing",
    name: "Belly skid (flying wing)",
    category: "aero",
    mass: 0.01,
    geometry: [box([0.16, 0.012, 0.03], [0, -0.006, 0], { color: CARBON })],
    snaps: [snap("top", [0, 0, 0], [0, 1, 0])],
    source: "Packing-tape belly skid for landing on grass",
    friction: 0.35,
  }),
  definePart({
    id: "tail-vtol",
    name: "VTOL tail (booms, tailplane and fin)",
    category: "aero",
    mass: 0.06,
    geometry: [
      box([0.4, 0.012, 0.012], [0, 0, -0.25], { color: CARBON }),
      box([0.4, 0.012, 0.012], [0, 0, 0.25], { color: CARBON }),
      box([0.11, 0.005, 0.5], [-0.2, 0.006, 0], { color: FOAM }),
    ],
    snaps: [
      snap("root", [0.2, 0, 0], [1, 0, 0]),
      snap("elevator", [-0.255, 0.006, 0], [-1, 0, 0], "hinge"),
      snap("fin-left", [-0.2, 0.006, -0.25], [0, 1, 0]),
      snap("fin-right", [-0.2, 0.006, 0.25], [0, 1, 0]),
    ],
    source: "Twin carbon booms, 500 × 110 mm tailplane between them",
    wing: {
      area: 0.055,
      span: 0.5,
      clAlpha: (2 * Math.PI * 4.5) / 6.5,
      stallDeg: 14,
      cd0: 0.02,
      at: [-0.2, 0.006, 0],
      strips: 2,
    },
  }),
  definePart({
    id: "envelope-blimp",
    name: "Helium blimp envelope (1.2 m)",
    category: "aero",
    mass: 0.09,
    geometry: [
      // The skin's mass sits round the envelope, so the capsule carries it; the gondola tray
      // (weight 0) is only its shape.
      capsule(0.2, 0.8, [0, 0, 0], { rot: [0, 0, 90], color: "#dfe6e9" }),
      box([0.12, 0.04, 0.05], [0, -0.22, 0], { color: CARBON, weight: 0 }),
    ],
    snaps: [
      snap("gondola", [0, -0.24, 0], [0, -1, 0]),
      snap("thruster-left", [0, -0.22, -0.025], [0, 0, -1]),
      snap("thruster-right", [0, -0.22, 0.025], [0, 0, 1]),
    ],
    source:
      "Indoor RC blimp: 1.2 m × 0.4 m PE envelope (skin and tray 90 g), holding 0.13 m³ of helium (the capsule's volume) that lifts ≈ 137 g at sea level",
    envelope: { volume: 0.13, gasDensity: 0.169, length: 1.2, diameter: 0.4 },
  }),
];
