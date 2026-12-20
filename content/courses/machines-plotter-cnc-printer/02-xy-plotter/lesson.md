---
title: "XY plotter: belt axes, A4988 drivers and straight lines"
slug: 02-xy-plotter
order: 2
summary: Two NEMA 17 steppers on GT2 belts move a pen over paper; Bresenham's algorithm steps both axes together so the plotter draws a square and a star with straight lines.
durationMinutes: 75
level: beginner
parts: [a4988, servo]
goals:
  - Explain how a stepper motor moves in exact steps, and why it needs a driver
  - Drive an A4988 with STEP and DIR pulses, and compute steps per millimetre for a belt
  - Draw straight lines in any direction with Bresenham's algorithm
  - Lift and lower a pen with a servo between strokes
---

A plotter draws with a real pen: one motor moves it left and right (X), another forward and back (Y), and a small servo lifts it off the paper between lines. Drawing robots, vinyl cutters and the first computer printers are plotters. Ours draws on an A4 sheet in the sandbox, and you see the ink appear.

### Steppers: motion in exact steps

A **stepper motor** turns in fixed steps instead of spinning freely. Inside, the rotor is a magnet with many teeth and the stator has coils. Energise the coils in turn and the rotor jumps to the next tooth. The common **NEMA 17** (named for its 1.7 inch face) has 200 steps per turn, 1.8° each. Count the steps and you know where the motor is, with no sensor at all.

The coils need far more current than a pin can give, in a precise sequence, so a **driver** chip does it. The **A4988** takes two signals from the Uno:

| Pin  | What it does                                            |
| ---- | ------------------------------------------------------- |
| STEP | each rising edge (LOW to HIGH) moves the motor one step |
| DIR  | HIGH or LOW sets which way the next steps go            |

The motor's torque holds it in place while no steps arrive. Push harder than its **holding torque** (0.4 N·m for this NEMA 17) and it **misses steps**: the count no longer matches where it is.

### From steps to millimetres

Each motor turns a 20-tooth pulley on a GT2 belt with 2 mm between teeth, so one turn moves the belt 20 × 2 = 40 mm:

steps per mm = 200 / 40 = 5, or 0.2 mm per step

The pen's home (both counts 0) is the paper's corner. To go to (x, y) mm the axes need x × 5 and y × 5 steps.

### Straight lines: Bresenham's algorithm

To draw a horizontal line, step X only. But a line to (40, 15) mm needs 200 X steps and 75 Y steps, spread evenly, so the pen moves along the line and not first right then up. **Bresenham's algorithm** (1965, written for exactly this: an IBM plotter) does it with whole numbers only:

1. The longer axis (here X) takes a step every time.
2. An error term starts at half the long count. Each step subtracts the short count (75).
3. Whenever the error goes below zero, the short axis takes a step too, and the error gets the long count (200) added back.

Over 200 X steps, Y steps exactly 75 times, evenly spaced. The pen never leaves the true line by more than half a step: 0.1 mm.

A line in millimetres becomes step pulses on two drivers:

```blocks
title Plotter line drawing
row line:io:"line (mm)" -> steps:"× 5 steps/mm" -> bres:"Bresenham: step X, Y or both" -> drv:"2 A4988 (STEP, DIR)" -> pen:plant:"pen on the paper"
row servo:"pen-lift servo"@3
edge servo -> pen
```

## Step 1: Wire the X driver

The Y driver, both motors and the pen servo are wired. Wire the X driver's control pins:

| A4988 pin | Uno pin |
| --------- | ------- |
| STEP      | 2       |
| DIR       | 5       |

VDD (logic, 5 V) and VMOT (motor power, from VIN) are connected, and SLP is tied to RST to keep the driver awake.

**Hint:** If the pen draws only vertical lines, X is not wired.

## Step 2: Read the sketch

```cpp
void pulse(int stepPin) {
  digitalWrite(stepPin, HIGH);
  delayMicroseconds(2);
  digitalWrite(stepPin, LOW);
}
```

One step: a 2 µs HIGH pulse, longer than the A4988's 1 µs minimum. `posX` and `posY` count where each axis is.

`penUp()` and `penDown()` write the pen servo (60 is up, 120 down) and wait 250 ms for it to move. `moveMm(x, y)` converts millimetres to steps and calls `lineTo`.

`setup()` draws a 40 mm square, prints "square done", then a five-pointed star: five points on a 20 mm circle, visited every second point (`i * 2 % 5`), which is how a star is drawn without lifting the pen.

**Hint:** At 2000 µs per step the pen moves 0.2 mm every 2 ms: 100 mm/s.

## Step 3: Write Bresenham's line

The start project has `lineTo` move X fully, then Y. Replace that with Bresenham:

```cpp
  long n = max(dx, dy), err = n / 2;
  for (long i = 0; i < n; i++) {
    if (dx >= dy) {
      pulse(X_STEP); posX += sx;
      err -= dy;
      if (err < 0) { pulse(Y_STEP); posY += sy; err += dx; }
    } else {
      pulse(Y_STEP); posY += sy;
      err -= dx;
      if (err < 0) { pulse(X_STEP); posX += sx; err += dy; }
    }
    wait(usPerStep);
  }
```

`dx` and `dy` are the step counts (always positive); `sx` and `sy` (±1) are the directions, already set on the DIR pins. Run it and watch the paper. Check your work: the grader compares the ink with the square and the star.

**Hint:** If the star's edges look like staircases, X and Y are still moving one after the other.

## Step 4: Common mistakes, and going further

**One axis at a time.** The square comes out right (its sides are along the axes), but every diagonal of the star becomes two lines at a right angle.

**Pen lift reversed.** Swap PEN_UP and PEN_DOWN and the pen hovers while drawing and touches down between shapes, leaving dots instead of lines.

**Wrong steps per millimetre.** 25 steps per mm (a lead screw's number) draws everything five times larger, off the paper.

**Exercises:**

- Draw your initials. Each letter is a list of strokes; lift the pen between them.
- Halve the delay per step. Does the drawing change? A real stepper loses torque at high step rates; this one's model keeps it, so the limit here is the servo's pen lift.
- Draw a circle with 72 short lines. How short can the lines be before you see corners? (The pen is 0.8 mm wide.)

**Hint:** The Telemetry shows `drvX` and `drvY`, the drivers' step counts; they should end at 0 when the plotter goes home.

## Quiz

```yaml
- question: Why does a stepper motor need no position sensor in a plotter?
  options:
    - It moves exactly one step per pulse, so counting pulses gives its position
    - It has a built-in GPS
    - The pen tells the Uno where it is
  answer: 0
  explanation: As long as it never misses a step, the step count is the position. Machines home against a switch at power-up to start from a known zero.
- question: A 200-step motor turns a 20-tooth GT2 pulley (2 mm pitch). How many steps per millimetre?
  options:
    - "5"
    - "25"
    - "200"
  answer: 0
  explanation: One turn moves 20 × 2 = 40 mm, so 200 steps / 40 mm = 5 steps per mm.
- question: In Bresenham's algorithm, when does the shorter axis take a step?
  options:
    - Whenever the error term goes below zero
    - Every second step
    - At the end of the line
  answer: 0
  explanation: The error subtracts the short count each step and adds the long count back when the short axis steps, so its steps are spread evenly.
- question: What does the A4988's DIR pin do?
  options:
    - Sets the direction of the next steps
    - Turns the motor off
    - Sets the step size
  answer: 0
  explanation: STEP moves one step on each rising edge; DIR, HIGH or LOW, says which way.
- question: What happens if the load on a stepper exceeds its torque?
  options:
    - It misses steps, and the step count no longer matches its position
    - It spins faster
    - Nothing
  answer: 0
  explanation: The rotor falls behind the magnetic field and slips to the next position; open-loop machines cannot tell.
```
