import { attachModel, type ModelInstance } from "../devices/models";
import { NETWORK_MODULE_ADDRESS } from "../net/NetworkModule";
import { NetworkMux } from "../net/NetworkMux";
import { createEngine, SIM_BOARDS, type Engine, type SimBoard } from "./engines";
import type {
  FromWorker,
  ModelSpec,
  PhysicsFactory,
  PhysicsSession,
  SimPin,
  ToWorker,
} from "./protocol";
import { Scheduler, type SchedulerOptions } from "./Scheduler";

/**
 * Wall-clock limits for a 1 ms physics step. A busy computer can delay any single step, so the
 * sandbox stops only after several slow steps in a row, or after one that hangs.
 */
export const STEP_LIMIT_MS = 250;
export const SLOW_STEPS = 3;
export const STEP_HANG_MS = 2000;

/** Device views go to the page at most this often, in simulated ms (10 frames a second). */
const VIEW_MS = 100;
/** Bounds on what the page may ask for: messages are untrusted input to the worker. */
const MAX_MODELS = 64;
const MAX_SERIAL_IN = 4096;
/** Poses go to the page at most this often, in simulated ms (about 60 frames a second). */
const POSE_MS = 16;

type Post = (msg: FromWorker, transfer?: Transferable[]) => void;

/**
 * The simulation side of the worker protocol. Kept free of worker globals so it can be tested
 * in Node; worker.ts only wires it to postMessage.
 */
export class SimulationHost {
  private engine: Engine | undefined;
  private load_:
    | { board: SimBoard; hex?: string; bin?: string; models: ModelSpec[]; network: boolean }
    | undefined;
  private network: NetworkMux | undefined;
  /** Boards of the other robots in a several-robot sandbox (T15.27), in fleet order. */
  private guests: Engine[] = [];
  private netConnected = false;
  private scheduler: Scheduler | undefined;
  private devices = new Map<string, ModelInstance>();
  /** Pins a device model drives; the page's circuit glue must not override them. */
  private driven = new Set<string>();
  private pins: { pin: SimPin; high: boolean; ms: number }[] = [];
  private serial = "";
  private modes = "";
  private lastPost = -Infinity;
  private lastViews = -Infinity;
  /** The last "robot" message; the sandbox is rebuilt from it on every (re)start. */
  private robot: Extract<ToWorker, { type: "robot" }> | undefined;
  private physicsReady: Promise<void> | undefined;
  private physicsLoaded = false;
  private session: PhysicsSession | undefined;
  /** Fraction of a ms the scheduler asked for but lockstep has not run yet. */
  private owed = 0;
  /** Physics steps in a row that took longer than STEP_LIMIT_MS. */
  private slowSteps = 0;
  private lastPoses = -Infinity;

  constructor(
    private readonly post: Post,
    private readonly schedulerOptions: SchedulerOptions = {},
    /** Physics for robot sandboxes; without it "robot" messages are refused. */
    private readonly physics?: PhysicsFactory,
  ) {}

  /** Resolves when the last "robot" message has been applied (for tests). */
  get robotReady(): Promise<void> {
    return this.physicsReady ?? Promise.resolve();
  }

  handle(msg: ToWorker): void {
    try {
      this.dispatch(msg);
    } catch (e) {
      this.post({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  private dispatch(msg: ToWorker): void {
    // Connection state can arrive before or between loads; the next module picks it up.
    if (msg.type === "netConnected") {
      this.netConnected = msg.connected;
      this.network?.setConnected(msg.connected);
      return;
    }
    if (msg.type === "netDeliver") return this.network?.deliver(msg.topic, msg.payload);
    if (msg.type === "robot") return this.loadRobot(msg);
    if (msg.type === "robotClear") {
      this.robot = undefined;
      this.session?.free();
      this.session = undefined;
      return;
    }
    if (msg.type === "actuator") {
      if (typeof msg.id === "string" && Number.isFinite(msg.value))
        this.session?.setInput(msg.id, msg.value);
      return;
    }
    if (msg.type === "replay") {
      const s = this.session;
      if (!s?.replay) throw new Error("There is no sandbox run to replay");
      void s.replay().then(
        (r) => this.post({ type: "replay", ...r }),
        (e: unknown) => this.post({ type: "error", message: `Replay: ${String(e)}` }),
      );
      return;
    }
    if (msg.type === "load") {
      const board = msg.board ?? "uno";
      if (!SIM_BOARDS.includes(board)) throw new Error(`Unknown board "${String(board)}"`);
      const models = Array.isArray(msg.models) ? msg.models.slice(0, MAX_MODELS) : [];
      this.load_ = { board, hex: msg.hex, bin: msg.bin, models, network: !!msg.network };
      this.start();
      this.post({ type: "loaded" });
      return;
    }
    const engine = this.engine;
    if (!engine) throw new Error("No program loaded");
    switch (msg.type) {
      case "pause":
        this.scheduler?.pause();
        return this.status();
      case "resume":
        this.scheduler?.resume();
        return this.status();
      case "reset":
        this.start();
        return this.status();
      case "setPin":
        if (!this.driven.has(msg.pin)) engine.setPin(msg.pin, msg.high);
        return;
      case "releasePin":
        if (!this.driven.has(msg.pin)) engine.releasePin(msg.pin);
        return;
      case "setAnalog":
        if (!this.driven.has(msg.pin) && Number.isFinite(msg.volts))
          engine.setAnalog(msg.pin, msg.volts);
        return;
      case "serialIn":
        return engine.writeSerial(String(msg.text).slice(0, MAX_SERIAL_IN));
      case "input":
        this.devices.get(msg.part)?.input?.(msg.name, msg.value);
        this.lastViews = -Infinity; // show the effect without waiting for the next view frame
        return;
    }
  }

  private loadRobot(msg: Extract<ToWorker, { type: "robot" }>): void {
    const physics = this.physics;
    if (!physics) throw new Error("This simulator has no 3D sandbox");
    this.robot = msg;
    this.physicsReady = physics.init().then(
      () => {
        // A newer robot message or a clear may have arrived while the engine loaded.
        this.physicsLoaded = true;
        if (this.robot === msg) this.buildSession();
      },
      (e: unknown) => this.post({ type: "error", message: `3D sandbox: ${String(e)}` }),
    );
  }

  /** (Re)builds the sandbox from the last robot message, so Reset restarts physics too. */
  private buildSession(): void {
    this.session?.free();
    this.session = undefined;
    this.guests = [];
    const engine = this.engine;
    if (!this.robot || !this.physics || !this.physicsLoaded || !engine) return;
    try {
      this.guests = this.fleetEngines(this.physics.fleet?.(this.robot) ?? 0);
      const post = this.post;
      // Published as the network does for a sketch: the page's broker link delivers it to
      // every subscriber, the sketches' own boards included.
      const publish = this.network
        ? (topic: string, payload: Uint8Array) =>
            post({ type: "net", op: "publish", topic, payload, retain: false })
        : undefined;
      this.session = this.physics.create(this.robot, engine, this.guests, publish);
    } catch (e) {
      this.guests = [];
      this.post({ type: "error", message: e instanceof Error ? e.message : String(e) });
      return;
    }
    this.owed = 0;
    this.slowSteps = 0;
    this.lastPoses = -Infinity;
    this.post({ type: "world", bodies: this.session.bodies.map((b) => ({ ...b })) });
    this.postPoses();
  }

  /**
   * One more board per extra robot (T15.27), running the same firmware and device models as
   * the first. Each robot's EEPROM byte 0 holds its number (0 for the first), so one sketch can
   * play leader or follower. They share the first board's network connection.
   */
  private fleetEngines(n: number): Engine[] {
    const load = this.load_!;
    this.engine?.avr?.eeprom.writeMemory(0, 0);
    if (n <= 0) return [];
    if (!this.engine?.avr) throw new Error("Several robots in one sandbox need AVR boards");
    return Array.from({ length: n }, (_, i) => {
      const e = createEngine(load.board, load);
      e.avr!.eeprom.writeMemory(0, i + 1);
      if (this.network) e.avr!.addI2CDevice(NETWORK_MODULE_ADDRESS, this.network.module());
      for (const spec of load.models) attachModel(e.models, spec.model, spec);
      return e;
    });
  }

  /**
   * Without a sandbox the CPU runs whatever slice the scheduler asks for. With one, CPU and
   * physics run in lockstep 1 ms at a time; fractions carry over, so results never depend on
   * the wall-clock schedule.
   */
  private runFor(engine: Engine, ms: number): void {
    const session = this.session;
    if (!session) return engine.runFor(ms);
    this.owed += ms;
    const now = this.schedulerOptions.now ?? (() => performance.now());
    while (this.owed >= 1 - 1e-9) {
      engine.runFor(1);
      for (const g of this.guests) g.runFor(1);
      const t0 = now();
      session.step();
      const took = now() - t0;
      this.owed -= 1;
      this.slowSteps = took > STEP_LIMIT_MS ? this.slowSteps + 1 : 0;
      // Steps far over real time mean the sandbox is too heavy for this machine (or built to
      // hang it): stop it rather than freeze the worker, so Stop and Reset still work.
      if (this.slowSteps >= SLOW_STEPS || took > STEP_HANG_MS) {
        this.scheduler?.pause();
        this.session = undefined;
        session.free();
        this.post({
          type: "error",
          message: `3D sandbox stopped: one 1 ms physics step took ${Math.round(took)} ms (limit ${STEP_LIMIT_MS} ms). Use fewer bodies, joints or sensor rays.`,
        });
        return;
      }
    }
  }

  private postPoses(): void {
    const s = this.session;
    if (!s || !this.engine) return;
    const poses = s.poses();
    this.lastPoses = this.engine.millis;
    const telemetry = s.telemetry?.();
    this.post({ type: "poses", poses, ms: this.engine.millis, telemetry }, [poses.buffer]);
  }

  private start(): void {
    const load = this.load_!;
    const engine = createEngine(load.board, load);
    engine.onPin((pin, high) => this.pins.push({ pin: pin as SimPin, high, ms: engine.millis }));
    engine.onSerial((t) => (this.serial += t));
    this.engine = engine;
    this.devices = new Map();
    this.driven = new Set();
    this.network = undefined;
    // shortcut: the network module sits on the AVR's I2C bus only; port it when an RP2040
    // lesson needs MQTT.
    if (load.network && engine.avr) {
      const post = this.post;
      // A mux, so the boards of a several-robot sandbox can share the page's connection.
      const net = new NetworkMux({
        publish: (topic, payload, retain) =>
          post({ type: "net", op: "publish", topic, payload, retain }),
        subscribe: (filter) => post({ type: "net", op: "subscribe", filter }),
        unsubscribe: (filter) => post({ type: "net", op: "unsubscribe", filter }),
      });
      net.setConnected(this.netConnected);
      engine.avr.addI2CDevice(NETWORK_MODULE_ADDRESS, net.module());
      this.network = net;
    }
    for (const spec of load.models) {
      const instance = attachModel(engine.models, spec.model, spec);
      if (!instance) continue;
      this.devices.set(spec.part, instance);
      for (const pin of instance.drives ?? []) this.driven.add(pin);
    }
    this.pins = [];
    this.serial = "";
    this.modes = "";
    this.lastPost = -Infinity;
    this.lastViews = -Infinity;
    this.buildSession();
    const flushing = { runFor: (ms: number) => (this.runFor(engine, ms), this.flush()) };
    if (this.scheduler) this.scheduler.reset(flushing);
    else {
      this.scheduler = new Scheduler(flushing, this.schedulerOptions);
      this.scheduler.resume();
    }
  }

  private flush(): void {
    const engine = this.engine;
    if (!engine) return;
    const modes = engine.pinModes() as { outputs: SimPin[]; pullups: SimPin[] };
    const key = JSON.stringify(modes);
    if (key !== this.modes) {
      this.modes = key;
      this.post({ type: "modes", ...modes });
    }
    // Post at least every 50 simulated ms so the page sees time pass while pins are quiet.
    const ms = engine.millis;
    if (this.pins.length || ms - this.lastPost >= 50) {
      this.post({ type: "pins", changes: this.pins.splice(0), ms });
      this.lastPost = ms;
    }
    if (this.serial) {
      this.post({ type: "serial", text: this.serial });
      this.serial = "";
    }
    if (this.devices.size && ms - this.lastViews >= VIEW_MS) {
      this.lastViews = ms;
      const views: Record<string, Record<string, unknown>> = {};
      for (const [part, d] of this.devices) if (d.view) views[part] = d.view();
      if (Object.keys(views).length) this.post({ type: "devices", views });
    }
    if (this.session && ms - this.lastPoses >= POSE_MS) this.postPoses();
  }

  private status(): void {
    const s = this.scheduler;
    this.post({
      type: "status",
      running: !!s?.isRunning,
      simulatedMs: s?.simulatedMs ?? 0,
      speed: s?.speed ?? 0,
    });
  }
}
