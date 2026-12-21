import { parentPort, workerData } from "node:worker_threads";
import type { Checkpoints, Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";

/*
 * One competition grading on its own thread (runner.ts): the lockstep run is 7–13 s of
 * synchronous CPU, which on the request thread would stall every other request.
 */
const { project, hex, cp } = workerData as { project: Project; hex: string; cp: Checkpoints };
try {
  await prepareWorld();
  parentPort!.postMessage({ ok: true, result: grade(project, hex, cp, { sandbox: worldSandbox }) });
} catch (err) {
  parentPort!.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) });
}
