import { attachModel, type ModelInstance } from "../devices/models";
import { NETWORK_MODULE_ADDRESS, NetworkModule } from "../net/NetworkModule";
import { createEngine, SIM_BOARDS, type Engine, type SimBoard } from "./engines";
import type { FromWorker, ModelSpec, SimPin, ToWorker } from "./protocol";
import { Scheduler, type SchedulerOptions } from "./Scheduler";

/** Device views go to the page at most this often, in simulated ms (10 frames a second). */
const VIEW_MS = 100;
/** Bounds on what the page may ask for: messages are untrusted input to the worker. */
const MAX_MODELS = 64;
const MAX_SERIAL_IN = 4096;

/**
 * The simulation side of the worker protocol. Kept free of worker globals so it can be tested
 * in Node; worker.ts only wires it to postMessage.
 */
export class SimulationHost {
  private engine: Engine | undefined;
  private load_:
    | { board: SimBoard; hex?: string; bin?: string; models: ModelSpec[]; network: boolean }
    | undefined;
  private network: NetworkModule | undefined;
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

  constructor(
    private readonly post: (msg: FromWorker) => void,
    private readonly schedulerOptions: SchedulerOptions = {},
  ) {}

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
      const net = new NetworkModule({
        publish: (topic, payload, retain) =>
          post({ type: "net", op: "publish", topic, payload, retain }),
        subscribe: (filter) => post({ type: "net", op: "subscribe", filter }),
        unsubscribe: (filter) => post({ type: "net", op: "unsubscribe", filter }),
      });
      net.setConnected(this.netConnected);
      engine.avr.addI2CDevice(NETWORK_MODULE_ADDRESS, net);
      this.network = net;
    }
    // shortcut: device models run on the AVR boards only; the RP2040 and ATtiny85 get the
    // resolver's parts (LEDs, buttons, knobs). Port a model to them when a lesson needs it.
    if (engine.avr)
      for (const spec of load.models) {
        const instance = attachModel(engine.avr as never, spec.model, spec);
        if (!instance) continue;
        this.devices.set(spec.part, instance);
        for (const pin of instance.drives ?? []) this.driven.add(pin);
      }
    this.pins = [];
    this.serial = "";
    this.modes = "";
    this.lastPost = -Infinity;
    this.lastViews = -Infinity;
    const flushing = { runFor: (ms: number) => (engine.runFor(ms), this.flush()) };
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
