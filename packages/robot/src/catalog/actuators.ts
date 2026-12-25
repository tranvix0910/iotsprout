import {
  KGF_CM,
  box,
  capsule,
  cone,
  cyl,
  definePart,
  extrude,
  plate,
  snap,
  type MechPart,
} from "./types";

/*
 * Servos, steppers, links, brackets, grippers and linear axes for arms, legs, plotters and
 * printers (plan 3.3, 3.4, X4–X6). A servo's output shaft turns about +y and sits at the top of
 * its case. Servo numbers are from the vendor datasheets (stall torque, speed at 4.8–6 V).
 */

const BLUE = "#2f6db5";
const BLACK = "#222222";
const ALU = "#b8bec6";
const WHITE = "#f0f0f0";
const PLA = "#e67e22";

/** The Arduino Servo library's default pulse range; most hobby servos accept it. */
const ARDUINO_PULSE = { minPulseUs: 544, maxPulseUs: 2400 };

function servo(
  id: string,
  name: string,
  mass: number,
  size: [number, number, number],
  color: string,
  servoParams: { range: number; secondsPer60: number; kgfCm: number },
  source: string,
): MechPart {
  const [lx, ly, lz] = size;
  const tab = lx * 0.2;
  return definePart({
    id,
    name,
    category: "servo",
    mass,
    geometry: [
      box(size, [0, 0, 0], { color }),
      // Mounting ears either side and the round output boss (shaft on +y, offset toward +x).
      box([lx + 2 * tab, 0.0025, lz], [0, ly * 0.25, 0], { color, weight: 0.2 }),
      cyl(lz * 0.3, ly * 0.12, [lx * 0.25, ly / 2 + ly * 0.06, 0], { color: WHITE, weight: 0.1 }),
    ],
    snaps: [
      snap("horn", [lx * 0.25, ly / 2 + ly * 0.12, 0], [0, 1, 0], "horn"),
      snap("base", [0, -ly / 2, 0], [0, -1, 0]),
      snap("side", [0, 0, lz / 2], [0, 0, 1]),
    ],
    source,
    current: 0.01,
    servo: {
      ...ARDUINO_PULSE,
      range: servoParams.range,
      secondsPer60: servoParams.secondsPer60,
      stallTorque: servoParams.kgfCm * KGF_CM,
    },
  });
}

export const SERVOS: MechPart[] = [
  servo(
    "servo-sg90",
    "SG90 micro servo",
    0.009,
    [0.0228, 0.0225, 0.0122],
    BLUE,
    { range: 180, secondsPer60: 0.1, kgfCm: 1.8 },
    "TowerPro SG90 datasheet: 9 g, 1.8 kgf·cm, 0.1 s/60° at 4.8 V",
  ),
  servo(
    "servo-mg90s",
    "MG90S metal-gear micro servo",
    0.0134,
    [0.0228, 0.0225, 0.0122],
    BLACK,
    { range: 180, secondsPer60: 0.1, kgfCm: 2.2 },
    "TowerPro MG90S datasheet: 13.4 g, 2.2 kgf·cm at 6 V, 0.08–0.1 s/60°",
  ),
  servo(
    "servo-mg996r",
    "MG996R standard servo",
    0.055,
    [0.0407, 0.0378, 0.0197],
    BLACK,
    { range: 180, secondsPer60: 0.17, kgfCm: 9.4 },
    "TowerPro MG996R datasheet: 55 g, 9.4 kgf·cm at 4.8 V, 0.17 s/60°",
  ),
  servo(
    "servo-ds3218",
    "DS3218 high-torque servo (20 kg)",
    0.06,
    [0.04, 0.04, 0.02],
    "#1e3a5f",
    { range: 270, secondsPer60: 0.16, kgfCm: 19 },
    "DS3218 datasheet: 60 g, 19 kgf·cm at 5 V, 0.16 s/60°, 270° travel",
  ),
  servo(
    "servo-sail-winch",
    "Sail winch servo",
    0.07,
    [0.04, 0.038, 0.02],
    BLACK,
    // A winch drum turns several turns; modelled as a servo with a wide range.
    { range: 1260, secondsPer60: 0.03, kgfCm: 12 },
    "RC sailboat winch servo: 3.5 turns, 12 kgf·cm, about 1 s per turn",
  ),
];

export const STEPPERS: MechPart[] = [
  definePart({
    id: "stepper-nema17",
    name: "NEMA 17 stepper (17HS4401)",
    category: "stepper",
    mass: 0.28,
    geometry: [
      box([0.0423, 0.04, 0.0423], [0, 0, 0], { color: "#1f1f1f" }),
      cyl(0.0025, 0.024, [0, 0.032, 0], { color: ALU, weight: 0.05 }),
    ],
    snaps: [
      snap("shaft", [0, 0.044, 0], [0, 1, 0], "shaft"),
      snap("face", [0, 0.02, 0], [0, 1, 0]),
    ],
    source: "17HS4401 datasheet: 1.8° step, 0.4 N·m holding, 1.7 A, 280 g",
    stepper: { stepsPerRev: 200, holdingTorque: 0.4 },
  }),
  definePart({
    id: "stepper-28byj48",
    name: "28BYJ-48 geared stepper",
    category: "stepper",
    mass: 0.03,
    geometry: [
      cyl(0.014, 0.019, [0, 0, 0], { color: ALU }),
      box([0.035, 0.0008, 0.007], [0, 0.009, 0], { color: ALU, weight: 0.1 }),
      cyl(0.0025, 0.009, [0, 0.014, 0.008], { color: "#f1c40f", weight: 0.05 }),
    ],
    snaps: [
      snap("shaft", [0, 0.0185, 0.008], [0, 1, 0], "shaft"),
      snap("face", [0, 0.0095, 0], [0, 1, 0]),
    ],
    source: "28BYJ-48 5 V datasheet: 1/64 gear, about 2048 full steps/rev, 34 mN·m, 30 g",
    stepper: { stepsPerRev: 2048, holdingTorque: 0.034 },
  }),
];

/** A flat link of length l (between hole centres) along +x, from 0 to l. */
function link(
  id: string,
  name: string,
  l: number,
  mass: number,
  width: number,
  color: string,
): MechPart {
  return definePart({
    id,
    name,
    category: "structure",
    mass,
    geometry: [box([l + width, 0.003, width], [l / 2, 0, 0], { color })],
    snaps: [
      snap("end-a", [0, 0.0015, 0], [0, 1, 0], "hinge"),
      snap("end-a-bottom", [0, -0.0015, 0], [0, -1, 0], "hinge"),
      snap("end-b", [l, 0.0015, 0], [0, 1, 0], "hinge"),
      snap("end-b-bottom", [l, -0.0015, 0], [0, -1, 0], "hinge"),
    ],
    source: `${(l * 1000).toFixed(0)} mm link between hole centres, laser-cut or aluminium`,
  });
}

export const STRUCTURE: MechPart[] = [
  link("link-50", "50 mm flat link", 0.05, 0.006, 0.012, ALU),
  link("link-80", "80 mm flat link", 0.08, 0.009, 0.012, ALU),
  link("link-120", "120 mm flat link", 0.12, 0.014, 0.014, ALU),
  link("link-jansen", "Jansen linkage bar (acrylic)", 0.1, 0.005, 0.01, "#f39c12"),
  definePart({
    id: "bracket-servo-u",
    name: "U bracket for standard servos",
    category: "structure",
    mass: 0.012,
    geometry: [
      box([0.002, 0.045, 0.026], [-0.026, 0.0225, 0], { color: ALU }),
      box([0.002, 0.045, 0.026], [0.026, 0.0225, 0], { color: ALU }),
      box([0.054, 0.002, 0.026], [0, 0, 0], { color: ALU }),
    ],
    snaps: [
      snap("base", [0, -0.001, 0], [0, -1, 0]),
      snap("horn", [0.027, 0.035, 0], [1, 0, 0], "horn"),
      snap("idler", [-0.027, 0.035, 0], [-1, 0, 0], "hinge"),
    ],
    source: "Aluminium multi-purpose U bracket for MG996R-size servos (robot arm and biped kits)",
  }),
  definePart({
    id: "bracket-servo-l",
    name: "L bracket for servos",
    category: "structure",
    mass: 0.006,
    geometry: [
      box([0.03, 0.002, 0.026], [0.015, 0, 0], { color: ALU }),
      box([0.002, 0.03, 0.026], [0, 0.015, 0], { color: ALU }),
    ],
    snaps: [
      snap("bottom", [0.015, -0.001, 0], [0, -1, 0]),
      snap("side", [-0.001, 0.015, 0], [-1, 0, 0]),
    ],
    source: "Aluminium L bracket, 30 × 30 mm",
  }),
  definePart({
    id: "bracket-sg90",
    name: "SG90 mount bracket",
    category: "structure",
    mass: 0.004,
    geometry: [
      box([0.032, 0.002, 0.016], [0, 0, 0], { color: WHITE }),
      box([0.002, 0.025, 0.016], [-0.015, 0.0125, 0], { color: WHITE }),
    ],
    snaps: [snap("bottom", [0, -0.001, 0], [0, -1, 0]), snap("servo", [0, 0.001, 0], [0, 1, 0])],
    source: "Plastic SG90 mount for pan-tilt kits",
  }),
  definePart({
    id: "horn-disc",
    name: "Servo horn (round disc)",
    category: "structure",
    mass: 0.002,
    geometry: [cyl(0.0105, 0.002, [0, 0, 0], { color: WHITE })],
    snaps: [
      snap("hub", [0, -0.001, 0], [0, -1, 0], "horn"),
      snap("face", [0, 0.001, 0], [0, 1, 0]),
    ],
    source: "21 mm round servo horn",
  }),
  definePart({
    id: "horn-arm",
    name: "Servo horn (single arm)",
    category: "structure",
    mass: 0.001,
    geometry: [box([0.035, 0.002, 0.006], [0.0125, 0, 0], { color: WHITE })],
    snaps: [
      snap("hub", [0, -0.001, 0], [0, -1, 0], "horn"),
      snap("tip", [0.028, 0.001, 0], [0, 1, 0]),
    ],
    source: "SG90 single-arm horn, 28 mm from hub to last hole",
  }),
  definePart({
    id: "base-turntable",
    name: "Arm base with turntable bearing",
    category: "structure",
    mass: 0.15,
    geometry: [
      cyl(0.05, 0.02, [0, 0, 0], { color: "#2c3e50" }),
      cyl(0.035, 0.006, [0, 0.013, 0], { color: ALU, weight: 0.3 }),
    ],
    snaps: [
      snap("bottom", [0, -0.01, 0], [0, -1, 0]),
      snap("servo", [0, 0.01, 0], [0, 1, 0]),
      snap("top", [0, 0.016, 0], [0, 1, 0], "hinge"),
    ],
    source: "100 mm robot arm base with a lazy-susan bearing",
  }),
  definePart({
    id: "plate-pan-tilt",
    name: "Pan-tilt platform",
    category: "structure",
    mass: 0.01,
    geometry: [
      box([0.03, 0.002, 0.03], [0, 0, 0], { color: BLACK }),
      box([0.002, 0.03, 0.03], [-0.015, 0.015, 0], { color: BLACK }),
    ],
    snaps: [
      snap("pan", [0, -0.001, 0], [0, -1, 0], "horn"),
      snap("tilt", [-0.016, 0.02, 0], [-1, 0, 0], "horn"),
      snap("payload", [0, 0.001, 0], [0, 1, 0], "sensor"),
    ],
    source: "Plastic pan-tilt kit for two SG90 servos",
  }),
  definePart({
    id: "plate-ball",
    name: "Ball-on-plate table (200 mm)",
    category: "structure",
    mass: 0.15,
    geometry: [box([0.2, 0.004, 0.2], [0, 0, 0], { color: WHITE })],
    snaps: [
      snap("center", [0, -0.002, 0], [0, -1, 0], "hinge"),
      snap("push-x", [0.08, -0.002, 0], [0, -1, 0], "hinge"),
      snap("push-z", [0, -0.002, 0.08], [0, -1, 0], "hinge"),
    ],
    source: "Ball-on-plate rigs: 200 mm acrylic plate on a universal joint, two servo push rods",
  }),
  definePart({
    id: "ball-steel-25",
    name: "25 mm steel ball",
    category: "structure",
    mass: 0.064,
    geometry: [{ shape: "sphere", radius: 0.0125, at: [0, 0, 0], color: "#d0d0d0" }],
    snaps: [],
    source: "25 mm chrome steel ball: 7850 kg/m³ × 8.18 cm³ = 64 g",
  }),
  definePart({
    id: "pendulum-rod",
    name: "Pendulum rod with tip mass (300 mm)",
    category: "structure",
    mass: 0.1,
    geometry: [
      cyl(0.004, 0.3, [0, 0.15, 0], { color: ALU }),
      cyl(0.015, 0.02, [0, 0.29, 0], { color: "#c0392b", weight: 4 }),
    ],
    snaps: [snap("pivot", [0, 0, 0], [0, -1, 0], "hinge")],
    source: "Cart-pole rod: 300 mm aluminium rod with a brass end weight",
  }),
  definePart({
    id: "foot-biped",
    name: "Biped foot plate",
    category: "structure",
    mass: 0.012,
    geometry: [extrude(plate(0.06, 0.035, 0.008), 0.003, [0, 0, 0], { color: WHITE })],
    snaps: [snap("ankle", [0, 0.0015, 0], [0, 1, 0], "horn")],
    source: "Otto-style biped foot, 60 × 35 mm",
    friction: 0.9,
  }),
  definePart({
    id: "foot-biped-servo",
    name: "Servo biped foot plate (aluminium)",
    category: "structure",
    mass: 0.02,
    geometry: [extrude(plate(0.09, 0.055, 0.008), 0.003, [0, 0, 0], { color: ALU })],
    snaps: [snap("ankle", [0, 0.0015, 0], [0, 1, 0], "horn")],
    source: "Aluminium foot plate of 10–17 DOF servo humanoid kits, about 90 × 55 mm, rubber sole",
    friction: 0.9,
  }),
  definePart({
    id: "leg-biped-otto",
    name: "Otto biped leg (holds the ankle servo)",
    category: "structure",
    mass: 0.008,
    geometry: [box([0.03, 0.04, 0.026], [0, -0.02, 0], { color: WHITE })],
    snaps: [
      snap("hip", [0, 0, 0], [0, 1, 0], "horn"),
      snap("ankle", [0, -0.04, 0], [0, -1, 0], "horn"),
    ],
    source: "Otto DIY biped: printed leg, 40 mm from the hip horn to the ankle shaft",
  }),
  definePart({
    id: "leg-segment",
    name: "Leg segment (femur/tibia, 60 mm)",
    category: "structure",
    mass: 0.012,
    geometry: [capsule(0.006, 0.06, [0, -0.03, 0], { color: PLA })],
    snaps: [
      snap("hip", [0, 0, 0], [0, 1, 0], "horn"),
      snap("knee", [0, -0.06, 0], [0, -1, 0], "horn"),
    ],
    source: "3D-printed quadruped/hexapod leg segment, 60 mm between joints",
    friction: 0.9,
  }),
  definePart({
    id: "leg-tip",
    name: "Rubber foot tip",
    category: "structure",
    mass: 0.003,
    geometry: [{ shape: "sphere", radius: 0.008, at: [0, 0, 0], color: BLACK }],
    snaps: [snap("top", [0, 0.008, 0], [0, 1, 0])],
    source: "16 mm rubber foot for printed legs",
    friction: 1.1,
  }),
  definePart({
    id: "body-quadruped",
    name: "Quadruped body plate",
    category: "chassis",
    mass: 0.08,
    geometry: [extrude(plate(0.16, 0.1, 0.02), 0.004, [0, 0, 0], { color: PLA })],
    snaps: [
      snap("hip-front-left", [0.065, -0.002, -0.04], [0, -1, 0]),
      snap("hip-front-right", [0.065, -0.002, 0.04], [0, -1, 0]),
      snap("hip-rear-left", [-0.065, -0.002, -0.04], [0, -1, 0]),
      snap("hip-rear-right", [-0.065, -0.002, 0.04], [0, -1, 0]),
      snap("top", [0, 0.002, 0], [0, 1, 0]),
    ],
    source: "Printed quadruped body, 160 × 100 mm",
  }),
  definePart({
    id: "body-hexapod",
    name: "Hexapod body plate",
    category: "chassis",
    mass: 0.12,
    geometry: [
      extrude(
        [
          [0.1, -0.04],
          [0.1, 0.04],
          [0, 0.07],
          [-0.1, 0.04],
          [-0.1, -0.04],
          [0, -0.07],
        ],
        0.004,
        [0, 0, 0],
        { color: PLA },
      ),
    ],
    snaps: [
      ...[
        ["front-left", 0.09, -0.045],
        ["front-right", 0.09, 0.045],
        ["middle-left", 0, -0.065],
        ["middle-right", 0, 0.065],
        ["rear-left", -0.09, -0.045],
        ["rear-right", -0.09, 0.045],
      ].map(([id, x, z]) =>
        snap(`hip-${id as string}`, [x as number, -0.002, z as number], [0, -1, 0]),
      ),
      snap("top", [0, 0.002, 0], [0, 1, 0]),
    ],
    source: "Printed hexapod body, 200 × 140 mm",
  }),
  definePart({
    id: "body-biped-otto",
    name: "Otto biped head box",
    category: "chassis",
    mass: 0.06,
    geometry: [box([0.05, 0.045, 0.08], [0, 0, 0], { color: "#8e44ad" })],
    snaps: [
      snap("hip-left", [0, -0.0225, -0.02], [0, -1, 0]),
      snap("hip-right", [0, -0.0225, 0.02], [0, -1, 0]),
      snap("eyes", [0.025, 0.01, 0], [1, 0, 0], "sensor"),
    ],
    source: "Otto DIY biped: printed head holding a Nano and an HC-SR04",
  }),
  definePart({
    id: "segment-snake",
    name: "Snake segment with servo",
    category: "structure",
    mass: 0.03,
    geometry: [box([0.05, 0.03, 0.035], [0.025, 0, 0], { color: "#27ae60" })],
    snaps: [
      snap("front", [0.05, 0, 0], [1, 0, 0], "horn"),
      snap("rear", [0, 0, 0], [-1, 0, 0], "hinge"),
    ],
    source:
      "Printed snake module holding one SG90-class servo, 50 mm pitch, on passive skids that slide lengthwise (Hirose's active cord mechanism uses passive wheels the same way)",
    friction: 0.5,
    // Skids: easy lengthwise, hard sideways. Snake robot papers give ratios of 3 to 10.
    anisotropic: { along: 0.1, across: 0.8 },
  }),
  definePart({
    id: "arm-forearm",
    name: "Human forearm and hand (model)",
    category: "structure",
    mass: 1.5,
    geometry: [
      capsule(0.035, 0.22, [0.11, 0, 0], { rot: [0, 0, 90], color: "#f0c8a0" }),
      box([0.08, 0.03, 0.08], [0.27, 0, 0], { color: "#f0c8a0" }),
    ],
    snaps: [
      snap("elbow", [0, 0, 0], [-1, 0, 0], "hinge"),
      snap("palm", [0.27, -0.015, 0], [0, -1, 0]),
    ],
    source:
      "Anthropometric tables (Winter, 'Biomechanics and Motor Control of Human Movement', table 4.1): forearm + hand ≈ 2.2% of 70 kg",
  }),
  definePart({
    id: "cuff-exo",
    name: "Exoskeleton arm cuff",
    category: "structure",
    mass: 0.05,
    geometry: [cyl(0.045, 0.06, [0, 0, 0], { rot: [0, 0, 90], color: "#34495e" })],
    snaps: [
      snap("strap", [0, 0.045, 0], [0, 1, 0]),
      snap("hinge", [-0.03, 0, 0.045], [0, 0, 1], "hinge"),
    ],
    source: "Printed forearm cuff with Velcro strap",
  }),
  definePart({
    id: "palm-hand",
    name: "Prosthetic hand palm",
    category: "gripper",
    mass: 0.12,
    geometry: [box([0.09, 0.025, 0.08], [0, 0, 0], { color: WHITE })],
    snaps: [
      ...["thumb", "index", "middle", "ring", "little"].map((f, i) =>
        snap(`finger-${f}`, [0.045, 0, -0.03 + i * 0.015], [1, 0, 0], "hinge"),
      ),
      snap("wrist", [-0.045, 0, 0], [-1, 0, 0]),
    ],
    source: "Open-source printed prosthetic hand (InMoov-style) palm, servos in the forearm",
  }),
  definePart({
    id: "finger-segment",
    name: "Finger segment",
    category: "gripper",
    mass: 0.005,
    geometry: [capsule(0.008, 0.025, [0.0125, 0, 0], { rot: [0, 0, 90], color: WHITE })],
    snaps: [
      snap("base", [0, 0, 0], [-1, 0, 0], "hinge"),
      snap("tip", [0.025, 0, 0], [1, 0, 0], "hinge"),
    ],
    source: "Printed finger phalanx, 25 mm",
    friction: 1,
  }),
  definePart({
    id: "skirt-suction",
    name: "Suction skirt (wall climber)",
    category: "structure",
    mass: 0.02,
    // The foam does not collide: the suction model (forces/suction.ts) holds the seal's gap.
    // Only the rigid mounting ring at its top, under the plate, does.
    geometry: [
      cyl(0.06, 0.008, [0, -0.001, 0], { color: BLACK, collide: false }),
      cyl(0.045, 0.002, [0, 0.004, 0], { color: "#333333" }),
    ],
    snaps: [snap("fan", [0, 0.005, 0], [0, 1, 0]), snap("seal", [0, -0.005, 0], [0, -1, 0])],
    source:
      "Foam skirt, 120 mm, around the fan intake of a wall-climbing robot; about 1.2 kPa from a 64 mm ducted fan at full speed (EDF static pressure)",
    friction: 0.9,
    suction: { area: Math.PI * 0.06 ** 2, maxPressure: 1200, tau: 0.15, leakGap: 0.01 },
  }),
  definePart({
    id: "clamp-cable",
    name: "Cable clamp with friction wheels",
    category: "structure",
    mass: 0.08,
    geometry: [
      box([0.06, 0.08, 0.01], [0, 0, -0.025], { color: ALU }),
      box([0.06, 0.08, 0.01], [0, 0, 0.025], { color: ALU }),
      // The wheels squeeze the cable; their grip is the cable model's (forces/cable.ts).
      cyl(0.015, 0.012, [0.018, 0, 0], { color: "#1b1b1b", collide: false }),
      cyl(0.015, 0.012, [-0.018, 0, 0], { color: "#1b1b1b", collide: false }),
    ],
    snaps: [snap("cable", [0, 0, 0], [0, 1, 0], "axle"), snap("motor", [0, 0.04, 0], [0, 1, 0])],
    source: "Cable-climbing robot clamp: two 30 mm urethane wheels squeezing a 6 mm cable",
    friction: 1.2,
    // Springs squeeze each wheel onto the cable with 20 N; urethane on steel μ ≈ 0.9.
    cable: { wheelRadius: 0.015, clampForce: 20, friction: 0.9 },
  }),
  definePart({
    id: "pendulum-sphere-drive",
    name: "Sphere robot pendulum drive",
    category: "structure",
    mass: 0.2,
    geometry: [
      box([0.05, 0.03, 0.06], [0, -0.02, 0], { color: "#2c3e50" }),
      cyl(0.004, 0.1, [0, 0, 0], { rot: [90, 0, 0], color: ALU, weight: 0.1 }),
    ],
    snaps: [
      snap("axle-left", [0, 0, -0.05], [0, 0, -1], "axle"),
      snap("axle-right", [0, 0, 0.05], [0, 0, 1], "axle"),
    ],
    source: "Sphero-style pendulum drive: battery and motor hang below the shell axle",
  }),
];

export const GRIPPERS: MechPart[] = [
  definePart({
    id: "gripper-parallel",
    name: "Parallel servo gripper",
    category: "gripper",
    mass: 0.05,
    geometry: [
      box([0.03, 0.02, 0.06], [0, 0, 0], { color: ALU }),
      box([0.04, 0.012, 0.004], [0.035, 0, -0.02], { color: ALU }),
      box([0.04, 0.012, 0.004], [0.035, 0, 0.02], { color: ALU }),
    ],
    snaps: [
      snap("wrist", [-0.015, 0, 0], [-1, 0, 0], "horn"),
      snap("jaw-left", [0.035, 0, -0.018], [0, 0, 1], "hinge"),
      snap("jaw-right", [0.035, 0, 0.018], [0, 0, -1], "hinge"),
    ],
    source: "Aluminium parallel gripper for MG996R, 0–40 mm opening",
    friction: 1,
    travel: 0.04,
  }),
  definePart({
    id: "gripper-jaw",
    name: "Gripper jaw (rubber pad)",
    category: "gripper",
    mass: 0.006,
    geometry: [
      box([0.02, 0.02, 0.004], [0, 0, 0], { color: ALU }),
      box([0.018, 0.018, 0.002], [0, 0, 0.003], { color: BLACK, weight: 0.5 }),
    ],
    snaps: [snap("slide", [0, 0.01, 0], [0, 1, 0], "mount"), snap("pad", [0, 0, 0.004], [0, 0, 1])],
    source: "Sliding jaw of a parallel gripper with a rubber pad on its inner face (+z)",
    // Rubber on PLA or wood: μ ≈ 0.9–1.1 (engineering friction tables).
    friction: 1.1,
  }),
  definePart({
    id: "gripper-claw-sg90",
    name: "SG90 claw gripper",
    category: "gripper",
    mass: 0.015,
    geometry: [
      box([0.025, 0.012, 0.03], [0, 0, 0], { color: "#3498db" }),
      box([0.03, 0.008, 0.003], [0.027, 0, -0.012], { color: "#3498db" }),
      box([0.03, 0.008, 0.003], [0.027, 0, 0.012], { color: "#3498db" }),
    ],
    snaps: [snap("wrist", [-0.0125, 0, 0], [-1, 0, 0], "horn")],
    source: "Acrylic claw of the common 4-DOF desktop arm (MeArm style)",
    friction: 1,
    travel: 0.03,
  }),
  definePart({
    id: "release-payload",
    name: "Payload release hook",
    category: "gripper",
    mass: 0.01,
    geometry: [
      box([0.02, 0.01, 0.02], [0, 0, 0], { color: BLACK }),
      box([0.003, 0.015, 0.003], [0.005, -0.012, 0], { color: ALU }),
    ],
    snaps: [
      snap("top", [0, 0.005, 0], [0, 1, 0]),
      snap("hook", [0.005, -0.02, 0], [0, -1, 0], "hinge"),
    ],
    source: "Servo-driven drop hook for delivery drones",
  }),
  definePart({
    id: "pusher-servo",
    name: "Sorting pusher arm",
    category: "gripper",
    mass: 0.008,
    geometry: [box([0.06, 0.02, 0.003], [0.03, 0, 0], { color: PLA })],
    snaps: [snap("hub", [0, 0, 0], [0, -1, 0], "horn")],
    source: "Printed pusher paddle for a sorting conveyor",
    friction: 0.3,
  }),
  definePart({
    id: "launcher-flywheel",
    name: "Flywheel ball launcher",
    category: "gripper",
    mass: 0.08,
    geometry: [
      box([0.06, 0.03, 0.06], [0, 0, 0], { color: BLACK }),
      cyl(0.02, 0.012, [0.01, 0, -0.022], { color: "#e74c3c", weight: 0.5 }),
      cyl(0.02, 0.012, [0.01, 0, 0.022], { color: "#e74c3c", weight: 0.5 }),
    ],
    snaps: [snap("base", [0, -0.015, 0], [0, -1, 0]), snap("muzzle", [0.03, 0, 0], [1, 0, 0])],
    source: "Two-flywheel foam ball launcher with 130-size motors",
    // 130 motors at 6 V: ~10 000 rpm no-load; a foam ball leaves at about half the rim speed.
    // 40 mm foam ball, 3 g, sphere drag coefficient 0.47 (Hoerner, "Fluid-Dynamic Drag").
    launcher: {
      flywheelRadius: 0.02,
      noLoadSpeed: 1047,
      spinUpS: 0.4,
      efficiency: 0.5,
      ball: { radius: 0.02, mass: 0.003, cd: 0.47 },
    },
  }),
];

/** A linear axis: rail along +x of length `travel`, carriage on top. */
function axis(id: string, name: string, travel: number, mass: number, source: string): MechPart {
  return definePart({
    id,
    name,
    category: "linear",
    mass,
    geometry: [
      box([travel + 0.06, 0.02, 0.02], [travel / 2, 0, 0], { color: ALU }),
      box([0.04, 0.012, 0.04], [0, 0.016, 0], { color: BLACK, weight: 0.3 }),
    ],
    snaps: [
      snap("carriage", [0, 0.022, 0], [0, 1, 0], "mount"),
      snap("motor", [-0.03, 0, 0], [-1, 0, 0], "shaft"),
      snap("base", [travel / 2, -0.01, 0], [0, -1, 0]),
    ],
    source,
    travel,
  });
}

export const LINEAR: MechPart[] = [
  axis(
    "axis-belt-300",
    "Belt linear axis (300 mm)",
    0.3,
    0.35,
    "2020 extrusion with GT2 belt, 20-tooth pulley: 40 mm per rev",
  ),
  axis(
    "axis-leadscrew-100",
    "Lead-screw Z axis (100 mm)",
    0.1,
    0.25,
    "T8 lead screw, 8 mm per rev",
  ),
  axis(
    "axis-plotter-200",
    "Plotter axis (200 mm)",
    0.2,
    0.15,
    "Drawing-robot axis: 8 mm rods and a GT2 belt",
  ),
  definePart({
    id: "conveyor-500",
    name: "Belt conveyor (500 mm)",
    category: "linear",
    mass: 0.6,
    geometry: [
      box([0.5, 0.01, 0.08], [0, 0, 0], { color: "#2d3436" }),
      // The belt's top run is tangent to the rollers (top 5 mm, radius 15 mm), so a block
      // reaching the end rides over the roller instead of meeting a 10 mm step.
      cyl(0.015, 0.09, [0.25, -0.01, 0], { rot: [90, 0, 0], color: ALU }),
      cyl(0.015, 0.09, [-0.25, -0.01, 0], { rot: [90, 0, 0], color: ALU }),
      ...[-0.2, 0.2].flatMap((x) =>
        [-0.045, 0.045].map((zz) => box([0.02, 0.05, 0.005], [x, -0.04, zz], { color: ALU })),
      ),
    ],
    snaps: [
      snap("belt", [0, 0.005, 0], [0, 1, 0], "mount"),
      snap("drive", [0.25, -0.01, 0.045], [0, 0, 1], "shaft"),
    ],
    source: "Desktop belt conveyor, 500 × 80 mm belt on two 30 mm rollers",
    friction: 1,
    // Rubber belt on PLA or wood blocks: μ ≈ 0.7.
    belt: { rollerRadius: 0.015, top: 0.005, friction: 0.7 },
    travel: 0.5,
  }),
  definePart({
    id: "rail-cart-1m",
    name: "Cart rail (1 m)",
    category: "linear",
    mass: 0.8,
    geometry: [box([1, 0.02, 0.02], [0, 0, 0], { color: ALU })],
    snaps: [snap("carriage", [0, 0.01, 0], [0, 1, 0], "mount")],
    source: "1 m linear rail for a cart-pole rig",
    travel: 0.9,
  }),
  definePart({
    id: "head-pen",
    name: "Pen holder with lift",
    category: "linear",
    mass: 0.02,
    geometry: [
      box([0.03, 0.03, 0.02], [0, 0, 0], { color: PLA }),
      cyl(0.005, 0.06, [0.02, -0.02, 0], { color: "#2980b9", weight: 0.5 }),
    ],
    snaps: [
      snap("carriage", [0, 0.015, 0], [0, 1, 0]),
      snap("tip", [0.02, -0.05, 0], [0, -1, 0], "sensor"),
    ],
    source: "Plotter pen lift driven by an SG90",
    // A 0.5 mm fineliner; it inks a surface within 0.3 mm of its tip (it touches the paper).
    tool: { kind: "pen", width: 0.0008, range: 0.0003 },
  }),
  definePart({
    id: "head-hotend",
    name: "3D printer hot end",
    category: "linear",
    mass: 0.06,
    geometry: [
      box([0.03, 0.04, 0.03], [0, 0, 0], { color: ALU }),
      cone(0.004, 0.008, [0, -0.024, 0], { rot: [180, 0, 0], color: "#c9a227", weight: 0.3 }),
    ],
    snaps: [
      snap("carriage", [0, 0.02, 0], [0, 1, 0]),
      snap("nozzle", [0, -0.028, 0], [0, -1, 0], "sensor"),
    ],
    source: "E3D-style hot end with a 0.4 mm brass nozzle",
    // A 0.4 mm nozzle lays a line about 0.45 mm wide; it deposits within 0.5 mm of the surface.
    tool: { kind: "nozzle", width: 0.00045, range: 0.0005 },
  }),
  definePart({
    id: "head-laser",
    name: "Laser engraver module",
    category: "linear",
    mass: 0.09,
    geometry: [
      box([0.035, 0.07, 0.035], [0, 0, 0], { color: BLACK }),
      cyl(0.008, 0.01, [0, -0.04, 0], { color: ALU }),
    ],
    snaps: [
      snap("carriage", [0, 0.035, 0], [0, 1, 0]),
      snap("lens", [0, -0.045, 0], [0, -1, 0], "sensor"),
    ],
    source: "Diode laser module for desktop engravers",
    // Focused to about 0.2 mm; it marks the first surface within 10 cm below the lens.
    tool: { kind: "laser", width: 0.0004, range: 0.1 },
  }),
  definePart({
    id: "spindle-cnc",
    name: "CNC spindle (775 motor)",
    category: "linear",
    mass: 0.35,
    geometry: [
      cyl(0.021, 0.07, [0, 0, 0], { color: "#7f8c8d" }),
      // The end mill cuts what it touches, so it has no collider: the cutter model marks the
      // workpiece where the bit is below its surface.
      cyl(0.004, 0.025, [0, -0.047, 0], { color: ALU, collide: false }),
    ],
    snaps: [
      snap("carriage", [0, 0.035, 0], [0, 1, 0]),
      snap("bit", [0, -0.06, 0], [0, -1, 0], "sensor"),
    ],
    source: "775 brushed spindle with ER11 collet",
    // A 3.175 mm end mill; a groove shows where the tip is up to 5 mm under the surface.
    tool: { kind: "cutter", width: 0.0032, range: 0.005 },
  }),
  definePart({
    id: "arm-delta",
    name: "Delta robot arm pair",
    category: "structure",
    mass: 0.01,
    geometry: [
      cyl(0.003, 0.12, [0, -0.06, -0.015], { color: "#2c3e50" }),
      cyl(0.003, 0.12, [0, -0.06, 0.015], { color: "#2c3e50" }),
    ],
    snaps: [
      snap("top", [0, 0, 0], [0, 1, 0], "hinge"),
      snap("bottom", [0, -0.12, 0], [0, -1, 0], "hinge"),
    ],
    source: "Carbon rod parallelogram, 120 mm, ball joints at both ends",
  }),
  definePart({
    id: "effector-delta",
    name: "Delta robot end effector",
    category: "structure",
    mass: 0.02,
    geometry: [
      extrude(
        [
          [0.03, 0],
          [-0.015, 0.026],
          [-0.015, -0.026],
        ],
        0.004,
        [0, 0, 0],
        { color: PLA },
      ),
    ],
    snaps: [
      snap("arm-1", [0.03, 0, 0], [1, 0, 0], "hinge"),
      snap("arm-2", [-0.015, 0, 0.026], [-0.5, 0, Math.sqrt(3) / 2], "hinge"),
      snap("arm-3", [-0.015, 0, -0.026], [-0.5, 0, -Math.sqrt(3) / 2], "hinge"),
      snap("tool", [0, -0.002, 0], [0, -1, 0]),
    ],
    source: "Printed triangular effector for a 3-servo delta",
  }),
  definePart({
    id: "frame-gantry",
    name: "Gantry frame (CNC, plotter, printer)",
    category: "structure",
    mass: 1.5,
    geometry: [
      box([0.4, 0.02, 0.02], [0, 0, -0.2], { color: ALU }),
      box([0.4, 0.02, 0.02], [0, 0, 0.2], { color: ALU }),
      box([0.02, 0.02, 0.4], [-0.2, 0, 0], { color: ALU }),
      box([0.02, 0.02, 0.4], [0.2, 0, 0], { color: ALU }),
      ...[-0.2, 0.2].flatMap((x) =>
        [-0.2, 0.2].map((zz) => box([0.02, 0.3, 0.02], [x, 0.16, zz], { color: ALU })),
      ),
      box([0.38, 0.004, 0.38], [0, 0.012, 0], { color: "#ecf0f1" }), // bed
    ],
    snaps: [
      snap("x-axis", [0, 0.3, -0.2], [0, 0, 1], "mount"),
      snap("y-axis", [-0.2, 0.02, 0], [1, 0, 0], "mount"),
      snap("bed", [0, 0.014, 0], [0, 1, 0]),
    ],
    source: "2020 aluminium extrusion frame, 400 × 400 × 320 mm",
  }),
];
