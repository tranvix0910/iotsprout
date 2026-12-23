/**
 * Competition grading runs off the request thread (runner.ts): a slow grading must not stall
 * other requests, and one over its wall-clock cap is stopped and answered 504.
 */
import type { Checkpoints, Project } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../auth/rateLimit";
import * as h from "./handlers";
import { OFFICIAL } from "./official";
import { gradeOnThread } from "./runner";

const slow = new URL("./test/slow.thread.mjs", import.meta.url);
const busy = (ms: number) => ({ busyMs: ms }) as unknown as Checkpoints;
const project = {} as Project;

function ctx(limitMs: number, busyMs: number): h.Ctx {
  return {
    db: {} as h.Ctx["db"],
    userId: "u1",
    runs: createRateLimiter({ limit: 100, windowMs: 60_000 }),
    compile: async () => ({ ok: true, hex: "" }),
    grade: (p, hex) => gradeOnThread(p, hex, busy(busyMs), limitMs, slow),
    official: (id) => ({ ...OFFICIAL[id], project: OFFICIAL[id].project() }),
  };
}
const post = () =>
  new Request("http://test/api/competitions/sumo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "void setup(){}" }),
  });

describe("grading on a worker thread", () => {
  it("keeps the event loop free while a grading runs", async () => {
    const run = gradeOnThread(project, "", busy(1500), 10_000, slow);
    // A timer on this thread fires on time although the grading blocks its own thread.
    const t0 = Date.now();
    await new Promise((r) => setTimeout(r, 50));
    expect(Date.now() - t0).toBeLessThan(500);
    await expect(run).resolves.toEqual({ passed: true, results: [] });
  });

  it("answers another request while a submission is being graded", async () => {
    const c = ctx(10_000, 1500);
    const submitting = h.submit(c, "sumo", post());
    const t0 = Date.now();
    // No database: getBoard answers straight away, if the thread is free.
    const board = await h.getBoard({ ...c, db: undefined }, "sumo");
    expect(board.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(500);
    // Meanwhile the one-at-a-time limit still holds.
    expect((await h.submit(c, "sumo", post())).status).toBe(503);
    const res = await submitting;
    expect(res.status).toBe(200);
    expect((await res.json()).accepted).toBe(false);
  });

  it("stops a grading over its wall-clock cap and answers 504", async () => {
    const t0 = Date.now();
    const res = await h.submit(ctx(300, 60_000), "sumo", post());
    expect(res.status).toBe(504);
    expect(Date.now() - t0).toBeLessThan(5000);
    // The slot is free again afterwards.
    expect((await h.submit(ctx(10_000, 10), "sumo", post())).status).toBe(200);
  });

  it("passes a grader error on", async () => {
    const entry = new URL("./test/throw.thread.mjs", import.meta.url);
    await expect(gradeOnThread(project, "", busy(0), 5000, entry)).rejects.toThrow("no robot");
  });
});
