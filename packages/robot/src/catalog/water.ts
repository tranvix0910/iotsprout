import { box, capsule, cone, cyl, definePart, extrude, snap, type MechPart } from "./types";

/*
 * Hulls, keels, rudders, sails, thrusters, ballast and fins for boats and underwater robots
 * (plan 3.6). Hulls float with +y up; the waterline is decided by the world's buoyancy model
 * (packages/world forces/buoyancy.ts) from each primitive's volume × `displace`, so hull
 * primitives must be closed solids. `hullDrag` gives the water drag coefficients along the
 * part's axes; `foil` makes keels, rudders and sails lifting surfaces (forces/foil.ts); `fin`
 * makes a flapping tail push (forces/fin.ts).
 */

const HULL = "#f5f6fa";
const BLACK = "#222222";
const ALU = "#b8bec6";

export const WATER: MechPart[] = [
  definePart({
    id: "hull-mono-500",
    name: "Monohull (500 mm)",
    category: "marine",
    mass: 0.3,
    geometry: [
      extrude(
        [
          [0.25, 0],
          [0.12, 0.07],
          [-0.25, 0.07],
          [-0.25, -0.07],
          [0.12, -0.07],
        ],
        0.08,
        [0, 0, 0],
        { color: HULL },
      ),
    ],
    snaps: [
      snap("deck", [0, 0.04, 0], [0, 1, 0]),
      snap("transom", [-0.25, 0, 0], [-1, 0, 0]),
      snap("keel", [0, -0.04, 0], [0, -1, 0]),
      snap("mast", [0.05, 0.04, 0], [0, 1, 0], "hinge"),
      snap("rudder", [-0.24, -0.04, 0], [0, -1, 0], "hinge"),
    ],
    source: "Fibreglass RC boat hull, 500 × 140 × 80 mm (about 4.9 L displaced when awash)",
    // A planing-type hull: slender ahead (Hoerner ch. 10), flat sides against sideways motion.
    hullDrag: [0.25, 1.2, 1.0],
  }),
  definePart({
    id: "hull-catamaran-600",
    name: "Catamaran hull pair (600 mm)",
    category: "marine",
    mass: 0.45,
    geometry: [
      capsule(0.035, 0.53, [0, 0, -0.1], { rot: [0, 0, 90], color: HULL }),
      capsule(0.035, 0.53, [0, 0, 0.1], { rot: [0, 0, 90], color: HULL }),
      box([0.3, 0.006, 0.27], [0, 0.04, 0], { color: "#dcdde1", weight: 0.3 }),
    ],
    snaps: [
      snap("deck", [0, 0.043, 0], [0, 1, 0]),
      snap("thruster-left", [-0.3, -0.03, -0.1], [-1, 0, 0]),
      snap("thruster-right", [-0.3, -0.03, 0.1], [-1, 0, 0]),
    ],
    source: "Twin 600 × 70 mm pontoons with a deck plate (survey-boat style)",
    // Round-nosed pontoons: about 0.2 end on (a 6:1 body of revolution, Hoerner ch. 6).
    hullDrag: [0.2, 1.2, 0.8],
  }),
  definePart({
    id: "hull-sail-650",
    name: "Sailboat hull (650 mm, RG65 style)",
    category: "marine",
    mass: 0.15,
    geometry: [
      extrude(
        [
          [0.325, 0],
          [0.15, 0.055],
          [-0.3, 0.05],
          [-0.325, 0],
          [-0.3, -0.05],
          [0.15, -0.055],
        ],
        0.06,
        [0, 0, 0],
        { color: HULL },
      ),
    ],
    snaps: [
      snap("mast", [0.07, 0.03, 0], [0, 1, 0], "hinge"),
      snap("keel", [0, -0.03, 0], [0, -1, 0]),
      snap("rudder", [-0.28, -0.03, 0], [0, -1, 0], "hinge"),
      snap("deck", [0, 0.03, 0], [0, 1, 0]),
    ],
    source: "RG65 class: 650 mm hull, total boat about 0.9 kg with keel bulb",
    hullDrag: [0.15, 1.2, 1.0],
  }),
  definePart({
    id: "hull-rov",
    name: "ROV frame with buoyancy foam",
    category: "marine",
    mass: 2.4,
    geometry: [
      // A cut-out HDPE frame plate: most of its outline is holes, so it displaces little.
      box([0.4, 0.012, 0.3], [0, -0.1, 0], { color: BLACK, displace: 0.35 }),
      // Two sealed acrylic tubes (electronics and battery), mostly air: they set the buoyancy.
      cyl(0.04, 0.25, [0, -0.045, -0.07], { rot: [0, 0, 90], color: "#dcdde1", weight: 0.4 }),
      cyl(0.04, 0.25, [0, -0.045, 0.07], { rot: [0, 0, 90], color: "#dcdde1", weight: 0.4 }),
      // Closed-cell foam on top keeps the centre of buoyancy above the centre of mass.
      box([0.25, 0.02, 0.2], [0, 0.02, 0], { color: "#f1c40f", weight: 0.05 }),
    ],
    snaps: [
      snap("thruster-fl", [0.18, -0.05, -0.14], [0, 0, -1]),
      snap("thruster-fr", [0.18, -0.05, 0.14], [0, 0, 1]),
      snap("thruster-rl", [-0.18, -0.05, -0.14], [0, 0, -1]),
      snap("thruster-rr", [-0.18, -0.05, 0.14], [0, 0, 1]),
      snap("vertical-left", [0, 0.03, -0.15], [0, 1, 0]),
      snap("vertical-right", [0, 0.03, 0.15], [0, 1, 0]),
      snap("camera", [0.2, -0.04, 0], [1, 0, 0], "sensor"),
      snap("depth", [-0.2, -0.05, 0], [-1, 0, 0], "sensor"),
    ],
    source:
      "Open-frame mini ROV, 400 × 300 × 140 mm: 2.4 kg frame with two 80 mm tubes (electronics inside) and foam, about 4 L displaced",
    // An open frame is a bluff body on every axis (Hoerner ch. 3: about 1 for a lattice box).
    hullDrag: [0.9, 1.1, 1.0],
  }),
  definePart({
    id: "body-fish",
    name: "Robot fish body",
    category: "marine",
    mass: 0.25,
    geometry: [
      capsule(0.04, 0.14, [0, 0, 0], { rot: [0, 0, 90], color: "#e67e22" }),
      cone(0.03, 0.06, [0.13, 0, 0], { rot: [0, 0, -90], color: "#e67e22" }),
    ],
    snaps: [
      snap("tail", [-0.11, 0, 0], [-1, 0, 0], "horn"),
      snap("inside", [0, -0.02, 0], [0, 1, 0]),
    ],
    source: "Printed robot fish, 300 mm long with one tail servo",
    hullDrag: [0.15, 1.0, 1.0],
  }),
  definePart({
    id: "fin-tail",
    name: "Tail fin (caudal)",
    category: "marine",
    mass: 0.015,
    geometry: [
      // A forked fin as two convex lobes, upper and lower.
      ...[1, -1].map((side) =>
        extrude(
          [
            [0, 0],
            [-0.08, 0.05 * side],
            [-0.06, 0],
          ],
          0.003,
          [0, 0, 0],
          { rot: [90, 0, 0], color: "#e67e22" },
        ),
      ),
    ],
    snaps: [snap("root", [0, 0, 0], [1, 0, 0], "horn")],
    source: "Flexible caudal fin, 100 mm span",
    // Two lobes of 15 cm² each; their centre of area is about 5 cm behind the hinge.
    fin: { area: 0.003, length: 0.05, thrustCoefficient: 1 },
  }),
  definePart({
    id: "keel-bulb",
    name: "Fin keel with lead bulb",
    category: "marine",
    mass: 0.55,
    geometry: [
      box([0.06, 0.2, 0.004], [0, -0.1, 0], { color: BLACK, weight: 0.1 }),
      capsule(0.018, 0.08, [0, -0.2, 0], { rot: [0, 0, 90], color: "#7f8c8d", weight: 30 }),
    ],
    snaps: [snap("root", [0, 0, 0], [0, 1, 0])],
    source: "RG65 keel: 200 mm fin with a 500 g lead bulb",
    // 200 × 60 mm fin: aspect ratio 3.3, doubled because the hull above acts as a mirror.
    foil: {
      area: 0.012,
      aspectRatio: 6.7,
      at: [0, -0.1, 0],
      normal: [0, 0, 1],
      chord: [1, 0, 0],
      fluid: "water",
      stallDeg: 14,
      cd0: 0.012,
    },
  }),
  definePart({
    id: "rudder-boat",
    name: "Boat rudder",
    category: "marine",
    mass: 0.01,
    geometry: [box([0.04, 0.06, 0.003], [-0.02, -0.03, 0], { color: BLACK })],
    snaps: [snap("stock", [0, 0, 0], [0, 1, 0], "horn")],
    source: "40 × 60 mm rudder blade on a 3 mm stock",
    surface: { area: 0.0024, span: 0.06, chord: 0.04, maxDeflection: 35 },
    // 60 mm span, 40 mm chord: aspect ratio 1.5, doubled by the hull above it.
    foil: {
      area: 0.0024,
      aspectRatio: 3,
      at: [-0.02, -0.03, 0],
      normal: [0, 0, 1],
      chord: [1, 0, 0],
      fluid: "water",
      stallDeg: 20,
      cd0: 0.015,
    },
  }),
  definePart({
    id: "sail-rig",
    name: "Sail rig (mast, boom and mainsail)",
    category: "marine",
    mass: 0.08,
    geometry: [
      cyl(0.004, 0.8, [0, 0.4, 0], { color: ALU }),
      cyl(0.003, 0.22, [-0.11, 0.05, 0], { rot: [0, 0, 90], color: ALU }),
      extrude(
        [
          [0, 0],
          [-0.22, 0],
          [0, 0.72],
        ],
        0.001,
        [0, 0.06, 0],
        // Turned −90° about x, the triangle's z (0.72 m) points up the mast.
        { rot: [-90, 0, 0], color: "#ffffff", collide: false, weight: 0.1, displace: 0 },
      ),
    ],
    snaps: [
      snap("foot", [0, 0, 0], [0, -1, 0], "hinge"),
      snap("sheet", [-0.2, 0.05, 0], [-1, 0, 0]),
    ],
    source: "RG65 A-rig: 800 mm mast, about 0.08 m² of mainsail",
    sail: { area: 0.08 },
    // Triangle 220 mm foot × 720 mm luff: 0.079 m², aspect ratio 6.5, centre of effort at the
    // centroid. A soft cambered sail stalls early and has a high profile drag.
    foil: {
      area: 0.079,
      aspectRatio: 6.5,
      at: [-0.073, 0.3, 0],
      normal: [0, 0, 1],
      chord: [1, 0, 0],
      fluid: "air",
      stallDeg: 15,
      cd0: 0.05,
    },
  }),
  definePart({
    id: "thruster-t200",
    name: "Underwater thruster (T200 class)",
    category: "marine",
    mass: 0.344,
    geometry: [
      // The duct and the flooded motor: in water it weighs 156 g of its 344 g (datasheet), so it
      // displaces about 0.19 L of its 0.94 L outline.
      cyl(0.05, 0.11, [0, 0, 0], { rot: [0, 0, 90], color: BLACK, displace: 0.2 }),
      cyl(0.02, 0.06, [0, 0, 0], { rot: [0, 0, 90], color: "#34495e", weight: 2, displace: 0 }),
    ],
    snaps: [snap("mount", [0, 0.05, 0], [0, 1, 0]), snap("inlet", [0.055, 0, 0], [1, 0, 0])],
    // Forward thrust pushes toward the inlet end (+x); the jet leaves at −x.
    source: "Blue Robotics T200 datasheet at 16 V: 5.25 kgf forward, 4.1 kgf reverse, 24 A, 344 g",
    // Pitch speed: about 3.5 m/s of water through the duct at full speed (Blue Robotics' speed
    // curves fall to zero thrust near there).
    thruster: {
      forwardThrust: 5.25 * 9.80665,
      reverseThrust: 4.1 * 9.80665,
      maxCurrent: 24,
      pitchSpeed: 3.5,
    },
    hullDrag: [0.6, 1, 1],
  }),
  definePart({
    id: "thruster-mini",
    name: "Mini brushed boat thruster",
    category: "marine",
    mass: 0.06,
    geometry: [
      cyl(0.017, 0.05, [0, 0, 0], { rot: [0, 0, 90], color: BLACK }),
      cyl(0.019, 0.012, [-0.03, 0, 0], { rot: [0, 0, 90], color: "#e67e22", weight: 0.2 }),
    ],
    snaps: [snap("mount", [0, 0.017, 0], [0, 1, 0]), snap("inlet", [0.025, 0, 0], [1, 0, 0])],
    source: "12 V 380-size underwater propeller unit: about 0.6 kgf forward, 0.4 kgf reverse, 3 A",
    // The prop sits at −x and pushes the boat toward +x (the inlet end).
    thruster: {
      forwardThrust: 0.6 * 9.80665,
      reverseThrust: 0.4 * 9.80665,
      maxCurrent: 3,
      pitchSpeed: 2.5,
      axis: [1, 0, 0],
    },
    hullDrag: [0.6, 1, 1],
  }),
  definePart({
    id: "ballast-200",
    name: "Lead ballast (200 g)",
    category: "marine",
    mass: 0.2,
    geometry: [box([0.05, 0.012, 0.03], [0, 0, 0], { color: "#7f8c8d" })],
    snaps: [snap("top", [0, 0.006, 0], [0, 1, 0]), snap("bottom", [0, -0.006, 0], [0, -1, 0])],
    source: "Lead trim weight: 11 340 kg/m³ × 18 cm³ ≈ 200 g",
  }),
  definePart({
    id: "float-foam",
    name: "Buoyancy foam block",
    category: "marine",
    mass: 0.008,
    geometry: [box([0.1, 0.04, 0.05], [0, 0, 0], { color: "#f1c40f" })],
    snaps: [snap("top", [0, 0.02, 0], [0, 1, 0]), snap("bottom", [0, -0.02, 0], [0, -1, 0])],
    source: "Closed-cell foam, 40 kg/m³, 200 cm³: lifts about 190 g in water",
  }),
];
