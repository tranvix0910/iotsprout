---
title: "Mini CNC: read and run G-code"
slug: 03-cnc-and-gcode
order: 3
summary: A three-axis CNC router engraves the letters IO into wood by running a G-code program, parsed line by line on the Uno with feed rates turned into step timing.
durationMinutes: 75
level: intermediate
parts: [a4988]
goals:
  - "Read G-code: G0 and G1 moves, axis words, feed rate, units and modes"
  - Parse a line of G-code into its letter words on an Arduino
  - Turn a feed rate in mm/min into a delay per step
  - "Plan a cut: safe height, plunge, cut, retract"
---

A **CNC** (computer numerical control) router moves a spinning cutter through wood, plastic or aluminium along a programmed path. It is the plotter from the last lesson with a third axis, Z, that lowers the cutter into the material, and a spindle instead of a pen. Its program is **G-code**, the language almost every CNC machine, laser cutter and 3D printer reads since the 1950s.

Our machine: X and Y on belts (5 steps per mm), Z on a T8 lead screw (25 steps per mm; positive steps lower the spindle), three A4988 drivers (X on D2/D5, Y on D3/D6, Z on D4/D7). The bit starts 10 mm above a pine board. The job: engrave "IO", 1 mm deep.

### G-code in five minutes

A program is lines of **words**: a letter and a number. The letter says what the number means.

| Word  | Meaning                                                               |
| ----- | --------------------------------------------------------------------- |
| G0    | rapid move: as fast as possible, used with the cutter out of the work |
| G1    | linear move at the feed rate: the cutting move                        |
| X Y Z | where to go, in the current units                                     |
| F     | feed rate, mm per minute; it stays until changed                      |
| G21   | units are millimetres (G20: inches)                                   |
| G90   | absolute positions (G91: relative to the current position)            |
| M2    | end of program                                                        |

So `G1 Y40 F600` means "cut in a straight line to Y = 40 mm at 600 mm/min, keeping X and Z". Words that are left out keep their old value; that is called **modal**. In our program Z is depth below the start height: Z10 touches the wood, Z11 is 1 mm deep.

### Feed rate to step timing

At F mm/min on an axis with s steps per mm, the motor makes F × s steps per minute, so the time per step is

t = 60 000 000 µs / (F × s)

At F600 on a belt (s = 5): 20 000 µs per step. That is longer than `delayMicroseconds` can wait (16 383 µs), so the sketch's `wait()` uses `delay()` for long waits.

### A cut, step by step

Every cut follows the same pattern, here for the I:

```
G0 Z8          rapid down to 2 mm above the wood (safe height)
G0 X10 Y10     rapid to the start of the stroke
G1 Z11 F300    plunge 1 mm into the wood, slowly
G1 Y40 F600    cut the stroke
G0 Z8          retract to the safe height
```

Rapids only happen above the wood; every move inside it is a G1 at a controlled feed. A real cutter that rapids into the material breaks.

## Step 1: Wire the Z driver

X and Y are wired. Wire the Z driver's STEP:

| A4988 (Z) pin | Uno pin |
| ------------- | ------- |
| STEP          | 4       |

DIR is on D7 already.

**Hint:** Without Z the bit never reaches the wood, and nothing gets cut.

## Step 2: Read the parser

The program is stored in flash memory (`PROGMEM`) to save the Uno's 2 KB of RAM, and read one character at a time with `pgm_read_byte`. Each finished line goes to `run(line)`.

`word(line, 'X', keep)` finds the letter in the line and reads the number after it with `atof` ("ASCII to float"). If the letter is missing it returns `keep`, the old value: that is how modal words work.

```cpp
float word(const char *line, char c, float keep) {
  const char *p = strchr(line, c);
  return p ? atof(p + 1) : keep;
}
```

After a move, `run` prints "at X… Y…", the position the step counters say the machine reached.

```blocks
title From G-code to cuts
row prog:store:"PROGMEM program" -> line:"read a line" -> word:"word(): G X Y Z F" -> run:"run(): Z, then XY" -> drv:"3 × A4988" -> cnc:plant:"CNC router"
note run "step time from F"
```

**Hint:** `strchr` returns a pointer to the first matching character, or 0 if there is none.

## Step 3: Read the words of a line

Fill in the top of `run`:

```cpp
  int g = (int)word(line, 'G', -1);
  if (strchr(line, 'M') && (int)word(line, 'M', 0) == 2) return;
  if (g != 0 && g != 1) return;  // G21, G90: millimetres and absolute moves, our only modes
  feed = word(line, 'F', feed);
  float nx = word(line, 'X', x), ny = word(line, 'Y', y), nz = word(line, 'Z', zmm);
```

The rest of `run` is written: rapids at 2000 mm/min, cuts at `feed`; Z moves first, then X and Y together with `lineTo` (Bresenham, from the plotter lesson).

Run it. The Serial monitor echoes each line as it runs; the Sandbox shows the spindle plunge and the grooves appear in the wood. Check your work.

**Hint:** If nothing moves, `g` is still −1: every line is skipped.

## Step 4: Common mistakes, and going further

**Plunging short.** `G1 Z9.5` stops 0.5 mm above the wood: the machine runs the whole program and cuts nothing. CNC operators **touch off** before a job: they lower the bit until it just touches the work and call that height zero.

**Ignoring F.** Cutting at the rapid speed gives the same grooves here, because the sandbox has no cutting forces. On a real machine the bit would snap. The checks cannot see this mistake; a careful programmer can.

**Exercises:**

- Add an "X": two diagonal G1 strokes. Bresenham keeps them straight.
- Cut 3 mm deep in three passes of 1 mm (Z11, Z12, Z13), as real machines do so the bit is not overloaded.
- Add G91 (relative moves) to the parser: keep a flag, and add the words to the current position when it is set.
- Compare with `interpret()` in `packages/robot/src/gcode.ts`, the site's own G-code interpreter, which also does arcs (G2, G3).

**Hint:** The spindle's cut marks are recorded only where the bit is below the wood's surface, so the grooves show exactly where it cut.

## Quiz

```yaml
- question: What is the difference between G0 and G1?
  options:
    - G0 moves as fast as possible (out of the material); G1 moves in a straight line at the feed rate
    - G0 is for X and G1 for Y
    - G1 is faster
  answer: 0
  explanation: Rapids save time between cuts. Every move inside the material is a G1 at a controlled feed rate.
- question: "In `G1 Y40 F600` with no X word, what happens to X?"
  options:
    - It stays where it is, because words are modal
    - It goes to 0
    - The line is an error
  answer: 0
  explanation: A missing word keeps its last value. That keeps programs short.
- question: At F600 mm/min on an axis with 5 steps per mm, how long is each step?
  options:
    - "20 000 µs"
    - "600 µs"
    - "5 µs"
  answer: 0
  explanation: 600 × 5 = 3000 steps per minute; 60 000 000 µs / 3000 = 20 000 µs.
- question: Why does the program retract to Z8 before every rapid?
  options:
    - So rapid moves happen above the wood, never through it
    - To cool the bit
    - To change the tool
  answer: 0
  explanation: A rapid into the material would break the bit. The safe height keeps rapids in the air.
- question: Why is the program stored with PROGMEM?
  options:
    - To keep it in flash and save the Uno's 2 KB of RAM
    - To make it run faster
    - So it can be changed while running
  answer: 0
  explanation: Text constants otherwise get copied into RAM at startup. Long programs would not fit.
```
