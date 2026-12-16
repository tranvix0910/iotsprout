/** Why a circuit could not be solved. */
export type AnalogErrorCode =
  /** The matrix has no unique solution: a loop of voltage sources, or parallel inductors. */
  | "singular"
  /** Some nodes have no DC path to ground, so their voltage is undefined. */
  | "floating"
  /** Newton iteration did not settle within its limits. */
  | "no-convergence"
  /** A part value or the circuit itself is malformed. */
  | "invalid";

export class AnalogError extends Error {
  constructor(
    readonly code: AnalogErrorCode,
    message: string,
    /** Node names involved, sorted, when the error is about nodes. */
    readonly nodes?: string[],
  ) {
    super(message);
    this.name = "AnalogError";
  }
}

export const invalid = (message: string): AnalogError => new AnalogError("invalid", message);

/** Throws `invalid` unless `value` is a finite number (and positive when asked). */
export function checkValue(id: string, what: string, value: number, positive = false): number {
  if (!Number.isFinite(value) || (positive && value <= 0)) {
    throw invalid(
      `${id}: ${what} must be a ${positive ? "positive " : ""}finite number, got ${value}`,
    );
  }
  return value;
}
