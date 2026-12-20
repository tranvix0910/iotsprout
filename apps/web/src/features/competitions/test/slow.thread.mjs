// A stand-in grader thread for runner.test.ts: blocks its own thread for workerData.busyMs
// (like the synchronous lockstep run), then answers with a passing result.
import { parentPort, workerData } from "node:worker_threads";

const end = Date.now() + workerData.cp.busyMs;
while (Date.now() < end);
parentPort.postMessage({ ok: true, result: { passed: true, results: [] } });
