import type { SensorMount } from "@iotsprout/robot";
import { rotate, type V3 } from "../math";
import { RAPIER } from "../rapier";
import type { World, WorldPlugin } from "../world";
import { floorColorAt } from "../worldSpec";
import { mountPose } from "./bridge";
import { mountQuat, reflectance } from "./physics";

/*
 * The virtual camera (T15.29, plan section 5.5). Every `periodMs` it takes a small greyscale
 * picture from a camera mount of the RobotSpec by casting one ray per pixel into the physics
 * world: a ray that hits the floor sees the floor's colour there (its lines included), one that
 * hits a wall, box or other robot sees that collider's colour, and one that hits nothing sees
 * the sky. Each pixel is the colour's relative luminance, 0 black to 255 white.
 *
 * Images cannot reach an Uno through a pin, so they travel over MQTT (the IoTSproutMQTT network
 * module), where an Uno sketch or a program outside the simulator can read them:
 *   - `camera/<part>`: the frame in chunks a sketch can receive (IoTSproutMQTT keeps 128 bytes
 *     of a message): byte 0 the first row in the chunk, byte 1 the frame number (mod 256), then
 *     whole rows of `width` pixels, left to right, top row first.
 *   - `camera/<part>/frame`: the whole frame in one message (width × height bytes), for
 *     programs outside the firmware (behaviour cloning, A12).
 * Robots after the first in a several-robot sandbox publish under `r<n>/`.
 *
 * Known limits: no lighting, shading, shadows, lens distortion, blur, exposure or noise (a
 * pixel is the flat colour of what its centre ray hits); one ray per pixel, so lines thinner
 * than a pixel's footprint can be missed; the robot never sees itself; the picture is taken in
 * one instant (no rolling shutter); the frame rate is fixed by `periodMs`, not by the time the
 * firmware needs to read it; frames sent while a sketch is busy queue in the network module's
 * 32-message inbox and the newest are dropped when it is full.
 */

export const CAMERA_DEFAULTS = {
  resolution: [32, 24] as [number, number],
  fov: [60, 45] as [number, number],
  periodMs: 100,
};
/** What a ray that hits nothing sees: a pale sky. */
export const SKY = 200;
/** IoTSproutMQTT's receive buffer (topic, a zero byte and the payload). */
const MAX_MESSAGE = 128;

export type Publish = (topic: string, payload: Uint8Array) => void;

/** Image size, field of view and period of a camera mount, with the defaults filled in. */
export function cameraOf(spec: SensorMount) {
  return {
    resolution: spec.resolution ?? CAMERA_DEFAULTS.resolution,
    fov: spec.fov ?? CAMERA_DEFAULTS.fov,
    periodMs: spec.periodMs ?? CAMERA_DEFAULTS.periodMs,
  };
}

/** Grey level (0–255) of a "#rrggbb" colour. */
const grey = (hex: string) => Math.round(255 * Math.min(1, Math.max(0, reflectance(hex))));

/**
 * Renders one picture from camera mount `spec` on robot `w`: width × height bytes, row by row
 * from the top, each row from the left.
 */
export function renderCamera(w: World, spec: SensorMount): Uint8Array {
  const { resolution, fov } = cameraOf(spec);
  const [cols, rows] = resolution;
  const { at, q } = mountPose(w, spec, mountQuat(spec.yaw, spec.pitch));
  const own = new Set(w.robotBodies.map((b) => b.handle));
  const th = Math.tan(((fov[0] / 2) * Math.PI) / 180);
  const tv = Math.tan(((fov[1] / 2) * Math.PI) / 180);
  const img = new Uint8Array(cols * rows);
  const floorGrey = new Map<string, number>();
  const filter = (c: { parent(): { handle: number } | null }) => {
    const b = c.parent();
    return !(b && own.has(b.handle));
  };
  for (let r = 0; r < rows; r++) {
    // A pinhole camera: pixel centres on a plane 1 unit ahead, up +y, the camera's left −z.
    const up = (1 - (2 * (r + 0.5)) / rows) * tv;
    for (let c = 0; c < cols; c++) {
      const left = (1 - (2 * (c + 0.5)) / cols) * th;
      const n = Math.hypot(1, up, left);
      const dir: V3 = rotate(q, { x: 1 / n, y: up / n, z: -left / n });
      const hit = w.physics.castRay(
        new RAPIER.Ray(at, dir),
        20,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        filter,
      );
      let v = SKY;
      if (hit) {
        const handle = hit.collider.handle;
        if (handle === w.floorCollider.handle) {
          const t = hit.timeOfImpact;
          const color = floorColorAt(w.spec, at.x + dir.x * t, at.z + dir.z * t);
          v = floorGrey.get(color) ?? grey(color);
          floorGrey.set(color, v);
        } else v = grey(w.colors.get(handle) ?? "#808080");
      }
      img[r * cols + c] = v;
    }
  }
  return img;
}

/** The MQTT messages of one frame (see the header): chunks for sketches, then the whole frame. */
export function frameMessages(
  topic: string,
  img: Uint8Array,
  cols: number,
  frame: number,
): { topic: string; payload: Uint8Array }[] {
  const rows = img.length / cols;
  const per = Math.max(1, Math.floor((MAX_MESSAGE - topic.length - 1 - 2) / cols));
  const out: { topic: string; payload: Uint8Array }[] = [];
  for (let r = 0; r < rows; r += per) {
    const n = Math.min(per, rows - r);
    const payload = new Uint8Array(2 + n * cols);
    payload[0] = r;
    payload[1] = frame & 0xff;
    payload.set(img.subarray(r * cols, (r + n) * cols), 2);
    out.push({ topic, payload });
  }
  out.push({ topic: `${topic}/frame`, payload: img.slice() });
  return out;
}

/**
 * The camera plugin: renders every camera mount of the robot every `periodMs` (the first frame
 * at `periodMs`) and publishes the frames. `onFrame` sees each frame too (for tests and the
 * page's camera view).
 */
export function cameraPlugin(
  publish: Publish | undefined,
  onFrame?: (part: string, img: Uint8Array, frame: number) => void,
): WorldPlugin {
  let cams: { spec: SensorMount; periodMs: number; cols: number; frame: number }[] = [];
  return {
    name: "camera",
    setup(w) {
      if (!publish && !onFrame) return;
      cams = w.robotSpec.sensors
        .filter((s) => s.kind === "camera")
        .map((spec) => {
          const c = cameraOf(spec);
          return { spec, periodMs: c.periodMs, cols: c.resolution[0], frame: 0 };
        });
    },
    afterStep(w) {
      for (const cam of cams) {
        if (w.steps % cam.periodMs !== 0) continue;
        const img = renderCamera(w, cam.spec);
        const frame = cam.frame++;
        onFrame?.(cam.spec.part, img, frame);
        if (!publish) continue;
        const topic = `${w.index ? `r${w.index}/` : ""}camera/${cam.spec.part}`;
        for (const m of frameMessages(topic, img, cam.cols, frame)) publish(m.topic, m.payload);
      }
    },
  };
}
