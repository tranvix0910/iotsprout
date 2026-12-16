import { NETWORK_MODULE_ADDRESS, NetworkModule } from "../net/NetworkModule";
import { createRunner, type Runner, type SimBoard } from "./boards";
import type { FromWorker, PinChange, ToWorker } from "./protocol";
import { Scheduler, type SchedulerOptions } from "./Scheduler";

/**
 * The simulation side of the worker protocol. Kept free of worker globals so it can be tested
 * in Node; worker.ts only wires it to postMessage.
 */
export class SimulationHost {
  private runner: Runner | undefined;
  private hex = "";
  private board: SimBoard = "uno";
  private scheduler: Scheduler | undefined;
  private pins: PinChange[] = [];
  private serial = "";
  private modes = "";
  private lastPost = -Infinity;
  private network: NetworkModule | undefined;
  private useNetwork = false;
  private netConnected = false;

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
      this.hex = msg.hex;
      this.board = msg.board ?? "uno";
      this.useNetwork = !!msg.network;
      this.start();
      this.post({ type: "loaded" });
      return;
    }
    const runner = this.runner;
    if (!runner) throw new Error("No program loaded");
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
        return runner.setPin(msg.pin, msg.high);
      case "releasePin":
        return runner.releasePin(msg.pin);
      case "setAnalog":
        return runner.setAnalog(msg.pin, msg.volts);
      case "serialIn":
        return runner.writeSerial(msg.text);
    }
  }

  private start(): void {
    const runner = createRunner(this.board, this.hex);
    runner.onPin((pin, high) => this.pins.push({ pin, high, ms: runner.millis }));
    runner.onSerial((t) => (this.serial += t));
    this.network = undefined;
    if (this.useNetwork && runner.addI2CDevice) {
      const post = this.post;
      const net = new NetworkModule({
        publish: (topic, payload, retain) =>
          post({ type: "net", op: "publish", topic, payload, retain }),
        subscribe: (filter) => post({ type: "net", op: "subscribe", filter }),
        unsubscribe: (filter) => post({ type: "net", op: "unsubscribe", filter }),
      });
      net.setConnected(this.netConnected);
      runner.addI2CDevice!(NETWORK_MODULE_ADDRESS, net);
      this.network = net;
    }
    this.runner = runner;
    this.pins = [];
    this.serial = "";
    this.modes = "";
    this.lastPost = -Infinity;
    const flushing = { runFor: (ms: number) => (runner.runFor(ms), this.flush()) };
    if (this.scheduler) this.scheduler.reset(flushing);
    else {
      this.scheduler = new Scheduler(flushing, this.schedulerOptions);
      this.scheduler.resume();
    }
  }

  private flush(): void {
    const runner = this.runner;
    if (!runner) return;
    const modes = runner.pinModes();
    const key = JSON.stringify(modes);
    if (key !== this.modes) {
      this.modes = key;
      this.post({ type: "modes", ...modes });
    }
    // Post at least every 50 simulated ms so the page sees time pass while pins are quiet.
    const ms = runner.millis;
    if (this.pins.length || ms - this.lastPost >= 50) {
      this.post({ type: "pins", changes: this.pins.splice(0), ms });
      this.lastPost = ms;
    }
    if (this.serial) {
      this.post({ type: "serial", text: this.serial });
      this.serial = "";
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
