/**
 * Arduino language data for the code editor: the API the sketch can call, shown as
 * autocomplete, and the names that get their own highlighting on top of C++.
 * Signatures follow the Arduino language reference (https://docs.arduino.cc/language-reference/).
 */

export type ApiKind = "function" | "constant" | "type" | "class";

export interface ApiEntry {
  name: string;
  kind: ApiKind;
  /** Shown next to the name, e.g. "pinMode(pin, mode)". */
  detail: string;
  doc: string;
  /** Snippet in Monaco syntax; ${1:pin} is a tab stop. Defaults to the name. */
  insert?: string;
}

const fn = (name: string, params: string[], doc: string): ApiEntry => ({
  name,
  kind: "function",
  detail: `${name}(${params.join(", ")})`,
  doc,
  insert: `${name}(${params.map((p, i) => `\${${i + 1}:${p}}`).join(", ")})`,
});
const constant = (name: string, doc: string): ApiEntry => ({
  name,
  kind: "constant",
  detail: name,
  doc,
});

export const ARDUINO_API: ApiEntry[] = [
  // Digital and analog I/O
  fn("pinMode", ["pin", "mode"], "Sets a pin to INPUT, OUTPUT or INPUT_PULLUP."),
  fn("digitalWrite", ["pin", "value"], "Sets an output pin HIGH or LOW."),
  fn("digitalRead", ["pin"], "Reads a digital pin: HIGH or LOW."),
  fn("analogRead", ["pin"], "Reads an analog pin (A0–A5) as 0–1023."),
  fn("analogWrite", ["pin", "value"], "PWM output 0–255 on pins 3, 5, 6, 9, 10 and 11."),
  fn("analogReference", ["type"], "Sets the analog input reference voltage."),
  // Time
  fn("delay", ["ms"], "Pauses the sketch for a number of milliseconds."),
  fn("delayMicroseconds", ["us"], "Pauses the sketch for a number of microseconds."),
  fn("millis", [], "Milliseconds since the board started."),
  fn("micros", [], "Microseconds since the board started."),
  // Advanced I/O
  fn("tone", ["pin", "frequency"], "Plays a square wave of the given frequency in Hz."),
  fn("noTone", ["pin"], "Stops the tone on a pin."),
  fn("pulseIn", ["pin", "value"], "Measures the length of a pulse in microseconds."),
  fn("shiftOut", ["dataPin", "clockPin", "bitOrder", "value"], "Shifts out a byte, bit by bit."),
  fn("shiftIn", ["dataPin", "clockPin", "bitOrder"], "Shifts in a byte, bit by bit."),
  // Math
  fn(
    "map",
    ["value", "fromLow", "fromHigh", "toLow", "toHigh"],
    "Re-maps a number to a new range.",
  ),
  fn("constrain", ["x", "a", "b"], "Limits a number to the range a–b."),
  fn("min", ["x", "y"], "The smaller of two numbers."),
  fn("max", ["x", "y"], "The larger of two numbers."),
  fn("abs", ["x"], "Absolute value."),
  fn("pow", ["base", "exponent"], "Raises a number to a power."),
  fn("sqrt", ["x"], "Square root."),
  fn("random", ["min", "max"], "A pseudo-random number from min up to max − 1."),
  fn("randomSeed", ["seed"], "Starts the random number generator at a seed."),
  // Bits and bytes
  fn("bitRead", ["x", "n"], "Reads bit n of a number."),
  fn("bitWrite", ["x", "n", "b"], "Writes bit n of a number."),
  fn("bitSet", ["x", "n"], "Sets bit n of a number to 1."),
  fn("bitClear", ["x", "n"], "Clears bit n of a number to 0."),
  fn("bit", ["n"], "The value of bit n (1 << n)."),
  fn("highByte", ["x"], "The high byte of a word."),
  fn("lowByte", ["x"], "The low byte of a word."),
  // Interrupts
  fn(
    "attachInterrupt",
    ["digitalPinToInterrupt(pin)", "ISR", "mode"],
    "Calls a function when a pin changes.",
  ),
  fn("detachInterrupt", ["digitalPinToInterrupt(pin)"], "Turns off an interrupt."),
  fn("digitalPinToInterrupt", ["pin"], "Interrupt number of a digital pin."),
  fn("interrupts", [], "Turns interrupts back on."),
  fn("noInterrupts", [], "Turns interrupts off."),
  // Sketch structure
  {
    name: "setup",
    kind: "function",
    detail: "void setup()",
    doc: "Runs once when the board starts.",
    insert: "void setup() {\n\t$0\n}",
  },
  {
    name: "loop",
    kind: "function",
    detail: "void loop()",
    doc: "Runs over and over after setup().",
    insert: "void loop() {\n\t$0\n}",
  },
  // Serial
  {
    name: "Serial",
    kind: "class",
    detail: "Serial",
    doc: "The USB serial port. Open the Serial monitor to see what it prints.",
  },
  fn("Serial.begin", ["baud"], "Opens the serial port at a baud rate, e.g. 9600."),
  fn("Serial.print", ["value"], "Prints text or a number."),
  fn("Serial.println", ["value"], "Prints text or a number and a new line."),
  fn("Serial.write", ["byte"], "Sends one byte."),
  fn("Serial.available", [], "How many bytes are waiting to be read."),
  fn("Serial.read", [], "Reads one byte, or -1 if none is waiting."),
  fn("Serial.parseInt", [], "Reads the next whole number."),
  fn("Serial.readStringUntil", ["terminator"], "Reads text up to a character, e.g. '\\n'."),
  // Libraries installed in the compiler
  {
    name: "Servo",
    kind: "class",
    detail: "#include <Servo.h>",
    doc: "Controls a hobby servo. Call attach(pin), then write(angle).",
  },
  // Constants
  constant("HIGH", "Pin level: 5 V."),
  constant("LOW", "Pin level: 0 V."),
  constant("INPUT", "pinMode: a high-impedance input."),
  constant("OUTPUT", "pinMode: an output."),
  constant("INPUT_PULLUP", "pinMode: an input with the internal pull-up resistor."),
  constant("LED_BUILTIN", "The pin of the board's own LED (13 on the Uno)."),
  constant("A0", "Analog pin 0."),
  constant("A1", "Analog pin 1."),
  constant("A2", "Analog pin 2."),
  constant("A3", "Analog pin 3."),
  constant("A4", "Analog pin 4 (also I2C SDA)."),
  constant("A5", "Analog pin 5 (also I2C SCL)."),
  constant("LSBFIRST", "shiftOut/shiftIn: lowest bit first."),
  constant("MSBFIRST", "shiftOut/shiftIn: highest bit first."),
  constant("CHANGE", "attachInterrupt: on any change."),
  constant("RISING", "attachInterrupt: on LOW to HIGH."),
  constant("FALLING", "attachInterrupt: on HIGH to LOW."),
  // Types
  ...["boolean", "byte", "word", "String", "size_t", "uint8_t", "uint16_t", "uint32_t"].map(
    (name): ApiEntry => ({ name, kind: "type", detail: name, doc: "Arduino data type." }),
  ),
];

/** Words highlighted as Arduino API on top of the C++ grammar. */
export const ARDUINO_WORDS = {
  functions: ARDUINO_API.filter((e) => e.kind === "function" && !e.name.includes(".")).map(
    (e) => e.name,
  ),
  constants: ARDUINO_API.filter((e) => e.kind === "constant").map((e) => e.name),
  types: ARDUINO_API.filter((e) => e.kind === "type" || e.kind === "class").map((e) => e.name),
};

/**
 * Autocomplete entries for the text before the cursor. After "Serial." only the Serial
 * methods are offered, without the "Serial." prefix (it is already typed).
 */
export function completionsFor(linePrefix: string): (ApiEntry & { label: string })[] {
  const member = /\b(\w+)\.\w*$/.exec(linePrefix)?.[1];
  if (member)
    return ARDUINO_API.filter((e) => e.name.startsWith(`${member}.`)).map((e) => {
      const label = e.name.slice(member.length + 1);
      return { ...e, label, insert: e.insert?.slice(member.length + 1) ?? label };
    });
  return ARDUINO_API.filter((e) => !e.name.includes(".")).map((e) => ({ ...e, label: e.name }));
}
