import { AvrRunner } from "../avr/AvrRunner";
import { loadHex } from "../avr/hex";
import type { ArduinoPin } from "../avr/pins";
import type { FromWorker, ToWorker } from "./protocol";
import { Scheduler, type SchedulerOptions } from "./Scheduler";

/**
 * The simulation side of the worker protocol. Kept free of worker globals so it can be tested
 * in Node; worker.ts only wires it to postMessage.
 */
export class SimulationHost {
  private runner: AvrRunner | undefined;
  private hex = "";
  private scheduler: Scheduler | undefined;
  private pins: { pin: ArduinoPin; high: boolean; ms: number }[] = [];
  private serial = "";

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
    if (msg.type === "load") {
      this.hex = msg.hex;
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
    const runner = new AvrRunner(loadHex(this.hex));
    runner.onArduinoPin((pin, high) => this.pins.push({ pin, high, ms: runner.millis }));
    runner.onSerial((t) => (this.serial += t));
    this.runner = runner;
    const flushing = { runFor: (ms: number) => (runner.runFor(ms), this.flush()) };
    if (this.scheduler) this.scheduler.reset(flushing);
    else {
      this.scheduler = new Scheduler(flushing, this.schedulerOptions);
      this.scheduler.resume();
    }
  }

  private flush(): void {
    if (this.pins.length) this.post({ type: "pins", changes: this.pins.splice(0) });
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
