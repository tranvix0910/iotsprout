import type { PhysicsBody, PhysicsTelemetry, ReplayResult } from "@iotsprout/sim-core";
import { FrameLog, MarkLog } from "./frames";

/**
 * The page side of one sandbox run: the frames the worker sent (for drawing, telemetry, plots
 * and the timeline) and the replay check. Kept outside React state: the 3D view reads the
 * latest frame every animation frame, panels subscribe and redraw at their own pace.
 */
export class RobotRun {
  readonly log = new FrameLog();
  /** Tool marks (pen strokes, cuts, filament) the run has made. */
  readonly marks = new MarkLog();
  /** Bumped on every frame. */
  version = 0;
  private readonly listeners = new Set<() => void>();
  private readonly replays: ((r: ReplayResult) => void)[] = [];

  constructor(private readonly worker: { replay(): void }) {}

  onWorld(bodies: PhysicsBody[]): void {
    this.log.reset(bodies);
    this.marks.reset();
    this.emit();
  }

  onPoses(poses: Float32Array, ms: number, telemetry?: PhysicsTelemetry): void {
    this.log.push({ ms, poses, telemetry });
    this.marks.add(telemetry);
    this.version++;
    this.emit();
  }

  onReplay(result: ReplayResult): void {
    this.replays.shift()?.(result);
  }

  /** Re-runs the recorded inputs in the worker and compares trajectory hashes. */
  replay(): Promise<ReplayResult> {
    return new Promise((resolve) => {
      this.replays.push(resolve);
      this.worker.replay();
    });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}
