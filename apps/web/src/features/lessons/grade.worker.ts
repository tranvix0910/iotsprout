/// <reference lib="webworker" />
import { needsWorld } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import type { GradeRequest, GradeResponse } from "./check";

// Grading simulates seconds of firmware, so it runs here and never blocks the page.
self.onmessage = async (e: MessageEvent<GradeRequest>) => {
  let reply: GradeResponse;
  try {
    const { project, hex, checkpoints } = e.data;
    // Robot lessons grade in the 3D sandbox; Rapier loads only for them.
    let options = {};
    if (needsWorld(checkpoints)) {
      const { prepareWorld, worldSandbox } = await import("@iotsprout/grader/world");
      await prepareWorld();
      options = { sandbox: worldSandbox };
    }
    reply = { ok: true, result: grade(project, hex, checkpoints, options) };
  } catch (err) {
    reply = { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
