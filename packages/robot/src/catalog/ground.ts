import {
  KGF_CM,
  X_AXIS,
  Z_AXIS,
  ball,
  box,
  capsule,
  cyl,
  definePart,
  extrude,
  plate,
  polygon,
  ring,
  rpm,
  snap,
  type MechPart,
} from "./types";

/*
 * Chassis, wheels and drive motors for wheeled robots (plan 3.1, 3.2, X1–X3). Part frame: +x is
 * forward, +y up, +z to the right. Wheels and motor shafts turn about z. Masses and sizes are
 * typical vendor listings for the common hobby kit; motor numbers are from the kit datasheets.
 */

const ACRYLIC = "#f2c94c";
const BLACK = "#222222";
const RUBBER = "#1b1b1b";
const ALU = "#b8bec6";
const YELLOW = "#f5c518";
const BRASS = "#c9a227";

const tt = (r: number) => `${r} rpm`;

export const CHASSIS: MechPart[] = [
  definePart({
    id: "chassis-2wd",
    name: "2WD acrylic chassis plate",
    category: "chassis",
    mass: 0.08,
    geometry: [extrude(plate(0.21, 0.13, 0.025), 0.003, [0, 0, 0], { color: ACRYLIC })],
    snaps: [
      snap("motor-left", [0.04, -0.0015, -0.045], [0, -1, 0]),
      snap("motor-right", [0.04, -0.0015, 0.045], [0, -1, 0]),
      snap("caster", [-0.075, -0.0015, 0], [0, -1, 0]),
      snap("battery", [-0.02, -0.0015, 0], [0, -1, 0]),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
      snap("front", [0.105, 0, 0], [1, 0, 0], "sensor"),
    ],
    source: "Common 2WD smart car kit, 3 mm acrylic, 210 × 130 mm",
  }),
  definePart({
    id: "chassis-4wd",
    name: "4WD two-deck chassis",
    category: "chassis",
    mass: 0.2,
    geometry: [
      extrude(plate(0.25, 0.14, 0.02), 0.003, [0, 0, 0], { color: ACRYLIC }),
      extrude(plate(0.25, 0.14, 0.02), 0.003, [0, 0.035, 0], { color: ACRYLIC }),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => cyl(0.003, 0.032, [sx * 0.1, 0.0175, sz * 0.055], { color: BRASS })),
      ),
    ],
    snaps: [
      ...[
        ["front-left", 0.075, -0.05],
        ["front-right", 0.075, 0.05],
        ["rear-left", -0.075, -0.05],
        ["rear-right", -0.075, 0.05],
      ].map(([id, x, z]) =>
        snap(`motor-${id as string}`, [x as number, -0.0015, z as number], [0, -1, 0]),
      ),
      snap("top", [0, 0.0365, 0], [0, 1, 0]),
      snap("front", [0.125, 0.0175, 0], [1, 0, 0], "sensor"),
    ],
    source: "Common 4WD smart car kit, two 3 mm acrylic decks, 250 × 140 mm",
  }),
  definePart({
    id: "chassis-round",
    name: "Round 2WD chassis (robot vacuum)",
    category: "chassis",
    mass: 0.12,
    geometry: [
      extrude(polygon(24, 0.085), 0.003, [0, 0, 0], { color: "#e6e6e6" }),
      // A bumper ring around the front half (visual; bumpers are contact sensors in the world).
      ring(0.087, 0.004, [0, 0.01, 0], { color: BLACK }),
    ],
    snaps: [
      snap("motor-left", [0, -0.0015, -0.055], [0, -1, 0]),
      snap("motor-right", [0, -0.0015, 0.055], [0, -1, 0]),
      snap("caster-front", [0.065, -0.0015, 0], [0, -1, 0]),
      snap("caster-rear", [-0.065, -0.0015, 0], [0, -1, 0]),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
      snap("bumper", [0.085, 0, 0], [1, 0, 0], "sensor"),
    ],
    source: "Round 170 mm robot base plate (vacuum-cleaner robot kits)",
  }),
  definePart({
    id: "chassis-tank",
    name: "Tracked tank chassis",
    category: "chassis",
    mass: 0.35,
    geometry: [
      box([0.2, 0.04, 0.1], [0, 0, 0], { color: "#4a5a3a" }),
      box([0.2, 0.003, 0.17], [0, 0.0215, 0], { color: "#4a5a3a" }),
    ],
    snaps: [
      snap("track-left", [0, 0, -0.05], [0, 0, -1], "axle"),
      snap("track-right", [0, 0, 0.05], [0, 0, 1], "axle"),
      snap("top", [0, 0.023, 0], [0, 1, 0]),
      snap("front", [0.1, 0, 0], [1, 0, 0], "sensor"),
    ],
    source: "Aluminium tank chassis kits with two 25 mm gear motors (motors not included)",
  }),
  definePart({
    id: "chassis-rover",
    name: "Rocker-bogie rover body",
    category: "chassis",
    mass: 0.6,
    geometry: [box([0.28, 0.06, 0.18], [0, 0, 0], { color: "#d0d0d0" })],
    snaps: [
      snap("rocker-left", [0, 0, -0.09], [0, 0, -1], "hinge"),
      snap("rocker-right", [0, 0, 0.09], [0, 0, 1], "hinge"),
      snap("top", [0, 0.03, 0], [0, 1, 0]),
      snap("mast", [0.1, 0.03, 0], [0, 1, 0], "sensor"),
    ],
    source: "Open-source six-wheel rover designs, 280 × 180 mm body box",
  }),
  definePart({
    id: "chassis-ackermann",
    name: "Car chassis with steering (1/16)",
    category: "chassis",
    mass: 0.3,
    geometry: [
      extrude(plate(0.26, 0.1, 0.02), 0.004, [0, 0, 0], { color: BLACK }),
      box([0.02, 0.02, 0.13], [0.09, -0.008, 0], { color: ALU }),
      box([0.03, 0.03, 0.05], [-0.09, 0.008, 0], { color: BLACK }), // differential housing
    ],
    snaps: [
      snap("steer-left", [0.09, -0.008, -0.065], [0, 0, -1], "hinge"),
      snap("steer-right", [0.09, -0.008, 0.065], [0, 0, 1], "hinge"),
      snap("axle-left", [-0.09, 0.008, -0.025], [0, 0, -1], "axle"),
      snap("axle-right", [-0.09, 0.008, 0.025], [0, 0, 1], "axle"),
      snap("steering-servo", [0.06, 0.002, 0], [0, 1, 0]),
      snap("drive-motor", [-0.05, 0.002, 0], [0, 1, 0]),
      snap("top", [0, 0.002, 0], [0, 1, 0]),
      snap("front", [0.13, 0, 0], [1, 0, 0], "sensor"),
    ],
    source: "1/16 RC car rolling chassis, 260 mm long, 165 mm wheelbase",
  }),
  definePart({
    id: "chassis-race",
    name: "1/10 race car chassis (F1TENTH style)",
    category: "chassis",
    mass: 1.2,
    geometry: [
      extrude(plate(0.42, 0.16, 0.03), 0.005, [0, 0, 0], { color: "#30343a" }),
      box([0.3, 0.004, 0.14], [0, 0.05, 0], { color: "#6b6b6b" }), // upper deck
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => cyl(0.003, 0.048, [sx * 0.13, 0.026, sz * 0.06], { color: ALU })),
      ),
    ],
    snaps: [
      snap("steer-left", [0.16, 0, -0.08], [0, 0, -1], "hinge"),
      snap("steer-right", [0.16, 0, 0.08], [0, 0, 1], "hinge"),
      snap("axle-left", [-0.16, 0, -0.08], [0, 0, -1], "axle"),
      snap("axle-right", [-0.16, 0, 0.08], [0, 0, 1], "axle"),
      snap("top", [0, 0.052, 0], [0, 1, 0]),
      snap("lidar", [0.1, 0.052, 0], [0, 1, 0], "sensor"),
    ],
    source: "1/10 touring car chassis, 420 mm long, 330 mm wheelbase, about 1.2 kg without battery",
  }),
  definePart({
    id: "chassis-balance",
    name: "Self-balancing robot tower",
    category: "chassis",
    mass: 0.25,
    geometry: [
      box([0.06, 0.004, 0.12], [0, 0, 0], { color: ACRYLIC }),
      box([0.06, 0.004, 0.12], [0, 0.07, 0], { color: ACRYLIC }),
      box([0.06, 0.004, 0.12], [0, 0.14, 0], { color: ACRYLIC }),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => cyl(0.003, 0.14, [sx * 0.025, 0.07, sz * 0.05], { color: BRASS })),
      ),
    ],
    snaps: [
      snap("motor-left", [0, -0.002, -0.04], [0, -1, 0]),
      snap("motor-right", [0, -0.002, 0.04], [0, -1, 0]),
      snap("middle", [0, 0.072, 0], [0, 1, 0]),
      snap("top", [0, 0.142, 0], [0, 1, 0]),
    ],
    source: "Three-deck balancing robot kits, 120 × 60 mm decks, 140 mm tall",
  }),
  definePart({
    id: "chassis-sumo",
    name: "Mini sumo chassis (steel)",
    category: "chassis",
    mass: 0.35,
    geometry: [
      box([0.1, 0.004, 0.1], [0, 0, 0], { color: "#5a5a5a" }),
      // The scoop: a wedge across the front, its tip 12 mm below the plate centre and its top
      // level with the plate 35 mm further back, a 22° slope, so an opponent that drives into
      // it rides up and loses grip. (Points are [x, z] before the 90° turn about x, which maps
      // z to −y.)
      extrude(
        [
          [0.03, -0.002],
          [0.03, 0.012],
          [0.065, 0.012],
        ],
        0.1,
        [0, 0, 0],
        { rot: [90, 0, 0], color: "#5a5a5a" },
      ),
    ],
    // Hardened steel on a melamine ring slides: the scoop's edge rides on the floor.
    friction: 0.2,
    snaps: [
      snap("motor-left", [-0.01, -0.002, -0.035], [0, -1, 0]),
      snap("motor-right", [-0.01, -0.002, 0.035], [0, -1, 0]),
      snap("top", [0, 0.002, 0], [0, 1, 0]),
      snap("edge-left", [0.045, -0.002, -0.04], [0, -1, 0], "sensor"),
      snap("edge-right", [0.045, -0.002, 0.04], [0, -1, 0], "sensor"),
    ],
    source: "Mini sumo class: 10 × 10 cm footprint, 500 g limit; 4 mm steel base",
  }),
  definePart({
    id: "chassis-bike",
    name: "Self-balancing bicycle frame",
    category: "chassis",
    mass: 0.2,
    geometry: [
      // The top tube runs above the wheels and stops short of the front one, so the frame
      // never rests on its own front wheel.
      capsule(0.006, 0.16, [0, 0.07, 0], { rot: [0, 0, 90], color: "#c0392b" }),
      capsule(0.006, 0.09, [-0.06, 0.035, 0], { rot: [0, 0, 40], color: "#c0392b" }),
      // The head tube the steering fork turns in, above the front wheel.
      capsule(0.006, 0.012, [0.11, 0.077, 0], { color: "#c0392b", collide: false, weight: 0 }),
      box([0.08, 0.004, 0.04], [0, 0.079, 0], { color: ACRYLIC }),
    ],
    snaps: [
      snap("fork", [0.11, 0.068, 0], [1, 0, 0], "hinge"),
      snap("rear-axle", [-0.1, 0, 0], [-1, 0, 0], "axle"),
      snap("top", [0, 0.081, 0], [0, 1, 0]),
    ],
    source: "Single-track robot bicycle builds, about 300 mm wheelbase",
  }),
  definePart({
    id: "fork-bike",
    name: "Bicycle steering fork",
    category: "structure",
    mass: 0.03,
    geometry: [
      box([0.01, 0.07, 0.004], [0, -0.035, -0.012], { color: "#c0392b" }),
      box([0.01, 0.07, 0.004], [0, -0.035, 0.012], { color: "#c0392b" }),
      box([0.012, 0.006, 0.03], [0, 0, 0], { color: "#c0392b" }),
    ],
    snaps: [
      snap("head", [0, 0.003, 0], [0, 1, 0], "hinge"),
      snap("axle", [0, -0.065, 0], [0, -1, 0], "axle"),
    ],
    source: "Steering fork of a robot bicycle, 70 mm long",
  }),
  definePart({
    id: "chassis-trailer",
    name: "Trailer with tow bar",
    category: "chassis",
    mass: 0.1,
    geometry: [
      box([0.16, 0.003, 0.12], [0, 0, 0], { color: ACRYLIC }),
      box([0.08, 0.006, 0.01], [0.12, 0, 0], { color: ALU }),
    ],
    snaps: [
      snap("hitch", [0.16, 0, 0], [1, 0, 0], "hinge"),
      snap("axle-left", [-0.02, -0.0015, -0.06], [0, 0, -1], "axle"),
      snap("axle-right", [-0.02, -0.0015, 0.06], [0, 0, 1], "axle"),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
    ],
    source: "Small trailer for 1/16 cars, 160 × 120 mm bed",
  }),
  definePart({
    id: "hitch-ball",
    name: "Tow hitch ball",
    category: "structure",
    mass: 0.01,
    geometry: [
      ball(0.006, [0.006, 0, 0], { color: ALU }),
      cyl(0.003, 0.01, [-0.003, 0, 0], { rot: X_AXIS, color: ALU }),
    ],
    snaps: [
      snap("base", [-0.008, 0, 0], [-1, 0, 0]),
      snap("ball", [0.006, 0, 0], [1, 0, 0], "hinge"),
    ],
    source: "12 mm hitch ball for scale trailers",
  }),
  definePart({
    id: "knuckle-steering",
    name: "Steering knuckle (1/16)",
    category: "structure",
    mass: 0.008,
    geometry: [
      // The kingpin (vertical) and the stub axle (along z) the wheel turns on.
      // The kingpin is its collider: it sits inside the wheel, which never touches it (joint).
      cyl(0.004, 0.026, [0, 0, 0], { color: ALU }),
      cyl(0.0025, 0.03, [0, 0, 0.015], { rot: Z_AXIS, color: ALU, collide: false }),
      box([0.008, 0.004, 0.02], [0.012, 0.009, 0], { color: ALU, collide: false, weight: 0.5 }), // steering arm
    ],
    snaps: [
      snap("kingpin", [0, 0.013, 0], [0, 1, 0], "hinge"),
      snap("axle", [0, 0, 0.03], [0, 0, 1], "axle"),
    ],
    source: "Aluminium steering knuckle (C-hub) of a 1/16 RC car, 8 g; the kingpin turns about y",
  }),
  definePart({
    id: "knuckle-steering-10",
    name: "Steering knuckle (1/10)",
    category: "structure",
    mass: 0.025,
    geometry: [
      cyl(0.006, 0.04, [0, 0, 0], { color: ALU }),
      cyl(0.004, 0.045, [0, 0, 0.0225], { rot: Z_AXIS, color: ALU, collide: false }),
      box([0.012, 0.006, 0.03], [0.018, 0.014, 0], { color: ALU, collide: false, weight: 0.5 }),
    ],
    snaps: [
      snap("kingpin", [0, 0.02, 0], [0, 1, 0], "hinge"),
      snap("axle", [0, 0, 0.045], [0, 0, 1], "axle"),
    ],
    source: "Aluminium C-hub and steering knuckle pair of a 1/10 touring car, about 25 g per side",
  }),
  definePart({
    id: "strut-coilover-10",
    name: "Big-bore shock (1/10)",
    category: "structure",
    mass: 0.035,
    geometry: [
      cyl(0.009, 0.045, [0, 0, 0], { color: "#2c3e50", collide: false }),
      cyl(0.0035, 0.06, [0, 0, 0], { color: ALU, weight: 0.5 }),
    ],
    snaps: [snap("top", [0, 0.03, 0], [0, 1, 0]), snap("bottom", [0, -0.03, 0], [0, -1, 0])],
    source: "1/10 big-bore oil shock with spring: 60 mm long, about 35 g",
  }),
  definePart({
    id: "strut-coilover",
    name: "Coil-over shock (1/16)",
    category: "structure",
    mass: 0.012,
    geometry: [
      cyl(0.006, 0.03, [0, 0, 0], { color: "#c0392b", collide: false }),
      cyl(0.0025, 0.04, [0, 0, 0], { color: ALU, weight: 0.5 }),
    ],
    snaps: [snap("top", [0, 0.02, 0], [0, 1, 0]), snap("bottom", [0, -0.02, 0], [0, -1, 0])],
    source:
      "1/16 RC oil shock with a spring: 40 mm long, about 12 g; the spring rate and damping are set on the joint",
  }),
  definePart({
    id: "shell-sphere",
    name: "Sphere robot shell (120 mm)",
    category: "chassis",
    mass: 0.15,
    geometry: [
      // A thin shell: mass sits at the surface, so it is modelled as a sphere minus its core.
      ball(0.06, [0, 0, 0], { color: "#d6eaf8" }),
    ],
    snaps: [snap("inside-bottom", [0, -0.055, 0], [0, 1, 0])],
    source: "Clear 120 mm polycarbonate hamster-ball shells, 2 mm wall",
    friction: 0.9,
  }),
  definePart({
    id: "cart-rail",
    name: "Cart on a rail (inverted pendulum)",
    category: "chassis",
    mass: 0.25,
    geometry: [
      box([0.1, 0.03, 0.06], [0, 0, 0], { color: ALU }),
      cyl(0.005, 0.07, [0, 0.015, 0.03], { rot: Z_AXIS, color: BLACK, collide: false }),
    ],
    snaps: [
      snap("pivot", [0, 0.015, 0.035], [0, 0, 1], "hinge"),
      snap("belt", [0, -0.015, 0], [0, -1, 0], "mount"),
    ],
    source: "Cart-pole teaching rigs: 100 mm aluminium cart on a linear rail",
  }),
  definePart({
    id: "chassis-micromouse",
    name: "Micromouse plate with skids",
    category: "chassis",
    mass: 0.03,
    // Frictionless: only the two skid domes touch the floor, and they must slide.
    friction: 0,
    geometry: [
      extrude(plate(0.1, 0.056, 0.012), 0.003, [0, 0, 0], { color: "#2e7d32" }),
      // Skid domes front and back, 1 mm above the bottom of 43 mm wheels on N20 motors whose
      // axle is 6.5 mm under the plate (21.5 + 6.5 − 6 − 1 = 21 mm under the plate centre): the
      // wheels carry the mouse and the skids only stop it rocking.
      ball(0.006, [0.04, -0.021, 0], { color: "#e0e0e0", weight: 0.2 }),
      ball(0.006, [-0.04, -0.021, 0], { color: "#e0e0e0", weight: 0.2 }),
      cyl(0.003, 0.016, [0.04, -0.009, 0], { color: BRASS, collide: false, weight: 0 }),
      cyl(0.003, 0.016, [-0.04, -0.009, 0], { color: BRASS, collide: false, weight: 0 }),
    ],
    snaps: [
      snap("motor-left", [0, -0.0015, -0.018], [0, -1, 0]),
      snap("motor-right", [0, -0.0015, 0.018], [0, -1, 0]),
      snap("top", [0, 0.0015, 0], [0, 1, 0]),
      snap("front", [0.05, 0, 0], [1, 0, 0], "sensor"),
      snap("left", [0.025, 0, -0.028], [0, 0, -1], "sensor"),
      snap("right", [0.025, 0, 0.028], [0, 0, 1], "sensor"),
    ],
    source:
      "Hobby micromouse kits: 100 × 56 mm PCB-style plate, two N20 motors, sliding skids; fits an 18 cm Micromouse cell",
  }),
  definePart({
    id: "rocker-arm",
    name: "Rocker arm (rocker-bogie)",
    category: "chassis",
    mass: 0.06,
    // Pivot at the origin; the front leg runs forward and down to the front wheel axle, the
    // back leg back and down to the bogie pivot.
    geometry: [
      box([0.15, 0.012, 0.012], [0.06, -0.03, 0], { rot: [0, 0, -23], color: ALU }),
      box([0.11, 0.012, 0.012], [-0.05, -0.02, 0], { rot: [0, 0, 22], color: ALU }),
      cyl(0.008, 0.016, [0, 0, 0], { rot: Z_AXIS, color: BLACK, weight: 0.3 }),
    ],
    snaps: [
      snap("pivot", [0, 0, 0], [0, 0, 1], "hinge"),
      snap("front-axle", [0.13, -0.06, 0], [0, 0, 1], "axle"),
      snap("bogie", [-0.1, -0.04, 0], [0, 0, 1], "hinge"),
    ],
    source: "Rocker of open-source 1/10 Mars rover builds: 12 mm aluminium square tube",
  }),
  definePart({
    id: "bogie-arm",
    name: "Bogie arm (rocker-bogie)",
    category: "chassis",
    mass: 0.04,
    // Pivot at the origin; two legs down to the middle and rear wheel axles.
    geometry: [
      box([0.09, 0.012, 0.012], [0.035, -0.01, 0], { rot: [0, 0, -13], color: ALU }),
      box([0.09, 0.012, 0.012], [-0.035, -0.01, 0], { rot: [0, 0, 13], color: ALU }),
      cyl(0.007, 0.016, [0, 0, 0], { rot: Z_AXIS, color: BLACK, weight: 0.3 }),
    ],
    snaps: [
      snap("pivot", [0, 0, 0], [0, 0, 1], "hinge"),
      snap("middle-axle", [0.075, -0.02, 0], [0, 0, 1], "axle"),
      snap("rear-axle", [-0.075, -0.02, 0], [0, 0, 1], "axle"),
    ],
    source: "Bogie of open-source 1/10 Mars rover builds: 12 mm aluminium square tube",
  }),
  definePart({
    id: "knuckle-rover",
    name: "Rover steering knuckle",
    category: "chassis",
    mass: 0.015,
    // Origin on the wheel axle, steering axis along +y; the bracket sits inboard (−z) of the
    // wheel and holds its motor. Turn it 180° about y for a left-side wheel.
    geometry: [
      box([0.016, 0.05, 0.004], [0, 0.015, -0.026], { color: ALU }),
      box([0.016, 0.004, 0.026], [0, 0.04, -0.013], { color: ALU }),
    ],
    snaps: [
      snap("steer", [0, 0.042, -0.013], [0, 1, 0], "horn"),
      snap("axle", [0, 0, -0.024], [0, 0, 1], "axle"),
    ],
    source: "Corner steering bracket of open-source 1/10 Mars rover builds, 2 mm aluminium",
  }),
];

export const WHEELS: MechPart[] = [
  ...(
    [
      ["wheel-65", "65 mm TT wheel", 0.0325, 0.026, 0.03, "#f5c518", 1.0],
      ["wheel-43", "43 mm N20 wheel", 0.0215, 0.019, 0.01, "#f5f5f5", 1.0],
      ["wheel-85", "85 mm rubber wheel", 0.0425, 0.038, 0.06, "#555555", 1.0],
      ["wheel-rover-80", "80 mm rover wheel", 0.04, 0.035, 0.05, "#888888", 0.9],
    ] as const
  ).map(([id, name, r, w, mass, hub, friction]) =>
    definePart({
      id,
      name,
      category: "wheel",
      mass,
      geometry: [
        cyl(r, w, [0, 0, 0], { rot: Z_AXIS, color: RUBBER }),
        cyl(r * 0.55, w * 1.02, [0, 0, 0], { rot: Z_AXIS, color: hub, collide: false, weight: 0 }),
      ],
      snaps: [
        snap("hub-left", [0, 0, -w / 2], [0, 0, -1], "axle"),
        snap("hub-right", [0, 0, w / 2], [0, 0, 1], "axle"),
      ],
      source: "Vendor listing for the common kit wheel",
      wheel: { kind: "plain", radius: r, width: w, friction },
    }),
  ),
  definePart({
    id: "wheel-bike-70",
    name: "70 mm bicycle wheel",
    category: "wheel",
    mass: 0.015,
    geometry: [
      // A bicycle tyre is round in section and touches the floor at a point, so it gives no
      // support against leaning: it collides as a 1.5 mm disc; the 8 mm tyre is drawn only.
      cyl(0.035, 0.0015, [0, 0, 0], { rot: Z_AXIS, color: RUBBER }),
      cyl(0.035, 0.008, [0, 0, 0], { rot: Z_AXIS, color: RUBBER, collide: false, weight: 0 }),
      cyl(0.019, 0.0082, [0, 0, 0], { rot: Z_AXIS, color: "#cccccc", collide: false, weight: 0 }),
    ],
    snaps: [
      snap("hub-left", [0, 0, -0.004], [0, 0, -1], "axle"),
      snap("hub-right", [0, 0, 0.004], [0, 0, 1], "axle"),
    ],
    source: "70 mm robot bicycle wheel with an 8 mm round-section tyre",
    wheel: { kind: "plain", radius: 0.035, width: 0.008, friction: 1.0 },
  }),
  definePart({
    id: "wheel-rc-110",
    name: "1/10 RC tyre (110 mm)",
    category: "wheel",
    mass: 0.07,
    geometry: [
      cyl(0.055, 0.045, [0, 0, 0], { rot: Z_AXIS, color: RUBBER }),
      cyl(0.033, 0.046, [0, 0, 0], { rot: Z_AXIS, color: ALU, collide: false, weight: 0 }),
    ],
    snaps: [
      snap("hub-left", [0, 0, -0.0225], [0, 0, -1], "axle"),
      snap("hub-right", [0, 0, 0.0225], [0, 0, 1], "axle"),
    ],
    source: "1/10 touring car tyre on 12 mm hex hub, 110 × 45 mm",
    wheel: { kind: "tire", radius: 0.055, width: 0.045, friction: 1.1 },
  }),
  definePart({
    id: "wheel-rc-65",
    name: "1/16 RC tyre (65 mm)",
    category: "wheel",
    mass: 0.03,
    geometry: [
      cyl(0.0325, 0.027, [0, 0, 0], { rot: Z_AXIS, color: RUBBER }),
      cyl(0.02, 0.028, [0, 0, 0], { rot: Z_AXIS, color: "#d0d0d0", collide: false, weight: 0 }),
    ],
    snaps: [
      snap("hub-left", [0, 0, -0.0135], [0, 0, -1], "axle"),
      snap("hub-right", [0, 0, 0.0135], [0, 0, 1], "axle"),
    ],
    source: "1/16 RC car tyre, 65 × 27 mm",
    wheel: { kind: "tire", radius: 0.0325, width: 0.027, friction: 1.0 },
  }),
  ...(["left", "right"] as const).map((hand) =>
    definePart({
      id: `wheel-mecanum-60-${hand}`,
      name: `60 mm mecanum wheel (${hand}-handed)`,
      category: "wheel",
      mass: 0.06,
      geometry: [
        cyl(0.03, 0.03, [0, 0, 0], { rot: Z_AXIS, color: "#3a3a3a" }),
        // Rollers, visual: 9 short capsules on the rim, tilted ±45° to the axle.
        ...polygon(9, 0.026).map(([x, y]) =>
          capsule(0.004, 0.022, [x, y, 0], {
            rot: [hand === "left" ? 45 : -45, 0, (Math.atan2(y, x) * 180) / Math.PI],
            color: "#b0b0b0",
            collide: false,
            weight: 0,
          }),
        ),
      ],
      snaps: [
        snap("hub-left", [0, 0, -0.015], [0, 0, -1], "axle"),
        snap("hub-right", [0, 0, 0.015], [0, 0, 1], "axle"),
      ],
      source: "60 mm mecanum wheel with 9 rollers, vendor listing",
      wheel: {
        kind: "mecanum",
        radius: 0.03,
        width: 0.03,
        friction: 0.8,
        rollerAngle: hand === "left" ? 45 : -45,
      },
    }),
  ),
  definePart({
    id: "wheel-omni-58",
    name: "58 mm omni wheel",
    category: "wheel",
    mass: 0.05,
    geometry: [
      cyl(0.029, 0.025, [0, 0, 0], { rot: Z_AXIS, color: "#3a3a3a" }),
      ...polygon(10, 0.026).map(([x, y]) =>
        capsule(0.004, 0.01, [x, y, 0], {
          rot: [0, 0, (Math.atan2(y, x) * 180) / Math.PI],
          color: "#c0c0c0",
          collide: false,
          weight: 0,
        }),
      ),
    ],
    snaps: [
      snap("hub-left", [0, 0, -0.0125], [0, 0, -1], "axle"),
      snap("hub-right", [0, 0, 0.0125], [0, 0, 1], "axle"),
    ],
    source: "58 mm double omni wheel, vendor listing",
    wheel: { kind: "omni", radius: 0.029, width: 0.025, friction: 0.8, rollerAngle: 90 },
  }),
  definePart({
    id: "track-200",
    name: "Rubber track with road wheels (200 mm)",
    category: "wheel",
    mass: 0.12,
    geometry: [
      // The contact strip and the two end sprockets; the world gives it a track contact model.
      box([0.15, 0.006, 0.04], [0, -0.024, 0], { color: RUBBER }),
      box([0.15, 0.006, 0.04], [0, 0.024, 0], { color: RUBBER, collide: false }),
      cyl(0.027, 0.04, [0.075, 0, 0], { rot: Z_AXIS, color: RUBBER }),
      cyl(0.027, 0.04, [-0.075, 0, 0], { rot: Z_AXIS, color: RUBBER }),
    ],
    snaps: [
      snap("drive-left", [0.075, 0, -0.02], [0, 0, -1], "axle"),
      snap("drive-right", [0.075, 0, 0.02], [0, 0, 1], "axle"),
    ],
    source: "Tank kit track set: 40 mm wide rubber track, 200 mm long",
    wheel: { kind: "track", radius: 0.027, width: 0.04, friction: 1.2 },
  }),
  definePart({
    id: "caster-ball",
    name: "Ball caster on standoffs (2WD kit)",
    category: "wheel",
    mass: 0.02,
    geometry: [
      box([0.03, 0.003, 0.03], [0, 0.0205, 0], { color: ALU }),
      cyl(0.0025, 0.025, [-0.01, 0.0065, 0], { color: BRASS }),
      cyl(0.0025, 0.025, [0.01, 0.0065, 0], { color: BRASS }),
      cyl(0.011, 0.012, [0, -0.012, 0], { color: BLACK }),
      ball(0.008, [0, -0.014, 0], { color: ALU }),
    ],
    snaps: [snap("top", [0, 0.022, 0], [0, 1, 0])],
    source:
      "2WD kit ball caster with two 25 mm standoffs: 44 mm tall, levels the plate on 65 mm wheels",
    wheel: { kind: "caster", radius: 0.008, width: 0.016, friction: 0 },
  }),
  definePart({
    id: "caster-swivel",
    name: "Swivel caster (25 mm wheel)",
    category: "wheel",
    mass: 0.02,
    geometry: [
      box([0.02, 0.003, 0.02], [0, 0.03, 0], { color: ALU }),
      box([0.03, 0.02, 0.012], [-0.008, 0.02, 0], { color: ALU, collide: false }),
      // The rolling wheel, as a frictionless ball for any direction (a swivel's steady state).
      ball(0.0125, [-0.01, 0.0125, 0], { color: RUBBER }),
    ],
    snaps: [snap("top", [0, 0.0315, 0], [0, 1, 0])],
    source: "Furniture-style swivel caster, 25 mm wheel, 32 mm tall",
    wheel: { kind: "caster", radius: 0.0125, width: 0.01, friction: 0 },
  }),
  definePart({
    id: "ball-ballbot",
    name: "Ballbot ball (200 mm)",
    category: "wheel",
    mass: 0.45,
    geometry: [ball(0.1, [0, 0, 0], { color: "#e74c3c" })],
    snaps: [snap("top", [0, 0.1, 0], [0, 1, 0])],
    source: "Rubber-coated 200 mm ball used by small ballbots",
    friction: 1,
  }),
];

const motorSource = (s: string) => `Typical datasheet: ${s}`;

export const MOTORS: MechPart[] = [
  definePart({
    id: "motor-tt",
    name: "TT gear motor (1:48, yellow)",
    category: "motor",
    mass: 0.029,
    geometry: [
      box([0.037, 0.0225, 0.0188], [0, 0, 0], { color: YELLOW }),
      cyl(0.0095, 0.025, [-0.031, 0, 0], { rot: X_AXIS, color: ALU }),
      cyl(0.0027, 0.037, [0.0115, 0, 0], { rot: Z_AXIS, color: "#ffffff", weight: 0 }),
    ],
    snaps: [
      snap("shaft-left", [0.0115, 0, -0.0185], [0, 0, -1], "shaft"),
      snap("shaft-right", [0.0115, 0, 0.0185], [0, 0, 1], "shaft"),
      snap("top", [0, 0.01125, 0], [0, 1, 0]),
    ],
    source: motorSource(`6 V, ${tt(200)} no load, 0.8 kgf·cm and 1.5 A stall`),
    motor: { ratedVolts: 6, noLoadSpeed: rpm(200), stallTorque: 0.8 * KGF_CM, stallCurrent: 1.5 },
  }),
  definePart({
    id: "motor-n20",
    name: "N20 micro gear motor (6 V, 300 rpm)",
    category: "motor",
    mass: 0.01,
    geometry: [
      box([0.009, 0.01, 0.012], [0.0045, 0, 0], { color: BRASS }),
      box([0.024, 0.01, 0.012], [-0.012, 0, 0], { color: ALU }),
      cyl(0.0015, 0.01, [0.014, 0, 0], { rot: X_AXIS, color: "#ffffff", weight: 0 }),
    ],
    snaps: [
      snap("shaft", [0.019, 0, 0], [1, 0, 0], "shaft"),
      snap("top", [0, 0.005, 0], [0, 1, 0]),
    ],
    source: motorSource("6 V, 300 rpm no load, 0.6 kgf·cm and 0.5 A stall"),
    motor: { ratedVolts: 6, noLoadSpeed: rpm(300), stallTorque: 0.6 * KGF_CM, stallCurrent: 0.5 },
  }),
  definePart({
    id: "motor-jga25",
    name: "JGA25-370 gear motor (12 V, 280 rpm)",
    category: "motor",
    mass: 0.09,
    geometry: [
      cyl(0.0125, 0.021, [0.0105, 0, 0], { rot: X_AXIS, color: BRASS }),
      cyl(0.012, 0.031, [-0.0155, 0, 0], { rot: X_AXIS, color: ALU }),
      cyl(0.002, 0.014, [0.028, 0, 0], { rot: X_AXIS, color: "#ffffff", weight: 0 }),
    ],
    snaps: [
      snap("shaft", [0.035, 0, 0], [1, 0, 0], "shaft"),
      snap("face", [0.021, 0, 0], [1, 0, 0]),
    ],
    source: motorSource("12 V, 280 rpm no load, 4.3 kgf·cm and 2.2 A stall"),
    motor: { ratedVolts: 12, noLoadSpeed: rpm(280), stallTorque: 4.3 * KGF_CM, stallCurrent: 2.2 },
  }),
  definePart({
    id: "motor-hub-rc540",
    name: "540 brushed motor with gearbox (1/10 car)",
    category: "motor",
    mass: 0.17,
    geometry: [
      cyl(0.018, 0.05, [0, 0, 0], { rot: X_AXIS, color: "#2c3e50" }),
      box([0.02, 0.04, 0.04], [0.035, 0, 0], { color: BLACK }),
    ],
    snaps: [
      snap("output", [0.045, 0, 0], [1, 0, 0], "shaft"),
      snap("base", [0, -0.018, 0], [0, -1, 0]),
    ],
    source: motorSource(
      "540 can at 7.2 V through a 9:1 final drive: 1700 rpm out, 0.5 N·m and 60 A stall",
    ),
    motor: { ratedVolts: 7.2, noLoadSpeed: rpm(1700), stallTorque: 0.5, stallCurrent: 60 },
  }),
  definePart({
    id: "fan-ducted-64",
    name: "64 mm ducted suction fan",
    category: "propulsion",
    mass: 0.09,
    geometry: [
      cyl(0.034, 0.05, [0, 0, 0], { color: "#2d3436" }),
      cyl(0.012, 0.03, [0, 0, 0], { color: ALU, collide: false, weight: 2 }),
    ],
    snaps: [snap("intake", [0, -0.025, 0], [0, -1, 0]), snap("exhaust", [0, 0.025, 0], [0, 1, 0])],
    source: "64 mm EDF unit with 4500 KV motor, about 90 g, 800 g static thrust on 3S",
    brushless: { kv: 4500, maxCurrent: 35, resistance: 0.05 },
    prop: { diameter: 0.064, pitch: 0.05, ct: 0.2, cp: 0.12 },
  }),
];
