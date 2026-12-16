/**
 * Page-side handle to an ESP32 simulation running in the esp32-sim service (QEMU), with the
 * same event shape as SimulatorClient so the canvas can drive either. Protocol:
 * services/esp32-sim/app/session.py.
 */

/** ESP32 pins are named by GPIO number, as on the DevKit silkscreen ("D2" is GPIO2). */
export type Esp32Pin = `GPIO${number}`;

export type Esp32Board = "esp32:esp32:esp32" | "esp32:esp32:esp32s3" | "esp32:esp32:esp32c3";

export interface Esp32Events {
  onPins?(changes: { pin: Esp32Pin; high: boolean; ms: number }[]): void;
  onSerial?(text: string): void;
  onStatus?(status: { running: boolean; simulatedMs: number; speed: number }): void;
  onError?(message: string): void;
  /** analogWrite / ledcWrite. `duty` is 0..1. */
  onPwm?(pwm: { pin: Esp32Pin; duty: number; freqHz: number; ms: number }): void;
  /** tone() and noTone() (freqHz 0). durationMs 0 means until noTone(). */
  onTone?(tone: { pin: Esp32Pin; freqHz: number; durationMs: number; ms: number }): void;
  /** The service ended the session (time limit, QEMU exit, or the socket closed). */
  onEnded?(reason: string): void;
}

type ToService =
  | { type: "load"; board: Esp32Board; flash: string }
  | { type: "pause" | "resume" | "reset" | "status" }
  | { type: "setPin"; pin: Esp32Pin; high: boolean }
  | { type: "releasePin"; pin: Esp32Pin }
  | { type: "setAnalog"; pin: Esp32Pin; volts: number }
  | { type: "serialIn"; text: string };

type FromService =
  | { type: "loaded" }
  | { type: "error"; message: string }
  | { type: "serial"; text: string }
  | { type: "pins"; changes: { pin: Esp32Pin; high: boolean; ms: number }[] }
  | { type: "pwm"; pin: Esp32Pin; duty: number; freqHz: number; ms: number }
  | { type: "tone"; pin: Esp32Pin; freqHz: number; durationMs: number; ms: number }
  | { type: "status"; running: boolean; simulatedMs: number; speed: number }
  | { type: "ended"; reason: string };

/** The parts of WebSocket this client uses, so tests can pass a fake. */
export type SocketLike = Pick<WebSocket, "send" | "close" | "readyState" | "addEventListener">;

/** How often the client asks for status, which also keeps an idle session open. */
const KEEPALIVE_MS = 30_000;

export class Esp32Client {
  private loading: { resolve(): void; reject(e: Error): void } | undefined;
  private opened: Promise<void>;
  private keepalive: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly socket: SocketLike,
    private readonly events: Esp32Events = {},
  ) {
    this.opened = new Promise((resolve, reject) => {
      if (socket.readyState === 1) return resolve();
      socket.addEventListener("open", () => resolve());
      socket.addEventListener("error", () => reject(new Error("Could not reach the simulator.")));
    });
    socket.addEventListener("message", (e: MessageEvent<string>) =>
      this.receive(JSON.parse(e.data) as FromService),
    );
    socket.addEventListener("close", () => {
      clearInterval(this.keepalive);
      this.loading?.reject(new Error("The simulator closed the connection."));
      this.loading = undefined;
    });
    this.keepalive = setInterval(() => this.send({ type: "status" }), KEEPALIVE_MS);
  }

  /** `url` is the service's session endpoint, e.g. wss://sim.example.org/session. */
  static connect(url: string, events?: Esp32Events): Esp32Client {
    return new Esp32Client(new WebSocket(url), events);
  }

  /** `flash` is the base64 image from the compiler's `flash` field. */
  async load(flash: string, board: Esp32Board = "esp32:esp32:esp32"): Promise<void> {
    await this.opened;
    const done = new Promise<void>((resolve, reject) => (this.loading = { resolve, reject }));
    this.send({ type: "load", board, flash });
    return done;
  }

  pause = () => this.send({ type: "pause" });
  resume = () => this.send({ type: "resume" });
  reset = () => this.send({ type: "reset" });
  requestStatus = () => this.send({ type: "status" });
  // Pins are "GPIO<n>"; the service rejects others with an error event.
  setPin = (pin: Esp32Pin | string, high: boolean) =>
    this.send({ type: "setPin", pin: pin as Esp32Pin, high });
  releasePin = (pin: Esp32Pin | string) => this.send({ type: "releasePin", pin: pin as Esp32Pin });
  /** 0 to 3.3 V; analogRead() returns volts / 3.3 * 4095 at the default 12 bits. */
  setAnalog = (pin: Esp32Pin | string, volts: number) =>
    this.send({ type: "setAnalog", pin: pin as Esp32Pin, volts });
  writeSerial = (text: string) => this.send({ type: "serialIn", text });

  dispose(): void {
    clearInterval(this.keepalive);
    this.socket.close();
  }

  private send(msg: ToService): void {
    if (this.socket.readyState === 1) this.socket.send(JSON.stringify(msg));
  }

  private receive(msg: FromService): void {
    switch (msg.type) {
      case "loaded":
        this.loading?.resolve();
        this.loading = undefined;
        return;
      case "error":
        this.loading?.reject(new Error(msg.message));
        this.loading = undefined;
        return this.events.onError?.(msg.message);
      case "pins":
        return this.events.onPins?.(msg.changes);
      case "serial":
        return this.events.onSerial?.(msg.text);
      case "status": {
        const { running, simulatedMs, speed } = msg;
        return this.events.onStatus?.({ running, simulatedMs, speed });
      }
      case "pwm": {
        const { pin, duty, freqHz, ms } = msg;
        return this.events.onPwm?.({ pin, duty, freqHz, ms });
      }
      case "tone": {
        const { pin, freqHz, durationMs, ms } = msg;
        return this.events.onTone?.({ pin, freqHz, durationMs, ms });
      }
      case "ended":
        return this.events.onEnded?.(msg.reason);
    }
  }
}
