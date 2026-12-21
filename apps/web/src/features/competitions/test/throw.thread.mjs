// A grader thread that fails, for runner.test.ts.
import { parentPort } from "node:worker_threads";

parentPort.postMessage({ ok: false, message: "This project has no robot to grade" });
