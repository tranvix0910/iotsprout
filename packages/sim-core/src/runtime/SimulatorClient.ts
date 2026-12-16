import type { ArduinoPin } from "../avr/pins";
import type { NetworkSink, NetworkTransport } from "../net/NetworkModule";
import type { FromWorker, PinChange, ToWorker } from "./protocol";

export interface SimulatorEvents {
  onPins?(changes: PinChange[], ms: number): void;
  onModes?(modes: { outputs: ArduinoPin[]; pullups: ArduinoPin[] }): void;
  onSerial?(text: string): void;
  onStatus?(status: { running: boolean; simulatedMs: number; speed: number }): void;
  onError?(message: string): void;
}

/** Page-side handle to a simulation running in a Web Worker. */
export class SimulatorClient {
  private ready: Promise<void> | undefined;
  private network: NetworkTransport | undefined;

  /** Hand this to whatever owns the real connection: it reaches the sketch's module. */
  readonly networkSink: NetworkSink = {
    setConnected: (connected) => this.send({ type: "netConnected", connected }),
    deliver: (topic, payload) =>
      this.send({
        type: "netDeliver",
        topic,
        payload: typeof payload === "string" ? new TextEncoder().encode(payload) : payload,
      }),
  };

  constructor(
    private readonly worker: Pick<Worker, "postMessage" | "terminate" | "addEventListener">,
    private readonly events: SimulatorEvents = {},
  ) {
    worker.addEventListener("message", (e: MessageEvent<FromWorker>) => this.receive(e.data));
  }

  /** Default worker, bundled by Vite/Next from this package. */
  static create(events?: SimulatorEvents): SimulatorClient {
    return new SimulatorClient(
      new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
      events,
    );
  }

  private resolveLoad: (() => void) | undefined;
  private rejectLoad: ((e: Error) => void) | undefined;

  /** Loads firmware. With `network`, the sketch's IoTSproutMQTT calls are carried out there. */
  load(hex: string, network?: NetworkTransport): Promise<void> {
    this.network = network;
    this.ready = new Promise((resolve, reject) => {
      this.resolveLoad = resolve;
      this.rejectLoad = reject;
    });
    this.send({ type: "load", hex, network: !!network });
    return this.ready;
  }

  pause = () => this.send({ type: "pause" });
  resume = () => this.send({ type: "resume" });
  reset = () => this.send({ type: "reset" });
  setPin = (pin: ArduinoPin, high: boolean) => this.send({ type: "setPin", pin, high });
  releasePin = (pin: ArduinoPin) => this.send({ type: "releasePin", pin });
  setAnalog = (pin: ArduinoPin, volts: number) => this.send({ type: "setAnalog", pin, volts });
  writeSerial = (text: string) => this.send({ type: "serialIn", text });

  dispose(): void {
    this.worker.terminate();
  }

  private send(msg: ToWorker): void {
    this.worker.postMessage(msg);
  }

  private receive(msg: FromWorker): void {
    switch (msg.type) {
      case "loaded":
        return this.resolveLoad?.();
      case "error":
        this.rejectLoad?.(new Error(msg.message));
        return this.events.onError?.(msg.message);
      case "pins":
        return this.events.onPins?.(msg.changes, msg.ms);
      case "modes":
        return this.events.onModes?.({ outputs: msg.outputs, pullups: msg.pullups });
      case "serial":
        return this.events.onSerial?.(msg.text);
      case "status":
        return this.events.onStatus?.(msg);
      case "net": {
        const n = this.network;
        if (msg.op === "publish") return n?.publish(msg.topic, msg.payload, msg.retain);
        if (msg.op === "subscribe") return n?.subscribe(msg.filter);
        return n?.unsubscribe(msg.filter);
      }
    }
  }
}
