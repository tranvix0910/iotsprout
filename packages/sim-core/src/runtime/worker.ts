/// <reference lib="webworker" />
import type { FromWorker, ToWorker } from "./protocol";
import { SimulationHost } from "./SimulationHost";

// Runs the CPU off the main thread so a busy sketch never blocks the page.
declare const self: DedicatedWorkerGlobalScope;
const host = new SimulationHost(
  (msg: FromWorker, transfer = []) => self.postMessage(msg, transfer),
  {
    schedule: (fn) => setTimeout(fn, 4),
  },
);
self.onmessage = (e: MessageEvent<ToWorker>) => host.handle(e.data);
