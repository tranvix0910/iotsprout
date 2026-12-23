import type { ModelInputValue, ModelView } from "../devices/models";
import type { Engine, SimBoard } from "./engines";

/** A board pin as the circuit names it for the simulator: "D13", "A0" (any board). */
export type SimPin = `D${number}` | `A${number}`;

export interface PinChange {
  pin: SimPin;
  high: boolean;
  ms: number;
}

/** A part run by a device model, as the circuit's modelBindings() reports it. */
export interface ModelSpec {
  part: string;
  model: string;
  pins: Record<string, string | undefined>;
  props: Record<string, string | number | boolean>;
}

/** Messages from the page to the simulation worker. */
export type ToWorker =
  /** Firmware for `board` (default "uno"): `hex` for AVR boards, base64 `bin` for the RP2040. */
  | {
      type: "load";
      hex?: string;
      bin?: string;
      board?: SimBoard;
      /** Device models to attach after each (re)start. */
      models?: ModelSpec[];
      /** Attach the virtual network module (sketches using IoTSproutMQTT). */
      network?: boolean;
    }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "reset" }
  | { type: "setPin"; pin: SimPin; high: boolean }
  | { type: "releasePin"; pin: SimPin }
  | { type: "setAnalog"; pin: SimPin; volts: number }
  | { type: "serialIn"; text: string }
  /** A canvas input for a device model, e.g. { part: "dht1", name: "temperature", value: 30 }. */
  | { type: "input"; part: string; name: string; value: ModelInputValue }
  /**
   * Put a robot in a 3D sandbox (robot worker only, see @iotsprout/world). `robot` and `world`
   * are a RobotSpec and a WorldSpec, validated in the worker. Physics then steps 1 ms in lockstep
   * with the CPU.
   */
  | { type: "robot"; robot: unknown; world: unknown; seed?: number }
  /** Drop the robot and its sandbox. */
  | { type: "robotClear" }
  /** An actuator command for the sandbox, e.g. { id: "left", value: 0.5 } (motor duty). */
  | { type: "actuator"; id: string; value: number }
  /** Re-run the sandbox's recorded inputs from the start and report both trajectory hashes. */
  | { type: "replay" }
  /** The page's broker connection went up or down. */
  | { type: "netConnected"; connected: boolean }
  /** A message for the sketch, topic relative to the user's space. */
  | { type: "netDeliver"; topic: string; payload: Uint8Array };

/** What the sketch did on the virtual network module, for the page to carry out. */
export type NetOp =
  | { op: "publish"; topic: string; payload: Uint8Array; retain: boolean }
  | { op: "subscribe"; filter: string }
  | { op: "unsubscribe"; filter: string };

/** Messages from the simulation worker to the page. Pin and serial events are batched per tick. */
export type FromWorker =
  | { type: "loaded" }
  | { type: "error"; message: string }
  /** Pin changes since the last batch; `ms` is the simulated time at the end of the batch. */
  | { type: "pins"; changes: PinChange[]; ms: number }
  /** Sent when the sketch changes a pin's direction or pull-up (pinMode). */
  | { type: "modes"; outputs: SimPin[]; pullups: SimPin[] }
  | { type: "serial"; text: string }
  | ({ type: "net" } & NetOp)
  /** What each device model shows (LCD text, pixels, angles), keyed by part id. */
  | { type: "devices"; views: Record<string, ModelView> }
  | { type: "status"; running: boolean; simulatedMs: number; speed: number }
  /** The sandbox was built: its streamed bodies, in pose-buffer order. */
  | { type: "world"; bodies: PhysicsBody[] }
  /**
   * Body poses at simulated time `ms`: 7 floats per body (position x, y, z, quaternion x, y, z,
   * w), in the order of the last "world" message. Sent as a transferable.
   */
  | { type: "poses"; poses: Float32Array; ms: number; telemetry?: PhysicsTelemetry }
  /** The answer to "replay": equal hashes mean the stored inputs reproduce the live run. */
  | ({ type: "replay" } & ReplayResult);

type Vec3 = [number, number, number];

/** What the sandbox reports with each pose frame, for the telemetry panel and the overlays. */
export interface PhysicsTelemetry {
  /** Physics steps so far (1 ms each). */
  step: number;
  /** Trajectory hash so far (see @iotsprout/world). */
  hash: number;
  /** Chassis position (m), velocity (m/s) and angular velocity (rad/s), world frame. */
  position: Vec3;
  velocity: Vec3;
  angularVelocity: Vec3;
  /** Degrees: heading about +y (0 faces +x), pitch nose-up positive, roll right-side-down positive. */
  heading: number;
  pitch: number;
  roll: number;
  /** Centre of mass of the whole robot, world frame. */
  com: Vec3;
  /** Actuator inputs by id (motor duty, servo µs, stepper steps, ESC throttle). */
  inputs: Record<string, number>;
  battery?: { volts: number; soc: number };
  /** One entry per sensor mount: the axis ray it looks along, or the floor point it reads. */
  sensors: {
    part: string;
    kind: string;
    from: Vec3;
    to: Vec3;
    /** The ray hit something (or a line eye is over a line). */
    hit: boolean;
    /** Ray length to the hit, m. */
    range?: number;
  }[];
  /** Forces force models applied this step (thrust, lift), N, world frame. */
  vectors: { id: string; at: Vec3; force: Vec3 }[];
  /**
   * Tool marks added since the previous frame (pen ink, laser dots, cuts, filament): per tool,
   * the strokes that grew, as [x, y, z, ms] points appended to stroke `id`.
   */
  marks?: {
    tool: string;
    kind: string;
    width: number;
    strokes: { id: number; points: number[] }[];
  }[];
  /** Conveyor belt speeds by part id, m/s. */
  belts?: Record<string, number>;
  /**
   * The other robots of a several-robot sandbox (T15.27), in fleet order (robot 1 first):
   * chassis position (m), heading (degrees) and speed over the floor (m/s).
   */
  fleet?: { position: Vec3; heading: number; speed: number }[];
}

export interface ReplayResult {
  steps: number;
  /** Input changes the run recorded. */
  inputs: number;
  liveHash: number;
  replayHash: number;
}

/** A body in the sandbox the page draws. */
export interface PhysicsBody {
  id: string;
  kind: string;
}

/** The physics side of a robot simulation, as SimulationHost steps it (see @iotsprout/world). */
export interface PhysicsSession {
  readonly bodies: PhysicsBody[];
  /** One fixed 1 ms step. */
  step(): void;
  /** A fresh pose buffer, safe to transfer. */
  poses(): Float32Array;
  setInput(id: string, value: number): void;
  free(): void;
  /** State for the page's telemetry panel and overlays, sent with each pose frame. */
  telemetry?(): PhysicsTelemetry;
  /** Re-runs the recorded inputs in a fresh world (see "replay"). */
  replay?(): Promise<ReplayResult>;
}

/** Builds physics sessions; given to SimulationHost by the robot worker only. */
export interface PhysicsFactory {
  /** Loads the physics engine (WASM). Called once before the first create. */
  init(): Promise<void>;
  /**
   * How many more robots the sandbox of a "robot" message holds (its `fleet` places, T15.27).
   * The host runs one more board per robot, each with the same firmware and device models.
   */
  fleet?(load: { robot: unknown; world: unknown; seed?: number }): number;
  /**
   * Builds the sandbox for a "robot" message; `engine` is the running board, for bridges, and
   * `guests` the boards of the other robots, in fleet order.
   */
  create(
    load: { robot: unknown; world: unknown; seed?: number },
    engine: Engine,
    guests?: Engine[],
    /** Publishes on the sketch's network (camera frames), when the sketch has one. */
    publish?: (topic: string, payload: Uint8Array) => void,
  ): PhysicsSession;
}
