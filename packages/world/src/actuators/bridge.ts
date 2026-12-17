import { attachedParts } from "@iotsprout/sim-core";
import type { BridgeFactory } from "../physicsFactory";
import type { WorldPlugin } from "../world";

export interface ActuatorBridgeOptions {
  /**
   * World inputs whose value is negated: a motor mounted mirrored, or wired the other way round,
   * so that the sketch's "forward" turns the wheel backward as on the real robot.
   */
  invert?: string[];
}

/**
 * The world input id an actuator channel feeds: the part id ("servo1", "esc1", "step1"), or
 * the part id and channel for a part with several ("drv1:A", "drv1:B", "pca1:0").
 */
export const actuatorInput = (part: string, channel: string) =>
  channel ? `${part}:${channel}` : part;

/**
 * Firmware outputs to the 3D world: every 1 ms, before the physics step, reads each attached
 * actuator part's channels (sim-core `ModelInstance.actuators()`) and sets the world input of
 * the same name (see `actuatorInput`):
 *
 * | Part                         | Input id          | Value                                 |
 * | ---------------------------- | ----------------- | ------------------------------------- |
 * | L298N, L293D, TB6612FNG      | `drv:A`, `drv:B`  | motor drive −1…1 (average over 1 ms)  |
 * | DC motor on any terminals    | `motor`           | duty −1…1 (average volts / 5 V)       |
 * | servo (pin or PCA9685)       | `servo`           | pulse width, µs                       |
 * | PCA9685 outputs              | `pca:0`…`pca:15`  | HIGH time per cycle, µs               |
 * | A4988, 28BYJ-48 + ULN2003    | `drv`, `step`     | rotor position, full steps            |
 * | ESC                          | `esc`             | throttle 0–1 once armed               |
 *
 * World models read them: wheel motors by `wheel.motor.actuator`, `servoPlugin`,
 * `stepperPlugin` and `bldcPlugin` by their input. Values only reach `world.setInput` when they
 * change, so the recording stays small while outputs are steady.
 *
 * Known limits: a motor's drive is averaged per 1 ms step, so PWM slower than ~1 kHz (the Uno's
 * 490 Hz analogWrite) reaches the motor as a ripple between steps, as on the real motor; a
 * reversed wiring is declared with `invert`, not traced from the canvas.
 */
export function actuatorBridge(options: ActuatorBridgeOptions = {}): BridgeFactory {
  const invert = new Set(options.invert ?? []);
  return (engine) => {
    const reads: { input: string; read: () => number; sign: number }[] = [];
    for (const [part, instance] of attachedParts(engine.models))
      for (const [channel, read] of Object.entries(instance.actuators?.() ?? {})) {
        const input = actuatorInput(part, channel);
        reads.push({ input, read, sign: invert.has(input) ? -1 : 1 });
      }
    const plugin: WorldPlugin = {
      name: "actuator-bridge",
      beforeStep(w) {
        for (const r of reads) w.setInput(r.input, r.sign * r.read());
      },
    };
    return [plugin];
  };
}
