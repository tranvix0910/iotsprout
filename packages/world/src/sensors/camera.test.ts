import { twoWheelCar, type RobotSpecInput, type SensorMount } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "../rapier";
import { World } from "../world";
import type { WorldSpecInput } from "../worldSpec";
import { cameraPlugin, frameMessages, renderCamera, SKY } from "./camera";

beforeAll(() => initPhysics());

/** A car with one camera 12 cm up at the nose, pitched down `pitch` degrees. */
function car(pitch: number, extra: Partial<SensorMount> = {}): RobotSpecInput {
  const c = twoWheelCar();
  return {
    ...c,
    sensors: [
      { part: "cam1", kind: "camera", position: [0.09, 0.12, 0], pitch, ...extra } as SensorMount,
    ],
  };
}

const lane = (z: number): WorldSpecInput => ({
  version: 1,
  floor: {
    kind: "flat",
    size: [6, 6],
    color: "#000000",
    lines: [
      {
        points: [
          [-3, z],
          [3, z],
        ],
        width: 0.05,
        color: "#ffffff",
      },
    ],
  },
});

const spec = (w: World) => w.robotSpec.sensors[0]!;
/** A world after one step: Rapier's ray queries see colliders once the world has stepped. */
const make = (...a: ConstructorParameters<typeof World>) => {
  const w = new World(...a);
  w.step();
  return w;
};
const col = (img: Uint8Array, cols: number) => {
  // The mean column of the white pixels in the bottom half.
  let sum = 0,
    n = 0;
  const rows = img.length / cols;
  for (let r = rows / 2; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (img[r * cols + c]! > 128) {
        sum += c;
        n++;
      }
  return n ? sum / n : NaN;
};

describe("virtual camera", () => {
  it("looking straight down at a black floor sees black; level, it sees the sky above", () => {
    const w = make(car(-90), lane(5));
    const img = renderCamera(w, spec(w));
    expect(img.length).toBe(32 * 24);
    expect(Math.max(...img)).toBe(0);
    w.free();
    const level = make(car(0, { fov: [60, 20] }), lane(5));
    const top = renderCamera(level, spec(level));
    expect(top[0]).toBe(SKY);
    level.free();
  });

  it("a white line ahead in the middle appears in the middle columns; to the left, on the left", () => {
    // Line along x at z = 0, under the car: tilt down and look along it.
    const w = make(car(-35), lane(0));
    expect(col(renderCamera(w, spec(w)), 32)).toBeCloseTo(15.5, 0);
    w.free();
    // −z is the robot's left at heading 0: a line there shows in the left columns.
    const l = make(car(-35), lane(-0.1));
    expect(col(renderCamera(l, spec(l)), 32)).toBeLessThan(10);
    l.free();
  });

  it("sees a box's colour and never sees its own robot", () => {
    const scene: WorldSpecInput = {
      ...lane(5),
      obstacles: [{ shape: "box", size: [0.2, 0.4, 2], position: [0.6, 0.2, 0], color: "#ffffff" }],
    };
    const w = make(car(0), scene);
    const img = renderCamera(w, spec(w));
    // The middle row looks straight at the white box.
    expect(img[12 * 32 + 16]).toBe(255);
    w.free();
    // Looking straight down past the nose sees floor, not the chassis.
    const down = make(car(-90, { position: [0, 0.2, 0] }), lane(5));
    expect(Math.max(...renderCamera(down, spec(down)))).toBe(0);
    down.free();
  });

  it("chunks fit IoTSproutMQTT's 128-byte buffer and carry every row once, then the frame", () => {
    const img = Uint8Array.from({ length: 32 * 24 }, (_, i) => i & 0xff);
    const msgs = frameMessages("camera/cam1", img, 32, 300);
    const chunks = msgs.slice(0, -1);
    for (const m of chunks) expect(m.topic.length + 1 + m.payload.length).toBeLessThanOrEqual(128);
    const rows = chunks.flatMap((m) =>
      Array.from({ length: (m.payload.length - 2) / 32 }, (_, i) => m.payload[0]! + i),
    );
    expect(rows).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(chunks[0]!.payload[1]).toBe(300 & 0xff);
    expect(chunks[1]!.payload.subarray(2, 34)).toEqual(img.subarray(3 * 32, 4 * 32));
    expect(msgs.at(-1)).toEqual({ topic: "camera/cam1/frame", payload: img });
  });

  it("publishes a frame every period, the same pixels on every run", () => {
    const run = () => {
      const got: { topic: string; payload: Uint8Array }[] = [];
      const w = make(car(-35, { periodMs: 50 }), lane(0), {
        plugins: [cameraPlugin((topic, payload) => got.push({ topic, payload }))],
      });
      for (let i = 0; i < 160; i++) w.step();
      w.free();
      return got.filter((m) => m.topic.endsWith("/frame"));
    };
    const a = run();
    expect(a.map((m) => m.topic)).toEqual(Array(3).fill("camera/cam1/frame"));
    expect(run()).toEqual(a);
  });
});
