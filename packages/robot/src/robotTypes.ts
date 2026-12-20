/*
 * Every robot type in docs/ROBOTICS-PLAN.md section 3, as data for the site's /robotics pages
 * (T15.7): what it is, how it moves, its parts (MECH_PARTS ids), the physics the simulator
 * uses, its starter project and the courses that teach it. Later robot tracks fill in each
 * entry (a sample RobotSpec, sandboxes, lessons); the pages read only this file.
 *
 * Board letters (plan section 3): U = Uno/Nano, M = Mega, P = Pico, E = ESP32. The wave is the
 * plan's delivery order (A first, F last); `level` maps it to a learner's level.
 */

export const ROBOT_GROUPS = {
  W: {
    title: "Wheeled vehicles and robots",
    blurb: "Cars, rovers and robots that roll. Most people's first robot is one of these.",
    physics:
      "A motor turns a wheel; friction where the tyre meets the floor pushes the robot forward. Turning comes from running the wheels at different speeds (differential drive) or from steering the front wheels (Ackermann). Mass, wheel size and motor torque decide how fast it speeds up.",
    diagram: `title Wheeled robot loop
row sense:io:"sensors" -> ard:"Arduino sketch" -> drv:"motor driver" -> mot:"DC gear motors" -> bot:plant:"wheels on the floor"
back bot -> sense "distance, line, wheel turns"`,
  },
  A: {
    title: "Self-driving behaviours",
    blurb:
      "The programs that make a wheeled robot drive itself. Each one works on the vehicles above.",
    physics:
      "These are about sensing and deciding, not new mechanics. Sensors measure the world (a line under the robot, the distance to a wall, its own position), and a control loop turns the measurement into motor commands, many times a second.",
    diagram: `title Sense, decide, act
row sense:"sensors" -> est:"estimate (line, range, pose)" -> s:sum -> ctl:"control loop" -> drv:"motor driver" -> car:plant:"vehicle"
row goal:io:"goal"@2
edge goal -> s
back car -> sense "the world changes"`,
  },
  L: {
    title: "Legged robots",
    blurb: "Walkers with two, four or six legs, driven by chains of servos.",
    physics:
      "Each leg is a chain of joints that a servo holds at an angle. The robot stays up while its centre of mass is above the area between its feet on the ground; a gait is the order in which feet lift so that stays true.",
    diagram: `title Gait loop
row gait:"gait sequencer" -> ik:"leg angles (IK)" -> drv:"servo driver" -> serv:"leg servos" -> legs:plant:"legs and feet"
back legs -> gait "body tilt (IMU)"`,
  },
  R: {
    title: "Arms and fixed robots",
    blurb: "Robots bolted to a table: arms, plotters, CNC machines, conveyors and balancing rigs.",
    physics:
      "Joints rotate (servos) or slide (steppers on belts and lead screws). Kinematics turns joint angles into the tool's position and back. Gripped objects have mass and are held by friction at the fingers.",
    diagram: `title Joint control
row want:io:"target pose" -> ik:"inverse kinematics" -> drv:"servo / stepper driver" -> jnt:"joints" -> tool:plant:"tool tip"
back tool -> ik "encoders, limit switches"`,
  },
  D: {
    title: "Drones and aircraft",
    blurb: "Multirotors, blimps, helicopters and planes.",
    physics:
      "A spinning propeller pushes air down and the air pushes the propeller up: thrust grows with the square of its speed. A multirotor tilts by giving some rotors more thrust; a wing makes lift as air flows past it at an angle. Gravity never stops, so the control loop must never stop either.",
    diagram: `title Attitude loop
row want:io:"stick or setpoint" -> s:sum -> pid:"attitude PID" -> mix:"motor mixer" -> esc:"ESCs + motors" -> air:plant:"airframe"
back air -> s "IMU attitude"`,
  },
  S: {
    title: "Surface and underwater",
    blurb: "Boats, sailboats, an underwater ROV and a robot fish.",
    physics:
      "Water pushes up with a force equal to the weight of the water the hull moves aside (Archimedes), and pushes back against motion (drag) more strongly the faster you go. Propellers and fins push water back to move forward; a rudder only works while water flows past it.",
    diagram: `title Boat and ROV loop
row want:io:"heading, depth" -> s:sum -> ctl:"controller" -> drv:"ESC / servo" -> thr:"prop, rudder, fin" -> hull:plant:"hull in water"
back hull -> s "compass, GPS, depth"`,
  },
  X: {
    title: "Special robots",
    blurb: "Climbers, a rolling sphere, a snake and assistive robots worn on the body.",
    physics:
      "Each adds one special force: suction that holds a climber to a wall, friction that is low along a snake's body and high sideways, or a human arm's muscle torque that an exoskeleton adds to.",
    diagram: `title Sensor to special force
row sense:"sensor (IMU, EMG, pressure)" -> ard:"Arduino sketch" -> drv:"driver" -> act:"pump, motor or servo" -> body:plant:"robot and its special force"
back body -> sense "measured result"`,
  },
} as const;

export type RobotGroup = keyof typeof ROBOT_GROUPS;
export type RobotLevel = "beginner" | "intermediate" | "advanced";

export interface RobotType {
  /** Plan id, e.g. "W1". */
  id: string;
  /** URL segment, e.g. "two-wheel-drive". */
  slug: string;
  name: string;
  group: RobotGroup;
  /** Delivery wave in the plan (A–F). */
  wave: string;
  /** What it is, in one or two plain sentences. */
  summary: string;
  /** How it moves: its actuators and mechanism (for behaviours, the sensors it needs). */
  mechanism: string;
  /** The physics in plain words for this robot; the group's text is used when missing. */
  physics?: string;
  /** A ```blocks diagram (packages/content/src/blocks.ts) of its control loop; else the group's. */
  diagram?: string;
  /** How the 3D simulator models it. */
  simulation: string;
  /** Self-driving behaviours: the algorithm taught. */
  algorithm?: string;
  /** Boards it runs on (plan letters). */
  boards?: string;
  /** Mechanical parts from MECH_PARTS. */
  parts: string[];
  /** The starter project a learner builds first. */
  starter: string;
  /** Playground example id of the ready-to-run starter (`/playground?example=<id>`), if built. */
  example?: string;
  /** Slugs of the planned courses that teach it (see ROBOT_COURSES). */
  courses: string[];
}

/**
 * The robotics courses in plan section 7, in learning order from beginner to advanced: the
 * /robotics learning path lists them in this order. Theory courses teach no robot of their own.
 * A course without a content/courses folder yet shows as "coming soon".
 */
export interface RobotCourse {
  slug: string;
  title: string;
  robots: string[];
  wave: string;
  /** Theory course: concepts and maths in sketches, used by the robot courses. */
  theory?: boolean;
}

const COURSES_IN_PLAN_ORDER: RobotCourse[] = [
  {
    slug: "robotics-fundamentals",
    title: "Robotics fundamentals",
    robots: [],
    wave: "B",
    theory: true,
  },
  {
    slug: "self-driving-basics",
    title: "Self-driving basics",
    robots: ["W1", "W2", "A1", "A2", "A3"],
    wave: "B",
  },
  {
    slug: "robot-vacuum-and-agv",
    title: "Robot vacuum and warehouse AGV",
    robots: ["W12", "W13"],
    wave: "C–D",
  },
  {
    slug: "car-like-steering",
    title: "Car-like steering and autonomous driving",
    robots: ["W3", "W4", "W11", "A10", "A11"],
    wave: "B–D",
  },
  {
    slug: "robot-arms",
    title: "Robot arms",
    robots: ["R2", "R3", "R4", "R13"],
    wave: "C",
  },
  {
    slug: "machines-plotter-cnc-printer",
    title: "Machines: plotter, CNC and 3D printer",
    robots: ["R1", "R5", "R6", "R7"],
    wave: "B–E",
  },
  { slug: "conveyor-and-sorting", title: "Conveyor and sorting", robots: ["R9"], wave: "C" },
  {
    slug: "balance-control",
    title: "Balance control (PID)",
    robots: ["W9", "W10", "W15", "R11", "R12", "D1"],
    wave: "C–D",
  },
  {
    slug: "localisation-and-mazes",
    title: "Localisation and mazes",
    robots: ["A4", "A5", "A6", "W12"],
    wave: "C",
  },
  { slug: "special-wheels", title: "Special wheels", robots: ["W5", "W6", "W7"], wave: "C" },
  {
    slug: "legged-robots",
    title: "Legged robots",
    robots: ["L1", "L3", "L4", "L5", "L6"],
    wave: "C–E",
  },
  {
    slug: "drone-basics",
    title: "Drone basics",
    robots: ["D1", "D3"],
    wave: "C–D",
  },
  {
    slug: "multirotor-flight-control",
    title: "Multirotor flight control",
    robots: ["D3", "D4", "D5", "D6", "D7", "D12"],
    wave: "D–E",
  },
  {
    slug: "drone-and-aircraft-fundamentals",
    title: "Drone and aircraft fundamentals",
    robots: [],
    wave: "C",
    theory: true,
  },
  {
    slug: "drones-first-flights",
    title: "Drones: first flights",
    robots: ["D2"],
    wave: "C–D",
  },
  {
    slug: "aircraft-and-helicopters",
    title: "Aircraft and helicopters",
    robots: ["D5", "D6", "D7", "D8", "D9", "D10", "D11"],
    wave: "E–F",
  },
  {
    slug: "marine-fundamentals",
    title: "Marine fundamentals",
    robots: [],
    wave: "D",
    theory: true,
  },
  {
    slug: "boats-and-sailing",
    title: "Boats and sailing",
    robots: ["S1", "S2", "S3", "S4"],
    wave: "D–E",
  },
  {
    slug: "underwater-robots",
    title: "Underwater robots",
    robots: ["S5", "S6"],
    wave: "E",
  },
  {
    slug: "outdoor-autonomous-vehicles",
    title: "Outdoor autonomous vehicles",
    robots: ["A7", "W8", "S3"],
    wave: "D–E",
  },
  {
    slug: "lidar-maps-and-cameras",
    title: "Lidar, maps and cameras",
    robots: ["A8", "A9"],
    wave: "E",
  },
  {
    slug: "multi-robot-systems",
    title: "Multi-robot systems",
    robots: ["A13", "D13"],
    wave: "E",
  },
  { slug: "competitions", title: "Competitions", robots: ["W14"], wave: "D" },
  {
    slug: "simulation-to-real-hardware",
    title: "From simulation to real hardware",
    robots: [],
    wave: "D",
    theory: true,
  },
  {
    slug: "swarms-and-machine-learning",
    title: "Swarms and machine learning",
    robots: ["A12"],
    wave: "F",
  },
  { slug: "puzzle-and-game-robots", title: "Puzzle and game robots", robots: ["R13"], wave: "F" },
  {
    slug: "special-robots",
    title: "Special robots",
    robots: ["X1", "X2", "X3", "X4", "X5", "X6"],
    wave: "F",
  },
];

/** In learning order: by first wave, keeping the plan's order within a wave (sort is stable). */
export const ROBOT_COURSES: RobotCourse[] = [...COURSES_IN_PLAN_ORDER].sort((a, b) =>
  a.wave.trim()[0]!.localeCompare(b.wave.trim()[0]!),
);

export const ROBOT_TYPES: RobotType[] = [
  {
    id: "W1",
    slug: "two-wheel-drive",
    name: "Two-wheel differential drive (2WD)",
    group: "W",
    wave: "B",
    summary:
      "The classic first robot: a small plate with two driven wheels and a ball caster. It turns by running its wheels at different speeds.",
    mechanism: "2 TT motors + caster wheel, L298N",
    simulation: "2 motorised revolute joints, rolling friction, the caster is a ball joint",
    boards: "U",
    parts: [
      "chassis-2wd",
      "motor-tt",
      "wheel-65",
      "caster-ball",
      "battery-aa-4",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Drive a square: forward, turn 90°, repeat",
    example: "robot-square",
    courses: ["self-driving-basics"],
  },
  {
    id: "W2",
    slug: "four-wheel-drive",
    name: "Four-wheel differential drive (4WD)",
    group: "W",
    wave: "B",
    summary:
      "Four driven wheels on a two-deck chassis. It steers like a tank, so the tyres must skid sideways to turn.",
    mechanism: "4 motors, skid steering",
    simulation:
      "4 motorised revolute joints, two per L298N channel; tyre friction decides how much it skids when it turns on the spot",
    boards: "U",
    parts: ["chassis-4wd", "motor-tt", "wheel-65", "battery-18650-2s", "board-uno", "driver-l298n"],
    starter: "Spin in place and measure how much the tyres skid",
    example: "robot-4wd",
    courses: ["self-driving-basics"],
  },
  {
    id: "W3",
    slug: "ackermann-car",
    name: "Car-like steering (Ackermann)",
    group: "W",
    wave: "B",
    summary:
      "A small car that steers its front wheels with a servo, like a real car, and drives the rear wheels with one motor.",
    mechanism:
      "1 SG90 steering servo on D10 turns both front knuckles; 1 JGA25 gear motor on an L298N drives the rear axle through a differential",
    simulation:
      "each front knuckle is a servo joint at its exact Ackermann angle for the servo's bicycle-model angle; one motor shared by both rear axle joints (a differential); a coil-over spring and damper at each corner; tyre grip from the simplified Pacejka model",
    boards: "U",
    parts: [
      "chassis-ackermann",
      "servo-sg90",
      "knuckle-steering",
      "strut-coilover",
      "motor-jga25",
      "wheel-rc-65",
      "battery-18650-2s",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Drive a figure eight with the steering servo",
    example: "robot-ackermann",
    courses: ["car-like-steering"],
  },
  {
    id: "W4",
    slug: "race-car",
    name: "1/10 scale race car (F1TENTH style)",
    group: "W",
    wave: "D",
    summary:
      "A 1/10 scale race car with a brushless motor and ESC, in the style of the F1TENTH competition. Fast enough that tyres slip in corners.",
    mechanism: "Ackermann + brushless ESC",
    simulation:
      "like W3 at 1/10 scale; the tyres follow the simplified Pacejka curve, so past about 0.9 g of cornering they slide and the car runs wide",
    boards: "U",
    parts: [
      "chassis-race",
      "motor-hub-rc540",
      "esc-30a",
      "servo-mg996r",
      "knuckle-steering-10",
      "strut-coilover-10",
      "wheel-rc-110",
      "battery-lipo-2s-1000",
      "board-uno",
    ],
    starter: "Lap a track while keeping the tyres inside their grip",
    example: "robot-race-car",
    courses: ["car-like-steering"],
  },
  {
    id: "W5",
    slug: "mecanum-vehicle",
    name: "Mecanum wheel vehicle",
    group: "W",
    wave: "C",
    summary:
      "Four mecanum wheels with 45° rollers let this vehicle drive sideways and diagonally without turning.",
    mechanism:
      "4 gear motors with 45° roller wheels in an X seen from above, on two L298N drivers; each wheel's speed is a mix of forward, sideways and turning",
    simulation:
      "the wheels are frictionless cylinders; a roller model applies the floor's friction only along the axis of the roller that touches the floor, so the wheel slides freely across it",
    boards: "U, M",
    parts: [
      "chassis-4wd",
      "wheel-mecanum-60-left",
      "wheel-mecanum-60-right",
      "motor-jga25",
      "battery-18650-2s",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Drive a square without turning: forward, strafe, back, strafe",
    example: "robot-mecanum",
    courses: ["special-wheels"],
  },
  {
    id: "W6",
    slug: "kiwi-drive",
    name: "Three-wheel omni vehicle (kiwi drive)",
    group: "W",
    wave: "C",
    summary:
      "Three omni wheels 120° apart: the vehicle can move in any direction and rotate at the same time.",
    mechanism: "3 N20 gear motors with omni wheels 120° apart, on two L298N drivers",
    simulation:
      "like W5 with the rollers along the rim (90°): each wheel grips only in its rolling direction and slides freely along its axle",
    boards: "U",
    parts: [
      "chassis-round",
      "motor-n20",
      "wheel-omni-58",
      "battery-18650-2s",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Drive forward, spin on the spot, then slide sideways",
    example: "robot-kiwi",
    courses: ["special-wheels"],
  },
  {
    id: "W7",
    slug: "tracked-vehicle",
    name: "Tracked vehicle (tank)",
    group: "W",
    wave: "C",
    summary:
      "A tank with two rubber tracks. Tracks spread the weight and grip loose ground, at the cost of skidding when turning.",
    mechanism: "2 gear motors, one per rubber track, on an L298N; turns by skid steering",
    simulation:
      "each track's contact strip has its own belt speed from the motor model; friction pushes the belt forward and resists sliding sideways, which is what makes a tank turn slowly",
    boards: "U",
    parts: [
      "chassis-tank",
      "track-200",
      "motor-jga25",
      "battery-18650-2s",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Turn on the spot and climb a ramp",
    example: "robot-tank",
    courses: ["special-wheels"],
  },
  {
    id: "W8",
    slug: "rocker-bogie-rover",
    name: "Six-wheel rocker-bogie (Mars rover style)",
    group: "W",
    wave: "E",
    summary:
      "A Mars rover style six-wheeler. Its rocker and bogie arms pivot freely so all six wheels stay on rough ground.",
    mechanism: "6 motors + 4 steering servos",
    simulation: "free rocker and bogie joints, rough rocky terrain",
    boards: "M",
    parts: [
      "chassis-rover",
      "rocker-arm",
      "bogie-arm",
      "knuckle-rover",
      "wheel-rover-80",
      "motor-n20",
      "servo-mg90s",
      "battery-lipo-2s-1000",
      "board-mega",
      "sensor-compass",
    ],
    starter: "Cross a rock field without lifting a wheel",
    example: "robot-rover",
    courses: ["outdoor-autonomous-vehicles"],
  },
  {
    id: "W9",
    slug: "self-balancing-robot",
    name: "Two-wheel self-balancing robot",
    group: "W",
    wave: "C",
    summary:
      "A two-wheeled robot that stands upright by driving its wheels under its centre of mass, like balancing a broom on your hand.",
    mechanism:
      "2 gear motors on a TB6612FNG, an MPU6050 for the tilt and two wheel encoders for speed and position",
    physics:
      "An inverted pendulum: gravity tips the tower over faster the further it leans (torque m·g·h·sin θ). The only way to stay up is to drive the wheels under the centre of mass, like moving your hand under a broom. The IMU measures the tilt, a complementary filter blends the gyro and the accelerometer, and a PD loop turns tilt and tilt rate into wheel torque. A slower loop on the wheel encoders stops it rolling away while it balances.",
    diagram: `title Balance loop with encoder loop
row imu:"MPU6050 + filter" -> pd:"−(KP·θ + KD·θ̇)" -> s:sum -> drv:"TB6612 + motors" -> bot:plant:"robot"
row enc:"encoders"@1 -> kv:"KV·v + KX·x"@2
edge kv -> s
back bot -> imu "tilt"
back bot -> enc "wheel turns"`,
    simulation:
      "an inverted pendulum: a 140 mm tower with the battery on top, its centre of mass above the wheel axle; no caster, so it falls unless the sketch balances it",
    boards: "U",
    parts: [
      "chassis-balance",
      "motor-jga25",
      "wheel-85",
      "module-mpu6050",
      "sensor-encoder",
      "battery-18650-2s",
      "board-uno",
      "driver-tb6612",
    ],
    starter: "Stand still for 30 seconds with a complementary filter and a PID loop",
    example: "robot-balance",
    courses: ["balance-control"],
  },
  {
    id: "W10",
    slug: "ballbot",
    name: "Ballbot",
    group: "W",
    wave: "E",
    summary:
      "A robot balancing on a single ball, driven by three omni wheels pressing on the top of the ball.",
    mechanism:
      "3 JGA25 gear motors with omni wheels pressing on a 200 mm ball, 120° apart, on two L298N drivers; an MPU6050 on the deck",
    physics:
      "The same inverted pendulum as the self-balancing robot, in two directions at once. The body leans on a ball, and three omni wheels 120° apart roll the ball back under it. Each wheel can only push along its own direction, so the sketch splits the wanted ball motion (x, y and spin) into three wheel speeds, with one balance loop per axis.",
    diagram: `title Ballbot balance
row imu:"MPU6050 tilt x, y" -> pd:"balance PD per axis" -> mix:"3-wheel mixer" -> drv:"2 × L298N + motors" -> ball:plant:"body on ball"
back ball -> imu "tilt"`,
    simulation:
      "the ball is a free body of the robot; the omni wheels' roller model pushes on it (not on the floor), so turning the wheels rolls the ball under the deck",
    boards: "U, M",
    parts: [
      "ball-ballbot",
      "chassis-round",
      "wheel-omni-58",
      "motor-jga25",
      "module-mpu6050",
      "battery-lipo-3s-2200",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Stand on the ball for 10 seconds with two lean loops mixed into three wheels",
    example: "robot-ballbot",
    courses: ["balance-control"],
  },
  {
    id: "W11",
    slug: "car-with-trailer",
    name: "Car with trailer",
    group: "W",
    wave: "E",
    summary:
      "An Ackermann car towing a trailer on a ball hitch. Reversing with a trailer is a classic control puzzle.",
    mechanism: "Ackermann + towed trailer",
    simulation:
      "the W3 car plus a trailer body on a ball joint at the hitch and two free-rolling wheels; reversing, the trailer swings away from the steering (it jackknifes without feedback)",
    boards: "U",
    parts: [
      "chassis-ackermann",
      "chassis-trailer",
      "hitch-ball",
      "servo-sg90",
      "motor-jga25",
      "wheel-rc-65",
      "board-uno",
    ],
    starter: "Reverse with a trailer and watch it swing out",
    example: "robot-trailer",
    courses: ["car-like-steering"],
  },
  {
    id: "W12",
    slug: "robot-vacuum",
    name: "Robot vacuum cleaner",
    group: "W",
    wave: "C",
    summary:
      "A round 2WD robot with a bumper and cliff sensors that covers a room, like a robot vacuum cleaner.",
    mechanism: "round 2WD on N20 motors + front bumper on a switch + two downward IR cliff sensors",
    simulation:
      "the bumper is a contact box on the chassis, the cliff sensors are short raycasts to the floor, and the grader measures the share of the floor swept",
    boards: "U",
    parts: [
      "chassis-round",
      "motor-n20",
      "wheel-43",
      "caster-ball",
      "sensor-bumper",
      "sensor-ir-obstacle",
      "battery-18650-2s",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Clean the living room for a minute without falling down the stairs",
    example: "robot-vacuum",
    courses: ["localisation-and-mazes", "robot-vacuum-and-agv"],
  },
  {
    id: "W13",
    slug: "warehouse-agv",
    name: "Warehouse patrol vehicle (AGV)",
    group: "W",
    wave: "D",
    summary: "An automated guided vehicle that follows a route of RFID tags on a warehouse floor.",
    mechanism: "4WD on JGA25 gear motors, a QTR-8RC line array and a down-facing RC522 RFID reader",
    simulation:
      "MIFARE tags lie on the floor; the RC522 model holds a card while the reader is over one, and the QTR-8 reads the painted aisle line",
    boards: "U, M",
    parts: [
      "chassis-4wd",
      "motor-jga25",
      "wheel-65",
      "sensor-qtr8",
      "sensor-rfid",
      "battery-lipo-3s-2200",
      "board-uno",
      "driver-l298n",
    ],
    starter: "Follow the aisle and report every station tag",
    example: "robot-agv",
    courses: ["robot-vacuum-and-agv"],
  },
  {
    id: "W14",
    slug: "sumo-robot",
    name: "Sumo / competition robot",
    group: "W",
    wave: "D",
    summary:
      "A heavy, low robot that tries to push its opponent out of a round ring while staying inside the white edge.",
    mechanism:
      "a 4 mm steel plate with a scoop, two N20 gear motors on 43 mm wheels (L298N), an HC-SR04 looking ahead and a three-eye edge sensor bar under the nose; 497 g, inside the mini sumo class's 10 × 10 cm and 500 g",
    simulation:
      "a 77 cm mini sumo ring with a white border; the built-in opponent is a 500 g two-wheeled robot whose AI turns toward you and pushes, and backs off at the edge. Its wheels push with a gear motor's speed-force line and grip up to μ·N, so the robot that gets its scoop under the other takes its grip away",
    algorithm:
      "a state machine: wait 3 s for the start, spin to search, charge what the sonar sees, and back off and turn when an edge eye sees white",
    boards: "U",
    parts: [
      "chassis-sumo",
      "motor-n20",
      "wheel-43",
      "sensor-edge-3",
      "sensor-hcsr04",
      "battery-lipo-2s-1000",
      "board-uno",
    ],
    starter: "Find and push the built-in opponent out of the ring",
    example: "robot-sumo",
    courses: ["competitions"],
  },
  {
    id: "W15",
    slug: "self-balancing-bicycle",
    name: "Self-balancing bicycle / motorbike",
    group: "W",
    wave: "E",
    summary: "A two-wheel bicycle that stays upright by steering into its fall, as a rider does.",
    mechanism:
      "an N20 gear motor on the rear wheel (TB6612FNG), an MG90S servo on the steering fork and an MPU6050 on the frame",
    physics:
      "A bicycle falls sideways like an inverted pendulum, but it cannot move its wheels sideways. It steers instead: turning the front wheel into the lean makes the bike curve, and the curve swings the frame back upright. The faster it rides, the stronger each degree of steering is, so the gains depend on speed.",
    diagram: `title Steer into the fall
row imu:"MPU6050 lean" -> pd:"lean PD → steer angle" -> servo:"MG90S steering" -> bike:plant:"bike frame"
row spd:io:"speed setpoint"@1 -> mot:"N20 rear motor"@2
edge mot -> bike "speed"
back bike -> imu "lean"`,
    simulation:
      "a single-track frame on two knife-edge wheels: steering into the lean runs the wheels back under the centre of mass; two skids catch it at 15° of lean",
    boards: "U",
    parts: [
      "chassis-bike",
      "fork-bike",
      "wheel-bike-70",
      "servo-mg90s",
      "motor-n20",
      "module-mpu6050",
      "battery-18650-2s",
      "board-uno",
      "driver-tb6612",
    ],
    starter: "Ride straight for 5 m without falling",
    example: "robot-bicycle",
    courses: ["balance-control"],
  },
  {
    id: "A1",
    slug: "line-following",
    name: "Line following",
    group: "A",
    wave: "B",
    summary:
      "The robot follows a dark line on a light floor, reading it with infrared eyes under the front of the chassis.",
    mechanism: "3- or 5-channel TCRT5000 bar, or an 8-eye QTR array",
    simulation: "sample the floor colour under each eye from line map",
    algorithm: "left/right compare, PID",
    parts: ["sensor-line-5", "sensor-qtr8"],
    starter: "Follow the hard track's hairpins with five eyes and a PD controller",
    example: "robot-pid-line",
    courses: ["self-driving-basics"],
  },
  {
    id: "A2",
    slug: "obstacle-avoidance",
    name: "Obstacle avoidance",
    group: "A",
    wave: "B",
    summary:
      "The robot drives until an ultrasonic sensor sees something close, then picks a free direction.",
    mechanism: "HC-SR04, optionally on a scanning servo",
    simulation: "raycasts in a 15° cone",
    algorithm: "stop, turn, pick the free direction",
    parts: ["sensor-hcsr04", "mount-sensor-servo"],
    starter:
      "Wander the obstacle room without touching anything, looking left and right with a servo",
    example: "robot-scanner",
    courses: ["self-driving-basics"],
  },
  {
    id: "A3",
    slug: "wall-following",
    name: "Wall following",
    group: "A",
    wave: "B",
    summary:
      "The robot keeps a fixed distance from a wall at its side, a first taste of feedback control.",
    mechanism: "a side HC-SR04 for the distance and a front one for corners",
    simulation: "horizontal raycasts",
    algorithm: "PID on distance",
    parts: ["sensor-hcsr04"],
    starter: "Follow a corridor wall at 15 cm and turn its corner",
    example: "robot-wall",
    courses: ["self-driving-basics"],
  },
  {
    id: "A4",
    slug: "maze-solving",
    name: "Maze solving (Micromouse)",
    group: "A",
    wave: "C",
    summary:
      "A small robot finds its way to the centre of a maze, as in the Micromouse competition.",
    mechanism: "3–5 distance sensors + encoders",
    simulation: "seeded random 16×16 maze",
    algorithm: "left-hand rule, flood fill",
    parts: [
      "chassis-micromouse",
      "motor-n20",
      "wheel-43",
      "sensor-hcsr04",
      "sensor-encoder",
      "module-mpu6050",
    ],
    starter: "Find the middle of a seeded 16×16 maze by flood fill",
    example: "robot-micromouse",
    courses: ["localisation-and-mazes"],
  },
  {
    id: "A5",
    slug: "odometry",
    name: "Odometry, drive to a coordinate",
    group: "A",
    wave: "C",
    summary:
      "The robot works out where it is from how far each wheel turned, then drives to a coordinate.",
    mechanism: "encoders + MPU6050",
    simulation: "compared with the true pose to grade the error",
    algorithm: "position from distance travelled and turn angle",
    parts: ["chassis-2wd", "motor-tt", "wheel-65", "sensor-encoder"],
    starter: "Drive to (1 m, 0.5 m) and stop within 5 cm",
    example: "robot-odometry",
    courses: ["localisation-and-mazes"],
  },
  {
    id: "A6",
    slug: "follow-a-target",
    name: "Follow an object or person",
    group: "A",
    wave: "C",
    summary:
      "The robot keeps a set distance behind a moving object, like a cart following a person.",
    mechanism: "HC-SR04 or IR sensor",
    simulation: "target moves along a script",
    algorithm: "hold distance and heading",
    parts: ["sensor-hcsr04", "sensor-ir-obstacle"],
    starter: "Follow a walking target at 40 cm",
    example: "robot-follower",
    courses: ["localisation-and-mazes"],
  },
  {
    id: "A7",
    slug: "gps-waypoints",
    name: "GPS waypoint navigation",
    group: "A",
    wave: "D",
    summary:
      "Outdoors, the robot drives to GPS waypoints using a compass to know which way it faces.",
    mechanism: "GPS + QMC5883L compass",
    simulation: "large outdoor sandbox with geographic coordinates",
    algorithm: "bearing and distance to the next waypoint",
    parts: ["sensor-gps", "sensor-compass", "mount-gps-mast"],
    starter: "Visit three waypoints in a park",
    example: "robot-gps",
    courses: ["outdoor-autonomous-vehicles"],
  },
  {
    id: "A8",
    slug: "lidar-mapping",
    name: "2D lidar, mapping, path planning",
    group: "A",
    wave: "E",
    summary:
      "A spinning laser scanner measures 360 distances per turn; the robot builds a map and plans paths on it.",
    mechanism: "360° scanning lidar (UART)",
    simulation:
      "the RPLIDAR A1 model casts 360 rays per turn into the physics world and streams standard scan packets on Serial1; wheel encoders give odometry; a furnished room with a half wall between start and goal",
    algorithm:
      "log-odds occupancy grid, A* on the grid with a wall-clearance cost, scan-to-map heading correction (simple SLAM)",
    boards: "M",
    parts: [
      "chassis-2wd",
      "motor-tt",
      "wheel-65",
      "caster-ball",
      "battery-aa-4",
      "board-mega",
      "driver-l298n",
      "mount-standoff",
      "sensor-lidar-360",
      "sensor-encoder",
    ],
    starter: "Map a room, plan a path with A* and drive it",
    example: "robot-lidar-map",
    courses: ["lidar-maps-and-cameras"],
  },
  {
    id: "A9",
    slug: "camera-lane-keeping",
    name: "Camera lane keeping",
    group: "A",
    wave: "E",
    summary:
      "A small camera on the car sees the lane lines; image processing turns them into a steering angle.",
    mechanism: "virtual camera",
    simulation:
      "a 32 × 24 greyscale picture ray-cast from the mast camera 10 times a second, sent over MQTT on camera/cam1 (an Uno has no camera bus); a lane loop with two white lines 30 cm apart",
    algorithm:
      "threshold each floor row, find the two lane lines, steer by the mean centre error; remember the lane width to follow one line in curves",
    boards: "U",
    parts: [
      "chassis-2wd",
      "motor-tt",
      "wheel-65",
      "caster-ball",
      "battery-aa-4",
      "board-uno",
      "driver-l298n",
      "sensor-camera",
      "mount-camera-tilt",
    ],
    starter: "Keep the car between two lane lines",
    example: "robot-lane-camera",
    courses: ["lidar-maps-and-cameras"],
  },
  {
    id: "A10",
    slug: "traffic-signs-and-lights",
    name: "Traffic signs and lights",
    group: "A",
    wave: "D",
    summary: "The car recognises the colour of traffic lights and signs and obeys them.",
    mechanism: "TCS34725 colour sensor looking at the roadside lights, on the W3 lane-keeping car",
    simulation:
      "a street block with two intersections, traffic lights on a red 4 s, green 5 s, yellow 1 s script and a stop sign; the colour sensor reads the lamp's colour within 5 cm",
    algorithm:
      "colour ratios (R > 2B for red or yellow, G > 2R for green), a remembered waiting state",
    boards: "U",
    parts: ["sensor-color", "sensor-qtr8", "mount-standoff"],
    starter: "Stop at a red light and go on green",
    example: "robot-traffic-lights",
    courses: ["car-like-steering"],
  },
  {
    id: "A11",
    slug: "automatic-parking",
    name: "Automatic parking",
    group: "A",
    wave: "D",
    summary: "The car measures a gap between parked cars and reverses into it.",
    mechanism: "side and rear HC-SR04 on the W3 car",
    simulation:
      "a parking lot with a curb, parked cars and a marked 65 cm space; sonar rays find the gap, the grader checks the car ends in the space without touching anything",
    algorithm:
      "time the gap at a known speed, then two timed reversing arcs on full lock (a state machine)",
    boards: "U",
    parts: ["sensor-hcsr04"],
    starter: "Parallel park between two cars",
    example: "robot-parking",
    courses: ["car-like-steering"],
  },
  {
    id: "A12",
    slug: "behaviour-cloning",
    name: "Behaviour cloning (end-to-end)",
    group: "A",
    wave: "F",
    summary:
      "You drive the car by hand while it records camera images; a model trained on them then drives it.",
    mechanism: "the W1 camera car (A9): a mast camera and an Uno that steers by MQTT",
    simulation:
      "the A9 lane loop; the page records each 32 × 24 frame (camera/cam1/frame) with the steering the car shares on drive/turn, then the trained model publishes drive/cmd for every frame",
    algorithm:
      "ridge regression (least squares with a small weight penalty) from thresholded floor pixels to a steering number, trained in the browser outside the firmware",
    boards: "U",
    parts: [
      "chassis-2wd",
      "motor-tt",
      "wheel-65",
      "caster-ball",
      "battery-aa-4",
      "board-uno",
      "driver-l298n",
      "sensor-camera",
      "mount-camera-tilt",
    ],
    starter: "Record a lap, train a model, let it drive",
    example: "robot-behaviour-cloning",
    courses: ["swarms-and-machine-learning"],
  },
  {
    id: "A13",
    slug: "platooning",
    name: "Platooning and intersections",
    group: "A",
    wave: "E",
    summary:
      "Several robots drive in a convoy and cross intersections, sharing their state over MQTT.",
    mechanism: "the sensors above + MQTT",
    simulation:
      "three cars in one physics world (T15.27), one Uno each running the same sketch with its robot number in EEPROM, all on one MQTT broker",
    algorithm:
      "the leader shares its speed command over MQTT; each follower adds it as feedforward to a P controller on its sonar gap",
    boards: "U",
    parts: [
      "chassis-2wd",
      "motor-tt",
      "wheel-65",
      "caster-ball",
      "battery-aa-4",
      "board-uno",
      "driver-l298n",
      "sensor-hcsr04",
    ],
    starter: "Drive three robots in a convoy",
    example: "robot-platoon",
    courses: ["multi-robot-systems"],
  },
  {
    id: "L1",
    slug: "otto-biped",
    name: "Small biped (Otto style)",
    group: "L",
    wave: "C",
    summary:
      "A small walking robot with four hobby servos: two hips and two ankles. It walks by rocking from foot to foot and swinging the lifted leg forward.",
    mechanism:
      "4 SG90 servos on board pins: two hips turn the legs about the vertical, two ankles roll the feet",
    simulation:
      "four servo joints with the SG90's speed and torque limits, flat feet with friction, driven by a gait table the sketch steps through",
    boards: "U",
    parts: [
      "body-biped-otto",
      "servo-sg90",
      "leg-biped-otto",
      "foot-biped",
      "battery-aa-4",
      "board-nano",
    ],
    starter: "Walk forward with a gait table",
    example: "robot-otto",
    courses: ["legged-robots"],
  },
  {
    id: "L2",
    slug: "humanoid-biped",
    name: "Biped with 6–10 DOF",
    group: "L",
    wave: "E",
    summary:
      "A biped with six to ten servos that can shift its weight and keep its centre of mass over the standing foot.",
    mechanism: "6–10 servos via PCA9685",
    simulation: "servo joints on a PCA9685, static balance on the centre of mass",
    boards: "U, M",
    parts: [
      "body-biped-otto",
      "servo-mg90s",
      "bracket-servo-u",
      "foot-biped",
      "driver-pca9685",
      "board-mega",
    ],
    starter: "Stand on one foot, then walk",
    courses: [],
  },
  {
    id: "L3",
    slug: "quadruped-8-servo",
    name: "Quadruped, 8 servos",
    group: "L",
    wave: "D",
    summary:
      "A four-legged robot with two servos per leg on a PCA9685. It places each foot with inverse kinematics and walks with the crawl and trot gaits.",
    mechanism: "4 legs × 2 joints (hip and knee), 8 SG90 servos on a PCA9685 over I2C",
    simulation:
      "eight servo joints with their speed and torque limits, rubber feet with friction; the crawl keeps three feet down, the trot moves diagonal pairs",
    boards: "U + PCA9685",
    parts: [
      "body-quadruped",
      "servo-sg90",
      "leg-segment",
      "leg-tip",
      "driver-pca9685",
      "board-uno",
      "battery-lipo-2s-1000",
    ],
    starter: "Walk 1 m straight with a crawl gait",
    example: "robot-quadruped",
    courses: ["legged-robots"],
  },
  {
    id: "L4",
    slug: "robot-dog",
    name: "Quadruped, 12 servos (robot dog)",
    group: "L",
    wave: "E",
    summary:
      "A quadruped with three joints per leg and an IMU, so it can place each foot anywhere using inverse kinematics and hold its heading with the gyro.",
    mechanism:
      "4 legs × 3 joints (abduction, hip, knee) on MG996R servos, a PCA9685 and an MPU6050",
    simulation:
      "twelve servo joints, the MPU6050 reads the body's real rotation; the sketch trots and steers with the gyro",
    boards: "M + PCA9685",
    parts: [
      "body-quadruped",
      "servo-mg996r",
      "leg-segment",
      "leg-tip",
      "driver-pca9685",
      "board-mega",
      "battery-lipo-2s-1000",
    ],
    starter: "Trot straight, steering with the gyro",
    example: "robot-dog",
    courses: ["legged-robots"],
  },
  {
    id: "L5",
    slug: "hexapod",
    name: "Hexapod, 12 / 18 servos",
    group: "L",
    wave: "E",
    summary:
      "A six-legged walker that always keeps three feet on the ground (the tripod gait), so it is stable at every moment.",
    mechanism: "6 legs × 2 joints (coxa and femur), 12 SG90 servos on a PCA9685",
    simulation: "twelve servo joints; two tripods of feet take turns carrying the body",
    boards: "M + PCA9685",
    parts: [
      "body-hexapod",
      "servo-sg90",
      "link-50",
      "leg-segment",
      "leg-tip",
      "driver-pca9685",
      "board-mega",
      "battery-lipo-2s-1000",
    ],
    starter: "Walk 1 m straight with the tripod gait",
    example: "robot-hexapod",
    courses: ["legged-robots"],
  },
  {
    id: "L6",
    slug: "jansen-walker",
    name: "Theo Jansen walker",
    group: "L",
    wave: "E",
    summary:
      "Theo Jansen's linkage turns one motor's rotation into a smooth walking motion of eight legs. The legs need no code at all.",
    mechanism: "1 gear motor on an L298N turns a crank; eight 11-link Jansen legs",
    simulation:
      "closed kinematic chains: every pin is a Rapier joint, and three per leg close a loop; feet with friction push the body",
    boards: "U",
    parts: [
      "link-jansen",
      "motor-jga25",
      "driver-l298n",
      "leg-tip",
      "battery-18650-2s",
      "board-uno",
    ],
    starter: "Walk with one motor and a linkage",
    example: "robot-jansen",
    courses: ["legged-robots"],
  },
  {
    id: "R1",
    slug: "pan-tilt",
    name: "Pan-tilt",
    group: "R",
    wave: "B",
    summary: "Two servos aim a sensor or laser left-right and up-down, the simplest robot arm.",
    mechanism: "2 SG90 servos pan and tilt a laser module on a plastic pan-tilt kit",
    simulation:
      "2 servo-driven revolute joints; the laser marks the first surface its beam hits, so the dot draws on the wall",
    boards: "U",
    parts: ["plate-pan-tilt", "servo-sg90", "head-laser", "board-uno"],
    starter: "Draw a square with the laser dot on the wall",
    example: "robot-pan-tilt",
    courses: ["machines-plotter-cnc-printer"],
  },
  {
    id: "R2",
    slug: "two-dof-arm",
    name: "2–3 DOF arm",
    group: "R",
    wave: "C",
    summary:
      "A two or three joint arm. You learn to compute where the tip is (forward kinematics) and which angles reach a point (inverse kinematics).",
    mechanism: "an MG996R shoulder and an SG90 elbow in one vertical plane, a pointer at the tip",
    simulation:
      "two servo joints on rigid links; the tip goes where forward kinematics says, and inverse kinematics finds the angles for a point",
    boards: "U",
    parts: ["servo-mg996r", "servo-sg90", "link-120", "link-80", "board-uno"],
    starter: "Touch three points with the arm tip using inverse kinematics",
    example: "robot-arm-2dof",
    courses: ["robot-arms"],
  },
  {
    id: "R3",
    slug: "arm-with-gripper",
    name: "4–6 DOF arm with gripper",
    group: "R",
    wave: "C",
    summary:
      "A four to six joint arm with a gripper that picks up objects and places them elsewhere.",
    mechanism:
      "5 servos: base yaw, shoulder, elbow, wrist pitch and a parallel gripper whose jaws slide on a rack",
    simulation:
      "the jaws squeeze the cube with the servo's torque through the rack, and only friction between rubber pads and cube holds it up; the cube has mass and falls if the grip is too weak",
    boards: "U, M",
    parts: ["base-turntable", "servo-mg996r", "servo-sg90", "link-120", "gripper-jaw", "board-uno"],
    starter: "Pick a cube and place it in a box",
    example: "robot-arm",
    courses: ["robot-arms"],
  },
  {
    id: "R4",
    slug: "scara-arm",
    name: "SCARA",
    group: "R",
    wave: "D",
    summary:
      "A SCARA arm moves in a horizontal plane with two joints and lifts with a vertical axis, as in assembly lines.",
    mechanism:
      "2 MG996R servos turn the arm in the horizontal plane, a NEMA 17 on a T8 lead screw lowers the gripper, an SG90 turns it",
    simulation:
      "revolute joints for the arm and a stepper-driven prismatic joint for Z (0.04 mm per step); the gripper holds by friction",
    boards: "U",
    parts: [
      "servo-mg996r",
      "servo-sg90",
      "axis-leadscrew-100",
      "stepper-nema17",
      "gripper-jaw",
      "board-uno",
    ],
    starter: "Move a part from one tray to the other",
    example: "robot-scara",
    courses: ["robot-arms"],
  },
  {
    id: "R5",
    slug: "xy-plotter",
    name: "XY plotter",
    group: "R",
    wave: "B",
    summary: "Two stepper axes move a pen over paper and a servo lifts it: a drawing machine.",
    mechanism:
      "2 NEMA 17 steppers on A4988 drivers move GT2 belt axes (5 steps per mm), an SG90 lifts the pen",
    simulation:
      "2 stepper-driven prismatic joints and a servo pen lift; the pen inks the paper wherever its tip touches it, drawn as strokes on the paper",
    boards: "U",
    parts: [
      "axis-plotter-200",
      "axis-belt-300",
      "stepper-nema17",
      "servo-sg90",
      "head-pen",
      "board-uno",
    ],
    starter: "Draw a square, then a star",
    example: "robot-plotter",
    courses: ["machines-plotter-cnc-printer"],
  },
  {
    id: "R6",
    slug: "mini-cnc",
    name: "Mini CNC / laser engraver",
    group: "R",
    wave: "D",
    summary: "A three-axis machine that runs G-code to cut or engrave a workpiece.",
    mechanism:
      "3 NEMA 17 steppers on A4988s (belts for X and Y, a T8 lead screw for Z) and a spindle, running a G-code program",
    simulation:
      "three stepper-driven prismatic joints; the cutter marks a groove wherever the bit is below the workpiece's surface",
    boards: "U",
    parts: [
      "axis-belt-300",
      "axis-plotter-200",
      "axis-leadscrew-100",
      "stepper-nema17",
      "spindle-cnc",
      "board-uno",
    ],
    starter: "Engrave the letters IO from a G-code program",
    example: "robot-cnc",
    courses: ["machines-plotter-cnc-printer"],
  },
  {
    id: "R7",
    slug: "3d-printer",
    name: "3D printer (print head motion)",
    group: "R",
    wave: "E",
    summary: "The motion system of a 3D printer: the head lays down filament layer by layer.",
    mechanism: "X, Y and Z steppers and an extruder stepper on four A4988s",
    simulation:
      "the nozzle lays a bead wherever it is while the extruder turns forward, layer on layer as Z rises (drawn as filament, without its own collider)",
    boards: "U, M",
    parts: [
      "axis-belt-300",
      "axis-plotter-200",
      "stepper-nema17",
      "stepper-28byj48",
      "head-hotend",
      "board-uno",
    ],
    starter: "Print a 20 mm square tube, five layers high",
    example: "robot-printer",
    courses: ["machines-plotter-cnc-printer"],
  },
  {
    id: "R8",
    slug: "delta-robot",
    name: "Delta robot",
    group: "R",
    wave: "E",
    summary:
      "Three arms joined at one small platform give fast, precise parallel motion, as in pick-and-place machines.",
    mechanism:
      "3 MG996R servos swing three arms 120° apart; rods on ball joints carry an effector that keeps its orientation",
    simulation:
      "closed kinematic chains with ball joints, solved by Rapier's joint constraints; the effector cannot rotate, as the real parallelograms ensure",
    boards: "U",
    parts: ["servo-mg996r", "effector-delta", "board-uno"],
    starter: "Move the effector along a circle",
    example: "robot-delta",
    courses: [],
  },
  {
    id: "R9",
    slug: "sorting-conveyor",
    name: "Sorting conveyor",
    group: "R",
    wave: "C",
    summary:
      "A belt carries objects past a colour sensor; a servo pushes each one into the right bin.",
    mechanism:
      "a JGA25 gear motor on an L298N drives the belt, a TCS34725 colour sensor looks down at it, an SG90 rack slides a pusher across",
    simulation:
      "the belt surface moves at roller speed and carries blocks by friction, with the drag felt back by the motor; the colour sensor sees the block under it",
    boards: "U",
    parts: [
      "conveyor-500",
      "motor-jga25",
      "sensor-color",
      "servo-sg90",
      "pusher-servo",
      "board-uno",
    ],
    starter: "Push red blocks into the bin, let blue ones ride on",
    example: "robot-conveyor",
    courses: ["conveyor-and-sorting"],
  },
  {
    id: "R10",
    slug: "tracking-turret",
    name: "Target-tracking turret (soft balls)",
    group: "R",
    wave: "D",
    summary: "A pan-tilt launcher aims at a target and throws soft balls along ballistic paths.",
    mechanism: "2 MG996R servos pan and tilt a two-flywheel launcher; an SG90 feeds the balls",
    simulation:
      "the flywheels spin up with a time constant; each ball leaves at half the rim speed and flies under gravity and quadratic air drag",
    boards: "U",
    parts: ["servo-mg996r", "servo-sg90", "launcher-flywheel", "driver-l298n", "board-uno"],
    starter: "Hit a target 2 m away with a soft ball",
    example: "robot-turret",
    courses: [],
  },
  {
    id: "R11",
    slug: "cart-pendulum",
    name: "Inverted pendulum on a cart",
    group: "R",
    wave: "C",
    summary:
      "A cart on a rail keeps a free pendulum standing upright: the classic control textbook problem.",
    mechanism:
      "a four-wheel cart on one motor channel, a free rod on a pivot with a 2000-line encoder, and a wheel encoder for the cart's position",
    physics:
      "The rod is an inverted pendulum on a pivot. The cart can only push along the rail; accelerating the cart under the rod tips it back up. Two loops run together: a fast one on the rod angle from the pivot encoder, and a slow one on the cart position so it stays between the rail ends.",
    diagram: `title Pendulum and cart loops
row enc:"pivot encoder θ" -> pd:"angle PD" -> s:sum -> drv:"motor driver" -> cart:plant:"cart + rod"
row wenc:"wheel encoder x"@1 -> kx:"position PD"@2
edge kx -> s
back cart -> enc "rod angle"
back cart -> wenc "cart position"`,
    simulation:
      "the cart drives straight between two end walls (standing in for a rail's ends); the rod is a free revolute joint whose angle the pivot encoder counts",
    boards: "U",
    parts: [
      "cart-rail",
      "pendulum-rod",
      "motor-n20",
      "wheel-43",
      "sensor-encoder",
      "battery-18650-2s",
      "board-uno",
      "driver-tb6612",
    ],
    starter: "Hold the rod upright for 20 seconds with a PD loop",
    example: "robot-cartpole",
    courses: ["balance-control"],
  },
  {
    id: "R12",
    slug: "ball-on-plate",
    name: "Ball on plate",
    group: "R",
    wave: "D",
    summary: "Two servos tilt a plate to roll a ball to a target spot and hold it there.",
    mechanism:
      "2 MG996R servos tilt a 200 mm plate on a gimbal; a 4-wire resistive touch panel on the plate reads where the ball rests",
    simulation:
      "a heavy base with the plate on two servo-driven axes; the steel ball is a loose sphere that rolls on it, and the touch panel model reports its contact point",
    boards: "U",
    parts: ["plate-ball", "ball-steel-25", "servo-mg996r", "board-uno"],
    starter: "Roll the ball to the centre and hold it there",
    example: "robot-ball-plate",
    courses: ["balance-control"],
  },
  {
    id: "R13",
    slug: "cube-and-chess-robot",
    name: "Rubik's cube solver / chess robot",
    group: "R",
    wave: "F",
    summary:
      "A robot that solves a Rubik's cube or moves chess pieces: many small objects and a long plan.",
    mechanism: "the 5-servo arm with its gripper over a fixed board (no camera)",
    simulation:
      "the pieces are separate bodies with mass and friction; recognition is scripted, so the sketch holds the board's state and plans each pick and place",
    boards: "U, M",
    parts: ["servo-mg996r", "servo-sg90", "gripper-jaw", "board-uno"],
    starter: "Play e2-e4 on a fixed chessboard",
    example: "robot-chess",
    courses: ["robot-arms", "puzzle-and-game-robots"],
  },
  {
    id: "D1",
    slug: "gimbal-test-rig",
    name: "Single-axis test rig (gimbal rig)",
    group: "D",
    wave: "C",
    summary:
      "Two motors on a bar that pivots on one axis: the safe first step to drone flight control.",
    mechanism:
      'a 400 mm bar on a bearing 300 mm above a stand, a 1104 brushless motor with a 3" prop at each end on its own ESC, an MPU6050 at the pivot',
    physics:
      "One axis of a drone on a bearing. The two motors push up at the ends of the bar, and any thrust difference times the arm length is a torque that tips it. A PID on the bar angle sets that difference: a drone's attitude loop, alone and safe on a stand.",
    diagram: `title Single-axis rig
row want:io:"wanted angle" -> s:sum -> pid:"PID" -> mix:"base ± difference" -> esc:"2 ESCs + motors" -> bar:plant:"bar on bearing"
back bar -> s "MPU6050 angle"`,
    simulation:
      "a revolute joint with ±45° stops, per-rotor thrust k_T·ω² and drag torque k_Q·ω² with a 30 ms motor lag, a 5 g trim clip so the bar is never perfectly balanced",
    boards: "U, M, P",
    parts: [
      "rig-gimbal",
      "rig-gimbal-stand",
      "motor-1104",
      "prop-3020",
      "prop-3020-ccw",
      "esc-30a",
      "module-mpu6050",
      "battery-lipo-2s-1000",
      "board-nano",
    ],
    starter: "Hold the bar level with a PID loop",
    example: "drone-gimbal-rig",
    courses: ["balance-control", "drone-basics"],
  },
  {
    id: "D2",
    slug: "blimp",
    name: "Blimp",
    group: "D",
    wave: "C",
    summary: "A helium envelope almost as light as air, pushed slowly by small motors.",
    mechanism:
      "2 small brushless motors on a tube a servo tilts (up to climb, forward to fly), steered by running one faster",
    physics:
      "The helium weighs less than the air it pushes aside, so buoyancy carries almost all the weight (lift = (ρ_air − ρ_helium)·g·V). The motors only push it around, and slowly: drag on the big envelope grows with the square of speed, and the blimp takes a long time to speed up or stop. Cut thrust before the target.",
    diagram: `title Blimp control
row want:io:"height, heading" -> s:sum -> ctl:"PD controller" -> mix:"tilt servo + motor mix" -> mot:"2 motors" -> env:plant:"envelope"
back env -> s "altitude, compass"`,
    simulation:
      "the envelope model lifts (ρ_air − ρ_gas)·g·V at the bag's centre and damps turning with slender-body cross-flow drag; body drag sets the slow cruise; the low gondola makes it right itself",
    boards: "U, M, P",
    parts: [
      "envelope-blimp",
      "motor-1104",
      "prop-3020",
      "prop-3020-ccw",
      "servo-sg90",
      "module-mpu6050",
      "sensor-compass",
      "sensor-tof",
      "battery-lipo-1s-500",
      "board-nano",
    ],
    starter: "Hold 1.5 m and fly a square lap of the hall on the compass",
    example: "drone-blimp",
    courses: ["drones-first-flights"],
  },
  {
    id: "D3",
    slug: "quadcopter",
    name: "Quadcopter, X / + frame",
    group: "D",
    wave: "D",
    summary:
      "Four motors and propellers in an X or + frame. It tilts by speeding up some rotors and slowing others.",
    mechanism: "4 motors + ESCs, MPU6050",
    physics:
      "Each propeller pushes air down and gets thrust k_T·ω². When the four thrusts add up to the weight, it hovers. To tilt forward, the back pair spins up and the front pair slows. To yaw, the clockwise pair spins up against the counter-clockwise pair, because each prop's drag twists the frame the other way. A fast rate loop on the gyro, inside an angle loop, keeps the frame level hundreds of times a second.",
    diagram: `title Cascaded angle and rate control
row want:io:"stick angle" -> s1:sum -> ka:"angle P" -> s2:sum -> kr:"rate PID" -> mix:"X mixer" -> esc:"4 ESCs + motors" -> quad:plant:"frame"
back quad -> s2 "gyro rate"
back quad -> s1 "angle (filter)"`,
    simulation:
      "per-rotor thrust k_T·ω² with advance ratio and ground effect, yaw torque k_Q·ω², 50 ms motor lag, rotor drag, battery sag under load; the starter is a 450 X quad on a Nano",
    boards: "U, M, P",
    parts: [
      "frame-quad-450",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "battery-lipo-3s-2200",
      "board-nano",
      "frame-quad-x-250",
      "motor-2205",
      "prop-5045",
    ],
    starter: "Take off, hover at 1 m and land",
    example: "drone-quad-hover",
    courses: ["drone-basics", "multirotor-flight-control"],
  },
  {
    id: "D4",
    slug: "position-hold-quadcopter",
    name: "Quadcopter with altitude and position hold",
    group: "D",
    wave: "D",
    summary:
      "A quadcopter with a barometer, a downward rangefinder and GPS so it can hold its height and position by itself.",
    mechanism: "D3 + BMP280 + downward VL53L0X + GPS",
    physics:
      "Altitude and position hold wrap more loops around the quadcopter's attitude loop. The height from the ToF sensor feeds a throttle loop. The GPS position feeds a loop that asks for a tilt, because tilting is the only way a quad moves sideways. Each outer loop runs slower than the one inside it.",
    diagram: `title Position hold around the attitude loop
row want:io:"hold point" -> s:sum -> pos:"position PID → tilt" -> att:"attitude loop" -> mix:"mixer + ESCs" -> quad:plant:"quad"
back quad -> s "GPS, ToF height"`,
    simulation:
      "ground effect near the floor, steady wind with seeded gusts, body drag; altitude from the laser or the barometer fused with the accelerometer, position from GPS fused with the tilt",
    boards: "U, M, P",
    parts: [
      "frame-quad-450",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "module-bmp280",
      "sensor-gps",
      "sensor-compass",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Fly GPS waypoints through three gates and land on the pad",
    example: "drone-quad-gates",
    courses: ["multirotor-flight-control"],
  },
  {
    id: "D5",
    slug: "tricopter",
    name: "Tricopter",
    group: "D",
    wave: "E",
    summary: "Three rotors; a servo tilts the tail motor so the thrust can turn the drone.",
    mechanism: "3 motors + servo tilting the tail motor",
    physics:
      "Three rotors lift, but three props cannot cancel each other's twist. The tail motor sits on a servo: tilting it points part of its thrust sideways, which yaws the frame and cancels that twist. Roll and pitch come from the three motor speeds, as on a quad.",
    diagram: `title Tricopter mixing
row imu:"MPU6050" -> pid:"roll, pitch, yaw PID" -> mix:"tri mixer" -> mot:"3 ESCs + motors" -> frame:plant:"frame"
row servo:"tail tilt servo"@3
edge mix -> servo "yaw"
edge servo -> frame
back frame -> imu "attitude"`,
    simulation:
      "the quad's rotor model on three rotors; the tail rotor sits on a servo joint, so tilting it points part of its thrust sideways, which yaws the frame and cancels the three props' unbalanced twist",
    boards: "U, M, P",
    parts: [
      "frame-tri",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "servo-mg90s",
      "module-mpu6050",
      "sensor-tof",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Hover at 1 m and turn 90° with the tail servo",
    example: "drone-tricopter",
    courses: ["multirotor-flight-control", "aircraft-and-helicopters"],
  },
  {
    id: "D6",
    slug: "hexacopter",
    name: "Hexacopter / octocopter",
    group: "D",
    wave: "E",
    summary: "Six or eight rotors: more lift, and it can still land if one motor fails.",
    mechanism: "6–8 motors",
    physics:
      "Six or eight rotors share the weight, so each works less hard and the frame can lose one. When a motor stops, the controller sees the tilt it causes, cuts the opposite motor too so the thrust stays balanced, and the four that are left carry it down.",
    diagram: `title Hexacopter with motor-out
row imu:"MPU6050" -> pid:"attitude PID" -> mix:"hex mixer" -> mot:"6 ESCs + motors" -> frame:plant:"frame"
back frame -> imu "attitude"
note mix "a failed motor and its opposite are cut"`,
    simulation:
      "six rotors with the quad's rotor model, a scripted failure that stops one motor in flight; the controller finds it from the tilt, cuts it and its opposite, and lands on four",
    boards: "U, M, P",
    parts: [
      "frame-hexa-550",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "battery-lipo-4s-1500",
      "board-nano",
      "frame-octo-650",
    ],
    starter: "Land safely after a motor fails",
    example: "drone-hexa-failure",
    courses: ["multirotor-flight-control", "aircraft-and-helicopters"],
  },
  {
    id: "D7",
    slug: "coaxial-drone",
    name: "Coaxial",
    group: "D",
    wave: "E",
    summary: "Two counter-rotating propellers on one axis; tilt servos steer it.",
    mechanism:
      "2 counter-rotating propellers; the lower motor hangs on a two-servo gimbal (thrust vectoring)",
    physics:
      "Two props on one axis spin opposite ways, so their drag torques cancel at the right speed ratio, and a speed difference yaws the body. The lower motor hangs on a two-servo gimbal: tilting it points the thrust away from the centre of mass, which leans the body.",
    diagram: `title Coaxial control
row imu:"MPU6050" -> pid:"attitude PID" -> mix:"speed difference + gimbal" -> act:"2 motors + 2 servos" -> body:plant:"body"
back body -> imu "attitude"`,
    simulation:
      "two coaxial rotors whose drag torques must balance to stop the body spinning (the speed difference yaws it); tilting the lower rotor off the centre of mass leans the body",
    boards: "U, M, P",
    parts: [
      "frame-coax",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "servo-mg90s",
      "module-mpu6050",
      "sensor-tof",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Hover with no yaw drift, then turn 90°",
    example: "drone-coaxial",
    courses: ["multirotor-flight-control", "aircraft-and-helicopters"],
  },
  {
    id: "D8",
    slug: "helicopter",
    name: "Single-rotor helicopter",
    group: "D",
    wave: "E",
    summary:
      "One main rotor for lift and a tail rotor against the spin; collective and cyclic pitch control it.",
    mechanism: "main rotor + tail rotor + servos",
    physics:
      "The main rotor makes lift from the blades' pitch (collective) and tilts its disc with cyclic pitch to move. Its drag twists the body the other way, and the tail rotor pushes sideways to stop the spin. A gyro loop on the tail holds the heading.",
    diagram: `title Helicopter control
row imu:"MPU6050" -> pid:"attitude + heading PID" -> mix:"swash mixer" -> serv:"swash servos + tail" -> heli:plant:"rotor disc + body"
back heli -> imu "attitude, yaw rate"`,
    simulation:
      "blade element momentum theory for the main and tail rotors (thrust from collective, head speed and inflow, lower in a climb, higher in forward flight), a disc that follows the cyclic with the flapping time constant, hub springs, and the main rotor's torque twisting the body against the tail rotor's push",
    boards: "U, M, P",
    parts: [
      "fuselage-heli-450",
      "landing-skids-450",
      "motor-heli-450",
      "rotor-head-450",
      "rotor-tail-450",
      "servo-sg90",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Spool up, hover at 1 m holding the heading with the tail rotor, and land",
    example: "aircraft-helicopter",
    courses: ["aircraft-and-helicopters"],
  },
  {
    id: "D9",
    slug: "fixed-wing-plane",
    name: "Fixed-wing aircraft",
    group: "D",
    wave: "E",
    summary:
      "An aeroplane: the wing makes lift as it moves, and servos move the aileron, elevator and rudder.",
    mechanism: "1 motor + aileron, elevator, rudder servos",
    physics:
      "A wing makes lift as air flows past it at an angle: lift = ½·ρ·v²·S·C_L, so it only flies above a minimum speed and stalls past about 15°. The ailerons roll it, the elevator pitches it and the rudder yaws it, by changing the airflow at the wing tips and the tail. The motor only pushes it forward.",
    diagram: `title Fixed-wing control
row imu:"IMU + airspeed" -> pid:"roll, pitch, yaw loops" -> serv:"surface servos" -> surf:"aileron, elevator, rudder" -> plane:plant:"airframe in airflow"
row thr:io:"throttle"@2 -> mot:"motor + prop"@3
edge mot -> plane "thrust"
back plane -> imu "attitude, speed"`,
    simulation:
      "every wing cut into strips, each with its own angle of attack from its own airflow: lifting-line lift slope, induced and profile drag, a stall past 15° that blends to a flat plate, flap effectiveness from thin-airfoil theory for the ailerons, elevator and rudder; wheels on free axles for the take-off roll and landing",
    boards: "U, M, P",
    parts: [
      "fuselage-plane",
      "wing-1000",
      "tail-h-stab",
      "tail-v-fin",
      "surface-aileron",
      "surface-elevator",
      "surface-rudder",
      "gear-plane-main",
      "gear-plane-nose",
      "wheel-plane-55",
      "motor-2212",
      "esc-30a",
      "servo-sg90",
      "module-mpu6050",
      "module-bmp280",
      "sensor-gps",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Take off, fly the airfield circuit on GPS and land in the zone",
    example: "aircraft-trainer",
    courses: ["aircraft-and-helicopters"],
  },
  {
    id: "D10",
    slug: "flying-wing",
    name: "Flying wing",
    group: "D",
    wave: "E",
    summary: "A tailless wing steered by two elevons that mix pitch and roll.",
    mechanism: "1 motor + 2 elevon servos",
    physics:
      "With no tail, the wing itself must be stable: the sweep and the twisted-down tips behind the centre of mass act like a tail. Two elevons do both jobs. Moving together they pitch it, moving opposite ways they roll it, so each servo gets pitch + roll or pitch − roll.",
    diagram: `title Elevon mixing
row imu:"IMU" -> pid:"pitch, roll loops" -> mix:"elevon mixer (p ± r)" -> serv:"2 elevon servos" -> wing:plant:"wing"
back wing -> imu "attitude"`,
    simulation:
      "the D9 wing model on a swept tailless wing: the washed-out tips behind the centre of mass keep it stable, and two elevons each take the sum of the pitch and roll commands; hand-launched at 10 m/s",
    boards: "U, M, P",
    parts: [
      "wing-flying-800",
      "surface-elevon",
      "skid-flying-wing",
      "motor-2212",
      "prop-9060",
      "esc-30a",
      "servo-sg90",
      "module-mpu6050",
      "module-bmp280",
      "sensor-gps",
      "battery-lipo-3s-1300",
      "board-nano",
    ],
    starter: "Hand-launch, climb to 10 m and circle on elevon mixing",
    example: "aircraft-flying-wing",
    courses: ["aircraft-and-helicopters"],
  },
  {
    id: "D11",
    slug: "hybrid-vtol",
    name: "Hybrid VTOL",
    group: "D",
    wave: "F",
    summary:
      "Takes off like a quadcopter, then a pusher motor and wing take over for fast forward flight.",
    mechanism: "quad + forward pusher motor + wing",
    physics:
      "Two aircraft in one. It hovers as a quad, then a pusher speeds it up. As the airspeed grows the wing lifts more (lift grows with v²) and the quad's share of the weight falls, until the lift motors stop. The transition is the hard part: the controller blends the two.",
    diagram: `title Hover to wing-borne flight
row imu:"IMU + airspeed" -> blend:"transition blend" -> quad:"quad mixer + lift motors" -> vtol:plant:"airframe"
row plane:"wing loops + pusher"@2
edge blend -> plane
edge plane -> vtol
back vtol -> imu "attitude, airspeed"`,
    simulation:
      "the D3 rotor model on four lift motors and a pusher, the D9 wing model on the wing and tail: the quad hovers, the pusher accelerates it, the quad's share of the weight falls as the airspeed builds and the lift motors stop once the wing carries it",
    boards: "U, M, P",
    parts: [
      "wing-vtol-1200",
      "fuselage-plane",
      "tail-vtol",
      "surface-aileron",
      "surface-elevator",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "prop-9060",
      "esc-30a",
      "servo-sg90",
      "module-mpu6050",
      "module-bmp280",
      "sensor-gps",
      "battery-lipo-4s-1500",
      "board-nano",
    ],
    starter: "Take off vertically to 8 m and transition to wing flight",
    example: "aircraft-vtol",
    courses: ["aircraft-and-helicopters"],
  },
  {
    id: "D12",
    slug: "delivery-drone",
    name: "Delivery drone",
    group: "D",
    wave: "E",
    summary: "A position-hold drone with a servo that drops a parcel on a target.",
    mechanism: "D4 + payload release servo",
    physics:
      "A position-hold quad carrying a parcel. The parcel adds weight, so the hover throttle rises; when the hook servo opens, the weight is gone at once and the height loop must catch the jump. The parcel falls with the drone's speed, so release it over the target, not after it.",
    diagram: `title Drop on target
row gps:"GPS + ToF" -> nav:"position hold" -> att:"attitude + mixer" -> quad:plant:"quad + parcel"
row hook:"hook servo"@2
edge nav -> hook "over target"
edge hook -> quad "release"
back quad -> gps "position"`,
    simulation:
      "the 100 g parcel is its own body on a fixed joint that is removed when the hook servo's pulse passes 1900 µs; it then falls with the drone's speed",
    boards: "U, M, P",
    parts: [
      "frame-quad-450",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "sensor-gps",
      "release-payload",
      "payload-parcel",
      "servo-sg90",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Drop the parcel inside the target circle",
    example: "drone-delivery",
    courses: ["multirotor-flight-control"],
  },
  {
    id: "D13",
    slug: "drone-swarm",
    name: "Drone swarm",
    group: "D",
    wave: "F",
    summary: "Several quadcopters that fly in formation and avoid each other, talking over MQTT.",
    mechanism: "several D3 + MQTT",
    physics:
      "Each drone is a position-hold quad. A follower aims at the leader's position plus its own offset, and adds the leader's velocity as feedforward so it keeps up without lag. MQTT carries the positions, so network delay is part of the loop.",
    diagram: `title Formation follower
row lead:io:"leader pose (MQTT)" -> s:sum -> pos:"position PID + feedforward" -> att:"attitude + mixer" -> quad:plant:"follower quad"
back quad -> s "own GPS"`,
    simulation:
      "three 450 quads in one physics world, one Nano each, GPS and ToF altitude; drone 0 flies two waypoints and shares its position and velocity over MQTT",
    algorithm:
      "each follower holds an offset from drone 0 with a position loop plus the leader's velocity as feedforward; the grader checks the formation and the spacing",
    boards: "U",
    parts: [
      "frame-quad-450",
      "landing-skids-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "esc-30a",
      "module-mpu6050",
      "sensor-tof",
      "sensor-gps",
      "battery-lipo-3s-2200",
      "board-nano",
    ],
    starter: "Fly three drones in a triangle",
    example: "drone-swarm",
    courses: ["multi-robot-systems"],
  },
  {
    id: "S1",
    slug: "twin-propeller-boat",
    name: "Twin-propeller surface boat",
    group: "S",
    wave: "D",
    summary:
      "A boat with two propellers that steers by running them at different speeds, like a 2WD car on water.",
    mechanism: "2 differential motors",
    simulation: "buoyancy from sample points on the hull below the waterline, water drag",
    boards: "U",
    parts: ["hull-catamaran-600", "thruster-mini", "battery-18650-2s", "board-uno"],
    starter: "Cross the lake in a straight line",
    example: "robot-twin-boat",
    courses: ["boats-and-sailing"],
  },
  {
    id: "S2",
    slug: "rudder-boat",
    name: "Rudder-steered boat",
    group: "S",
    wave: "D",
    summary:
      "A boat with one propeller and a rudder; the rudder only steers while water flows past it.",
    mechanism: "1 motor + rudder servo",
    simulation: "like S1, the rudder makes a side force that grows with speed",
    boards: "U",
    parts: ["hull-mono-500", "thruster-mini", "rudder-boat", "servo-sg90", "board-uno"],
    starter: "Turn around a buoy",
    example: "robot-rudder-boat",
    courses: ["boats-and-sailing"],
  },
  {
    id: "S3",
    slug: "gps-boat",
    name: "GPS autonomous boat",
    group: "S",
    wave: "D",
    summary: "An autonomous boat that follows GPS waypoints on a lake with a current.",
    mechanism: "S1 + GPS + compass",
    simulation: "lake sandbox with a current",
    boards: "U, E",
    parts: ["hull-catamaran-600", "thruster-mini", "sensor-gps", "sensor-compass", "board-uno"],
    starter: "Visit three buoys against the current",
    example: "robot-gps-boat",
    courses: ["boats-and-sailing", "outdoor-autonomous-vehicles"],
  },
  {
    id: "S4",
    slug: "sailboat",
    name: "Sailboat",
    group: "S",
    wave: "E",
    summary:
      "A sailboat trims its sail and steers with a rudder; it can even sail towards the wind by zig-zagging.",
    mechanism: "sail servo + rudder servo + wind sensor",
    simulation: "sail force from the apparent wind angle, sailing-upwind lesson",
    boards: "U",
    parts: [
      "hull-sail-650",
      "sail-rig",
      "keel-bulb",
      "servo-sail-winch",
      "rudder-boat",
      "sensor-wind",
      "board-uno",
    ],
    starter: "Sail upwind to a buoy",
    example: "robot-sailboat",
    courses: ["boats-and-sailing"],
  },
  {
    id: "S5",
    slug: "underwater-rov",
    name: "Underwater ROV",
    group: "S",
    wave: "E",
    summary: "A remotely operated vehicle with thrusters in several directions and a depth sensor.",
    mechanism: "4–6 thrusters + MS5837 depth sensor",
    simulation: "neutral buoyancy, 3-axis drag, water gets darker with depth",
    // The starter runs on an Uno: the sandbox and grader run AVR, and it needs two ESC pins and I2C.
    boards: "U, M, P",
    parts: ["hull-rov", "thruster-t200", "ballast-200", "float-foam", "sensor-depth", "board-uno"],
    starter: "Hold a depth of 1 m",
    example: "robot-rov",
    courses: ["underwater-robots"],
  },
  {
    id: "S6",
    slug: "robot-fish",
    name: "Robot fish",
    group: "S",
    wave: "E",
    summary: "A fish body that swims by flapping its tail with a servo.",
    mechanism: "1–2 tail-flapping servos",
    simulation: "mean thrust from flap amplitude and frequency (simplified model)",
    boards: "U",
    parts: ["body-fish", "fin-tail", "servo-sg90", "board-uno"],
    starter: "Swim across the tank",
    example: "robot-fish",
    courses: ["underwater-robots"],
  },
  {
    id: "X1",
    slug: "wall-climber",
    name: "Wall climber",
    group: "X",
    wave: "F",
    summary: "A 2WD robot that sticks to a wall with a suction fan and drives up it.",
    mechanism: "2WD + ducted suction fan (ESC)",
    simulation:
      "`suction` pushes the body onto the wall with the fan's pressure × the skirt's area, less as the seal lifts off; the wheels' friction holds the robot up, and it slides down when the suction is too weak",
    boards: "U",
    parts: [
      "chassis-2wd",
      "skirt-suction",
      "fan-ducted-64",
      "motor-jga25",
      "sensor-tof",
      "board-uno",
    ],
    starter: "Climb 1 m up the wall",
    example: "robot-wall-climber",
    courses: ["special-robots"],
  },
  {
    id: "X2",
    slug: "cable-climber",
    name: "Cable climber",
    group: "X",
    wave: "F",
    summary: "Two motorised wheels clamp a vertical cable and drive the robot up it.",
    mechanism: "2 motorised friction wheels clamped on a cable",
    simulation:
      "the robot slides on the cable; the `cable` model turns the motors' torque into lift through the wheels' grip, n·μ·N from the clamp springs, and the wheels slip when the load needs more",
    boards: "U",
    parts: ["clamp-cable", "motor-n20", "board-uno"],
    starter: "Climb the cable and stop at the top",
    example: "robot-cable-climber",
    courses: ["special-robots"],
  },
  {
    id: "X3",
    slug: "sphere-robot",
    name: "Sphere robot (Sphero style)",
    group: "X",
    wave: "F",
    summary: "A rolling ball with a drive inside: moving the inner weight makes the shell roll.",
    mechanism: "internal 2WD or pendulum drive inside a shell + MPU6050",
    simulation:
      "the shell rolls on the floor; the motor turns the pendulum against the shell, its weight shifts ahead of the contact point and the reaction torque rolls the shell",
    boards: "U",
    parts: ["shell-sphere", "pendulum-sphere-drive", "motor-n20", "board-uno"],
    starter: "Roll 1.8 m to a target spot and stop there",
    example: "robot-sphere",
    courses: ["special-robots"],
  },
  {
    id: "X4",
    slug: "snake-robot",
    name: "Snake robot",
    group: "X",
    wave: "F",
    summary: "A chain of servo segments that slithers forward with a serpentine wave.",
    mechanism: "6–12 servo segments via PCA9685",
    simulation:
      "each segment's skids have `anisotropicFriction`: low along the body, high sideways, so a travelling wave of servo bends pushes the snake forward",
    boards: "U + PCA9685",
    parts: ["segment-snake", "servo-sg90", "driver-pca9685", "board-uno"],
    starter: "Slither 1 m forward",
    example: "robot-snake",
    courses: ["special-robots"],
  },
  {
    id: "X5",
    slug: "exoskeleton-arm",
    name: "Exoskeleton arm assist",
    group: "X",
    wave: "F",
    summary:
      "An elbow exoskeleton that adds torque when the wearer's muscle signal says they are lifting.",
    mechanism: "elbow servo + load cell / FSR + EMG sensor",
    simulation:
      "the `humanArm` model: the forearm and a 2 kg dumbbell on an elbow hinge, a scripted biceps whose torque cannot hold the load level alone, and its activation on the EMG sensor; the servo adds its torque",
    boards: "U",
    parts: ["arm-forearm", "cuff-exo", "servo-ds3218", "sensor-emg", "board-uno"],
    starter: "Help lift a 2 kg load",
    example: "robot-exoskeleton",
    courses: ["special-robots"],
  },
  {
    id: "X6",
    slug: "prosthetic-hand",
    name: "EMG prosthetic hand",
    group: "X",
    wave: "F",
    summary: "A hand whose five servo fingers close when a muscle (EMG) signal rises.",
    mechanism: "5 finger servos + EMG sensor",
    simulation:
      "a scripted forearm muscle drives the EMG envelope; five servo fingers close on a loose ball by contact, and the FSR reads the contact force on the index fingertip",
    boards: "U, M",
    parts: ["palm-hand", "finger-segment", "servo-sg90", "sensor-emg", "sensor-fsr", "board-uno"],
    starter: "Grip a ball without crushing it",
    example: "robot-prosthetic-hand",
    courses: ["special-robots"],
  },
];

/** A learner's level from the plan's wave: B is where the first lessons are, F the last. */
export function robotLevel(wave: string): RobotLevel {
  const first = wave.trim()[0] ?? "F";
  return first <= "B" ? "beginner" : first <= "D" ? "intermediate" : "advanced";
}

export const robotTypeBySlug = (slug: string) => ROBOT_TYPES.find((r) => r.slug === slug);
export const robotTypeById = (id: string) => ROBOT_TYPES.find((r) => r.id === id);
