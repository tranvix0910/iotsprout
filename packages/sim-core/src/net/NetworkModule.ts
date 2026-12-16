import type { I2CDevice } from "../avr/i2c";

/** I2C address of the virtual network module. Must match IoTSproutMQTT::ADDRESS. */
export const NETWORK_MODULE_ADDRESS = 0x42;

/** Where the module sends what the sketch does. Topics are as the sketch wrote them. */
export interface NetworkTransport {
  publish(topic: string, payload: Uint8Array, retain: boolean): void;
  subscribe(filter: string): void;
  unsubscribe(filter: string): void;
}

/** What owns the connection calls on the module: connection state in, messages in. */
export interface NetworkSink {
  setConnected(connected: boolean): void;
  deliver(topic: string, payload: Uint8Array | string): void;
}

/** Whether a sketch uses the virtual network module (includes the IoTSproutMQTT library). */
export const usesNetwork = (code: string) => /#include\s*[<"]IoTSproutMQTT\.h[>"]/.test(code);

const CMD = {
  append: 0x01,
  publish: 0x02,
  subscribe: 0x03,
  unsubscribe: 0x04,
  clear: 0x05,
  status: 0x10,
  read: 0x11,
  pop: 0x12,
} as const;

/** Caps so a runaway sketch or a chatty broker cannot grow memory without bound. */
const MAX_OUTGOING = 1024;
const MAX_INBOX = 32;

const utf8 = new TextDecoder();
const encoder = new TextEncoder();

/**
 * The virtual network module a sketch reaches through the IoTSproutMQTT library.
 * The wire protocol is documented in services/compiler/libraries-local/IoTSproutMQTT.
 */
export class NetworkModule implements I2CDevice, NetworkSink {
  /** Set by whatever owns the real connection. The sketch reads it as `connected()`. */
  connected = false;
  /** Incoming messages dropped because the inbox was full. */
  dropped = 0;

  private out: number[] = [];
  private inbox: Uint8Array[] = [];
  private cmd: number | undefined;
  private arg: number[] = [];
  private readMode: "status" | "message" = "status";
  private cursor = 0;

  constructor(private readonly transport: NetworkTransport) {}

  setConnected(connected: boolean): void {
    this.connected = connected;
  }

  /** Queue a message for the sketch; it gets it on its next `mqtt.loop()`. */
  deliver(topic: string, payload: Uint8Array | string): void {
    const t = encoder.encode(topic);
    const p = typeof payload === "string" ? encoder.encode(payload) : payload;
    const msg = new Uint8Array(t.length + 1 + p.length);
    msg.set(t);
    msg.set(p, t.length + 1);
    // Drop the newest, so the message the sketch may be reading right now stays put.
    if (this.inbox.length >= MAX_INBOX) this.dropped++;
    else this.inbox.push(msg);
  }

  connect(write: boolean): boolean {
    if (write) {
      this.cmd = undefined;
      this.arg = [];
    }
    return true;
  }

  write(byte: number): boolean {
    if (this.cmd === undefined) {
      this.cmd = byte;
      if (byte === CMD.status || byte === CMD.read) {
        this.readMode = byte === CMD.status ? "status" : "message";
        this.cursor = 0;
      }
      return true;
    }
    if (this.cmd === CMD.append) {
      if (this.out.length >= MAX_OUTGOING) return false; // NACK: the sketch sees a failed send
      this.out.push(byte);
    } else {
      this.arg.push(byte);
    }
    return true;
  }

  read(): number {
    const msg = this.inbox[0];
    if (this.readMode === "status") {
      const len = msg?.length ?? 0;
      const status = (this.connected ? 1 : 0) | (msg ? 2 : 0);
      return [status, len & 0xff, (len >> 8) & 0xff][this.cursor++] ?? 0xff;
    }
    return msg?.[this.cursor++] ?? 0xff;
  }

  stop(): void {
    const cmd = this.cmd;
    this.cmd = undefined;
    switch (cmd) {
      case CMD.clear:
        this.out = [];
        break;
      case CMD.publish:
        this.publish((this.arg[0] ?? 0) & 1);
        this.out = [];
        break;
      case CMD.subscribe:
      case CMD.unsubscribe: {
        const filter = utf8.decode(Uint8Array.from(this.out));
        this.out = [];
        if (!filter) break;
        if (cmd === CMD.subscribe) this.transport.subscribe(filter);
        else this.transport.unsubscribe(filter);
        break;
      }
      case CMD.pop:
        this.inbox.shift();
        break;
    }
  }

  private publish(retain: number): void {
    const bytes = Uint8Array.from(this.out);
    const zero = bytes.indexOf(0);
    if (zero <= 0) return; // no topic: nothing to publish
    this.transport.publish(utf8.decode(bytes.subarray(0, zero)), bytes.slice(zero + 1), !!retain);
  }
}
