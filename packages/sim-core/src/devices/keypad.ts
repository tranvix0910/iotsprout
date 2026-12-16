import type { AvrRunner } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";

/** Key labels of the 4x4 membrane keypad, row by row (the element's default layout). */
export const KEYPAD_4X4 = ["123A", "456B", "789C", "*0#D"];
/** Key labels of the 4x3 membrane keypad. */
export const KEYPAD_4X3 = ["123", "456", "789", "*0#"];

/**
 * A membrane keypad: each held key joins its row wire to its column wire. Libraries such as
 * Keypad scan by switching one line at a time to OUTPUT LOW and reading the others, so the
 * contacts are re-applied on every port write, not only on pin edges: a pinMode() change alone
 * starts a scan step. A line driven by the sketch passes its level to the lines joined to it;
 * lines nothing drives are released (they read their pull-up).
 */
export class MembraneKeypad {
  /** Labels of the keys held down, e.g. "5" or "1#". */
  pressed = "";
  private applied = new Map<ArduinoPin, boolean | undefined>();

  constructor(
    private readonly runner: AvrRunner,
    private readonly rows: (ArduinoPin | undefined)[],
    private readonly cols: (ArduinoPin | undefined)[],
    private readonly labels: string[] = cols.length === 3 ? KEYPAD_4X3 : KEYPAD_4X4,
  ) {
    runner.onPortWrite(() => this.sync());
    this.sync();
  }

  /** Board pins the keypad drives; the circuit glue must leave them alone. */
  get drives(): ArduinoPin[] {
    return [...this.rows, ...this.cols].filter((p): p is ArduinoPin => p !== undefined);
  }

  press(keys: string): void {
    this.pressed = keys;
    this.sync();
  }

  private sync(): void {
    const level = (p: ArduinoPin | undefined) =>
      p && this.runner.isOutput(p) ? this.runner.readPin(p) : undefined;
    const want = new Map<ArduinoPin, boolean | undefined>(this.drives.map((p) => [p, undefined]));
    this.labels.forEach((line, r) =>
      [...line].forEach((label, c) => {
        if (!this.pressed.includes(label)) return;
        const row = this.rows[r];
        const col = this.cols[c];
        if (!row || !col) return;
        const fromRow = level(row);
        const fromCol = level(col);
        // A LOW wins when two driven lines meet, as an open-drain scan expects.
        if (fromRow !== undefined && fromCol === undefined) merge(want, col, fromRow);
        if (fromCol !== undefined && fromRow === undefined) merge(want, row, fromCol);
      }),
    );
    for (const [pin, high] of want) {
      if (this.applied.get(pin) === high && this.applied.has(pin)) continue;
      this.applied.set(pin, high);
      if (high === undefined) this.runner.releasePin(pin);
      else this.runner.setPin(pin, high);
    }
  }
}

function merge(want: Map<ArduinoPin, boolean | undefined>, pin: ArduinoPin, high: boolean) {
  const prev = want.get(pin);
  want.set(pin, prev === undefined ? high : prev && high);
}
