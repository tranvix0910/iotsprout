import { twoWheelCar } from "./samples";
import { ROBOT_SPEC_VERSION, type RobotSpecInput, type SensorMount } from "./spec";

/*
 * Robots of the advanced lessons (T15.28, T15.29): the W1 car with a 360° lidar on a plate
 * on top (A8), and with a camera on a tilt mount looking down the road ahead (A9, A12). The
 * wheels listen to the L298N's channels A (left) and B (right), as in every 2WD sample.
 */

type Body = RobotSpecInput["bodies"][number];
type Sensor = Partial<SensorMount> & Pick<SensorMount, "part" | "kind">;

function car(name: string, extra: NonNullable<Body["parts"]>, sensors: Sensor[]): RobotSpecInput {
  const c = twoWheelCar();
  return {
    ...c,
    version: ROBOT_SPEC_VERSION,
    name,
    bodies: c.bodies.map((b) =>
      b.id === "chassis" ? { ...b, parts: [...(b.parts ?? []), ...extra] } : b,
    ),
    joints: c.joints?.map((j) => ({
      ...j,
      drive: { ...j.drive, input: j.id === "left" ? "l298n1:A" : "l298n1:B" },
    })),
    sensors: sensors as SensorMount[],
  };
}

/**
 * A8: W1 with an RPLIDAR A1 ("lidar1" on the canvas) on two standoffs above the board, its
 * scan plane 6 cm above the floor, so it sees walls and furniture but not the floor, and an
 * optical encoder on each wheel ("encL", "encR") for odometry between scans.
 */
export function lidarCar(): RobotSpecInput {
  return car(
    "2WD car with a 360° lidar",
    [
      { id: "post1", part: "mount-standoff", at: [0.02, 0.012, -0.03] },
      { id: "post2", part: "mount-standoff", at: [0.02, 0.012, 0.03] },
      { id: "lidar", part: "sensor-lidar-360", at: [0.02, 0.045, 0], link: { sensor: "lidar1" } },
      { id: "encLMount", part: "sensor-encoder", at: [0.0515, -0.0128, -0.058] },
      { id: "encRMount", part: "sensor-encoder", at: [0.0515, -0.0128, 0.058] },
    ],
    [
      { part: "lidar1", kind: "lidar", position: [0.02, 0.06, 0], noise: 0 },
      { part: "encL", kind: "encoder", wheel: "left" },
      { part: "encR", kind: "encoder", wheel: "right" },
    ],
  );
}

/**
 * A9, A12: W1 with a camera ("cam1") on a mast at the nose, 12 cm up and pitched 30° down,
 * with a wide-angle lens (90° × 60°): the 32 × 24 picture covers the floor from 7 cm ahead of
 * the lens to the horizon, and both lines of a 30 cm lane from about 15 cm ahead.
 */
export const CAMERA_MOUNT = {
  position: [0.09, 0.12, 0] as [number, number, number],
  pitch: -30,
  fov: [90, 60] as [number, number],
  resolution: [32, 24] as [number, number],
  periodMs: 100,
};

export function cameraCar(): RobotSpecInput {
  return car(
    "2WD car with a camera",
    [
      { id: "mast", part: "mount-camera-tilt", at: [0.09, 0.012, 0] },
      { id: "camera", part: "sensor-camera", at: [0.09, 0.12, 0], rot: [0, 0, CAMERA_MOUNT.pitch] },
    ],
    [{ part: "cam1", kind: "camera", ...CAMERA_MOUNT }],
  );
}

/** A13 crossroads: the plain W1 car on the L298N, no sensors (the cars talk over MQTT). */
export const crossroadsCar = (): RobotSpecInput => car("Crossroads car", [], []);
