import { NetworkModule, type NetworkSink, type NetworkTransport } from "./NetworkModule";
import { topicMatches } from "./topics";

/**
 * Several sketches on one network connection (T15.27: one board per robot, robots talking over
 * MQTT). Each sketch gets its own NetworkModule; the mux forwards what any of them publishes
 * upstream, subscribes upstream to the union of their filters, and hands each incoming message
 * only to the sketches whose own filters match, as a broker does for separate clients.
 * The upstream (the page's broker link, or a LoopbackNetwork in the grader) sends a sketch's
 * own publications back to it when it subscribed to them, so robots hear each other.
 */
export class NetworkMux implements NetworkSink {
  private readonly modules: { module: NetworkModule; filters: Set<string> }[] = [];
  private connected = false;

  constructor(private readonly upstream: NetworkTransport) {}

  /** A network module for one more sketch. */
  module(): NetworkModule {
    const filters = new Set<string>();
    const count = (f: string) => this.modules.filter((m) => m.filters.has(f)).length;
    const module = new NetworkModule({
      publish: (topic, payload, retain) => this.upstream.publish(topic, payload, retain),
      subscribe: (f) => {
        if (filters.has(f)) return;
        const first = count(f) === 0;
        filters.add(f);
        if (first) this.upstream.subscribe(f);
      },
      unsubscribe: (f) => {
        if (!filters.delete(f)) return;
        if (count(f) === 0) this.upstream.unsubscribe(f);
      },
    });
    module.setConnected(this.connected);
    this.modules.push({ module, filters });
    return module;
  }

  setConnected(connected: boolean): void {
    this.connected = connected;
    for (const m of this.modules) m.module.setConnected(connected);
  }

  deliver(topic: string, payload: Uint8Array | string): void {
    for (const m of this.modules)
      if ([...m.filters].some((f) => topicMatches(f, topic))) m.module.deliver(topic, payload);
  }
}
