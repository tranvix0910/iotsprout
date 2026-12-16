---
title: "Digital output: a running light"
slug: 02-digital-output
order: 2
summary: Control three LEDs and make a light run from one to the next.
durationMinutes: 25
level: beginner
parts: [led, resistor]
goals:
  - Wire several LEDs, each with its own resistor
  - Store pin numbers in variables and arrays
  - Repeat code with a for loop
---

In Blink you controlled one pin. Now you will control three. Along the way you will learn three tools that make code shorter: **variables**, **arrays** and **for loops**.

A pin that is either fully on (HIGH, 5 V) or fully off (LOW, 0 V) is called a **digital output**. "Digital" means it has only two states.

## Step 1: Wire three LEDs

Each LED is wired like in Blink, but on its own pin:

| LED          | Pin | Path                                         |
| ------------ | --- | -------------------------------------------- |
| LED 1 red    | 10  | pin 10 → resistor r1 → anode → cathode → GND |
| LED 2 yellow | 11  | pin 11 → resistor r2 → anode → cathode → GND |
| LED 3 green  | 12  | pin 12 → resistor r3 → anode → cathode → GND |

The cathode of LED 1 is already wired to GND for you. All three cathodes can share the same GND pin: GND is one big connection inside the board.

**Why one resistor per LED?** Each LED needs its own current limit. If several LEDs shared one resistor, the current through it would be split between the LEDs that are on. The LED that needs the least voltage would take most of it, and the brightness would change with the number of LEDs that are on.

What you should see: no light yet.

**Hint:** Wire one LED fully, then copy the pattern. Check that each resistor goes to a different pin.

## Step 2: Light them one after another

You could write `pinMode` and `digitalWrite` three times each, but there is a shorter way.

A **variable** is a named box that holds a value. `int count = 3;` makes a box called `count` holding the whole number 3 (`int` means integer, a whole number).

An **array** is a list of values in one variable:

```cpp
int leds[] = {10, 11, 12};
```

`leds[0]` is 10, `leds[1]` is 11, `leds[2]` is 12. Counting starts at 0.

A **for loop** repeats code a number of times:

```cpp
for (int i = 0; i < count; i++) {
  pinMode(leds[i], OUTPUT);
}
```

Read it as: start with `i` at 0; while `i` is less than `count`, run the code inside `{ }`; then add one to `i` (`i++`). So the code runs for `i` = 0, 1 and 2, once for each LED.

Put the array and `count` at the top of the sketch, the loop above in `setup()`, and this in `loop()`:

```cpp
for (int i = 0; i < count; i++) {
  digitalWrite(leds[i], HIGH);
  delay(200);
  digitalWrite(leds[i], LOW);
}
```

What you should see: red, then yellow, then green, each for 200 ms, over and over.

**Hint:** If one LED never lights, check that the loop in `setup()` reaches every LED. `i < count` must use the real number of LEDs.

## Step 3: Make it your own

Try these, one at a time, and watch what changes:

- Change `delay(200)` to `delay(50)`. The light races.
- Remove the `digitalWrite(leds[i], LOW);` line. The LEDs turn on and stay on, so after the first round all three are lit.

Put the LOW line back before you check your work. Any delay you can see passes, so `delay(50)` is fine.

**Hint:** Forgetting to turn an LED off is the most common mistake in this lesson. Every HIGH needs a matching LOW.

## Quiz

```yaml
- question: "In int leds[] = {10, 11, 12}; what is leds[1]?"
  options:
    - "10"
    - "11"
    - "12"
  answer: 1
  explanation: Arrays count from 0, so leds[0] is 10 and leds[1] is 11.
- question: "How many times does the code inside for (int i = 0; i < 3; i++) run?"
  options:
    - 2 times
    - 3 times
    - 4 times
  answer: 1
  explanation: It runs for i = 0, 1 and 2, then stops because 3 is not less than 3.
- question: Why does each LED get its own resistor?
  options:
    - So each LED gets its own safe, steady current
    - Because resistors only work with one LED color
    - Resistors are only needed for the first LED
  answer: 0
  explanation: Shared resistors make the LEDs split the current unevenly. One resistor each keeps every LED safe and equally bright.
```
