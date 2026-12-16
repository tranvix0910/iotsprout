import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const BASELINE = 2.5; // V: the sensor's amplifier output idles at half the supply

const bump = (p: number, centre: number, width: number) => Math.exp(-(((p - centre) / width) ** 2));

/**
 * Photoplethysmogram shape over one beat, 0 to 1 at the systolic peak: a fast rise to the
 * systolic peak and a smaller diastolic wave after the dicrotic notch.
 */
export function pulseShape(phase: number): number {
  return bump(phase, 0.12, 0.05) + 0.35 * bump(phase, 0.35, 0.07);
}

/**
 * A PulseSensor-style optical heart-rate sensor. OUT is an analog photoplethysmogram: it rests at
 * 2.5 V and rises by up to `amplitude` volts with each heartbeat, `bpm` times a minute.
 * analogRead samples the waveform at the moment of conversion, so beat detection in the sketch
 * (PulseSensor Playground, or a hand-written threshold) runs on a realistic signal.
 */
export class HeartBeatSensor {
  /** Heart rate in beats per minute. */
  bpm = 70;
  /** Peak rise above the 2.5 V baseline, in volts. 0 means no finger on the sensor. */
  amplitude = 1.5;
  private phase = 0;
  private lastCycles = 0;

  constructor(
    private readonly runner: ModelRunner,
    out: ArduinoPin,
  ) {
    runner.setAnalog(out, () => this.volts());
  }

  /** OUT now, in volts. */
  volts(): number {
    // Integrate phase so changing bpm mid-run does not jump the waveform.
    const now = this.runner.cpu.cycles;
    const bpm = Math.min(300, Math.max(0, this.bpm));
    this.phase = (this.phase + ((now - this.lastCycles) / CLOCK_HZ) * (bpm / 60)) % 1;
    this.lastCycles = now;
    return Math.min(5, BASELINE + Math.max(0, this.amplitude) * pulseShape(this.phase));
  }
}
