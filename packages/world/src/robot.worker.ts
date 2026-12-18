/// <reference lib="webworker" />
import { SimulationHost, type FromWorker, type ToWorker } from "@iotsprout/sim-core";
import { actuatorBridge } from "./actuators/bridge";
import { physicsFactory } from "./physicsFactory";
import { sensorBridge } from "./sensors/bridge";

// The simulation worker for robot pages: sim-core's host plus Rapier physics in lockstep.
// Pages without robots use sim-core's own worker and never load Rapier.
declare const self: DedicatedWorkerGlobalScope;
const host = new SimulationHost(
  (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer),
  { schedule: (fn) => setTimeout(fn, 4) },
  // Actuator bridges drive the world from firmware (T15.2); sensor bridges feed the parts the
  // RobotSpec mounts (T15.3).
  physicsFactory([actuatorBridge(), sensorBridge]),
);
self.onmessage = (e: MessageEvent<ToWorker>) => host.handle(e.data);
