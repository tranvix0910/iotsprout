/// <reference lib="webworker" />
import { grade } from "@iotsprout/grader";
import type { GradeRequest, GradeResponse } from "./check";

// Grading simulates seconds of firmware, so it runs here and never blocks the page.
self.onmessage = (e: MessageEvent<GradeRequest>) => {
  let reply: GradeResponse;
  try {
    const { project, hex, checkpoints } = e.data;
    reply = { ok: true, result: grade(project, hex, checkpoints) };
  } catch (err) {
    reply = { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
