import type { ModelInputValue, ModelView } from "../devices/models";
import type { NetworkSink, NetworkTransport } from "../net/NetworkModule";
import type { Firmware, SimBoard } from "./engines";
import type {
  FromWorker,
  ModelSpec,
  PhysicsBody,
  PhysicsTelemetry,
  PinChange,
  ReplayResult,
  SimPin,
  ToWorker,
} from "./protocol";

export interface SimulatorEvents {
  onPins?(changes: PinChange[], ms: number): void;
  onModes?(modes: { outputs: SimPin[]; pullups: SimPin[] }): void;
  onDevices?(views: Record<string, ModelView>): void;
  onSerial?(text: string): void;
  onStatus?(status: { running: boolean; simulatedMs: number; speed: number }): void;
  onError?(message: string): void;
  /** A robot sandbox was built; poses follow in this body order. */
  onWorld?(bodies: PhysicsBody[]): void;
  /** Body poses, 7 floats per body (see protocol.ts). */
  onPoses?(poses: Float32Array, ms: number, telemetry?: PhysicsTelemetry): void;
  /** The answer to replay(). */
  onReplay?(result: ReplayResult): void;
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

  /**
   * Load firmware: a HEX string for the Uno, or firmware for any board with its models. With
   * `network`, the sketch's IoTSproutMQTT calls are carried out there.
   */
  load(
    firmware: string | (Firmware & { board?: SimBoard; models?: ModelSpec[] }),
    network?: NetworkTransport,
  ): Promise<void> {
    this.network = network;
    this.ready = new Promise((resolve, reject) => {
      this.resolveLoad = resolve;
      this.rejectLoad = reject;
    });
    this.send(
      typeof firmware === "string"
        ? { type: "load", hex: firmware, network: !!network }
        : { type: "load", ...firmware, network: !!network },
    );
    return this.ready;
  }

  pause = () => this.send({ type: "pause" });
  resume = () => this.send({ type: "resume" });
  reset = () => this.send({ type: "reset" });
  setPin = (pin: SimPin, high: boolean) => this.send({ type: "setPin", pin, high });
  releasePin = (pin: SimPin) => this.send({ type: "releasePin", pin });
  setAnalog = (pin: SimPin, volts: number) => this.send({ type: "setAnalog", pin, volts });
  /** Send a canvas input to a part's device model. */
  input = (part: string, name: string, value: ModelInputValue) =>
    this.send({ type: "input", part, name, value });
  writeSerial = (text: string) => this.send({ type: "serialIn", text });
  /** Put a robot in a 3D sandbox (needs the robot worker from @iotsprout/world). */
  robot = (robot: unknown, world: unknown, seed?: number) =>
    this.send({ type: "robot", robot, world, seed });
  clearRobot = () => this.send({ type: "robotClear" });
  actuator = (id: string, value: number) => this.send({ type: "actuator", id, value });
  /** Re-runs the sandbox's recorded inputs; the result comes to onReplay. */
  replay = () => this.send({ type: "replay" });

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
      case "devices":
        return this.events.onDevices?.(msg.views);
      case "net": {
        const n = this.network;
        if (msg.op === "publish") return n?.publish(msg.topic, msg.payload, msg.retain);
        if (msg.op === "subscribe") return n?.subscribe(msg.filter);
        return n?.unsubscribe(msg.filter);
      }
      case "status":
        return this.events.onStatus?.(msg);
      case "world":
        return this.events.onWorld?.(msg.bodies);
      case "poses":
        return this.events.onPoses?.(msg.poses, msg.ms, msg.telemetry);
      case "replay":
        return this.events.onReplay?.({
          steps: msg.steps,
          inputs: msg.inputs,
          liveHash: msg.liveHash,
          replayHash: msg.replayHash,
        });
    }
  }
}
