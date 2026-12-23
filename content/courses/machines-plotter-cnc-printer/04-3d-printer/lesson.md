---
title: "3D printer: layer by layer"
slug: 04-3d-printer
order: 4
summary: "Four steppers print a 20 mm hollow square tube: the head traces each layer while the extruder feeds filament in step with it, and Z rises 0.2 mm between layers."
durationMinutes: 60
level: intermediate
parts: [a4988]
goals:
  - "Explain fused filament printing: extrusion, layer height and line width"
  - Synchronise the extruder with the head's motion so the bead has the same width everywhere
  - Raise Z by one layer height with a lead screw
  - Recognise first-layer and layer-height mistakes
---

A desktop 3D printer is a CNC machine that adds material instead of cutting it. A hot end melts plastic filament (PLA at about 200 °C) and pushes it out of a 0.4 mm **nozzle** while the head moves; the line of plastic it leaves, the **bead**, cools and sticks to the plate or to the layer below. One layer done, the plate or the head moves up by one **layer height**, and the next layer goes on top. Repeat, and the object grows.

Our printer: X and Y belts (5 steps per mm), a Z lead screw (25 steps per mm; positive steps raise the nozzle), and a fourth stepper, the **extruder**, on its own A4988 (STEP D12, DIR D13). The nozzle starts one first layer (0.2 mm) above the plate. The job: a 20 mm hollow square tube, five layers high.

### How much filament?

The bead must be the same width everywhere. Its cross-section is about line width × layer height: 0.45 × 0.2 = 0.09 mm². Each millimetre of bead needs that volume of plastic, so the extruder must push filament in proportion to the distance the head travels. Feed too little and the bead is thin and gappy (**under-extrusion**); too much and it blobs (**over-extrusion**).

The sketch keeps it simple: one extruder step for every 4 XY steps (0.8 mm of line). Real printers compute the exact ratio from the filament's diameter (1.75 mm) and the extruder's steps per millimetre, often 93 or more.

### Layers and Z

After each layer the nozzle rises 0.2 mm: 5 steps of the lead screw (0.04 mm each). Five layers end 0.8 mm above the first. The first layer matters most: too high and it does not stick, too low and the nozzle scrapes the plate. Printers **level** the bed and set the first-layer height with care.

Each layer is a path for the head with the extruder pushing in step:

```blocks
title Printing a layer
row path:io:"layer path" -> xy:"XY steps (Bresenham)" -> ext:"1 E step per 4 XY steps" -> drv:"X, Y, E A4988s" -> part:plant:"bead on the bed"
back part -> path "Z + 0.2 mm, next layer"
```

## Step 1: Wire the extruder driver

X, Y and Z are wired. Wire the extruder driver's STEP:

| A4988 (extruder) pin | Uno pin |
| -------------------- | ------- |
| STEP                 | 12      |

**Hint:** In the sandbox a bead appears only while the extruder turns forward. No extruder, no plastic.

## Step 2: Read the sketch

`printTo(x, y)` is the plotter's Bresenham `lineTo` with one more job: it counts every XY step in `count`, and every `XY_STEPS_PER_E` steps it pulses the extruder. `layerUp()` steps Z up 5 steps. `setup()` moves to the square's corner without extruding, then prints the four sides five times, one layer each, printing "layer 1" to "layer 5".

The head moves at 4000 µs per step (50 mm/s), a normal speed for PLA.

**Hint:** A layer is 80 mm of line: 400 XY steps and 100 extruder steps.

## Step 3: Feed the extruder

Add the extruder pulse inside `printTo`'s loop, after the axis steps:

```cpp
    if (++count % XY_STEPS_PER_E == 0) pulse(E_STEP);
```

`++count` adds one before the test, and `%` is the remainder: it is 0 every fourth step. Run it and watch the tube grow in the Sandbox (use the Orbit camera to look at it from the side). Check your work: the grader looks for the square in the first layer and in the fifth, 0.8 mm higher.

**Hint:** If the head moves but no plastic appears, the extruder is not stepping: check the wiring and the pulse.

## Step 4: Common mistakes, and going further

**Layers too tall.** 25 Z steps per layer (1 mm) lifts the nozzle far above the bead it just laid: on a real printer the plastic falls in strings. In the sandbox the fifth layer floats 4 mm up.

**Forgetting Z.** Without `layerUp()` all five layers go down at the same height: the nozzle ploughs through its own plastic.

**Exercises:**

- Print ten layers. How tall is the tube? (2 mm.)
- Make the extruder ratio 1 step per 2 XY steps and per 8. In the sandbox the bead looks the same, because it draws the line, not its volume; write down what a real printer would do in each case.
- Print a cylinder: a 36-point circle per layer.
- Add a **retract**: run the extruder back 5 steps before a move without printing, and forward again after. It stops oozing between parts.

**Hint:** The sandbox lays filament wherever the nozzle is while it extrudes, even in the air; it does not model sagging or cooling.

## Quiz

```yaml
- question: Why must the extruder step in proportion to the head's motion?
  options:
    - So the same volume of plastic goes into every millimetre of line, keeping the bead's width even
    - To keep the motors cool
    - So Z can rise
  answer: 0
  explanation: The bead's cross-section times its length is the plastic needed. Too little filament under-extrudes, too much over-extrudes.
- question: The layer height is 0.2 mm and Z moves 0.04 mm per step. How many steps per layer?
  options:
    - "5"
    - "25"
    - "0.2"
  answer: 0
  explanation: 0.2 / 0.04 = 5 steps.
- question: What does `++count % 4 == 0` do?
  options:
    - Adds one to count, then is true every fourth time
    - Divides count by 4
    - Resets count
  answer: 0
  explanation: The remainder of division by 4 is 0 for 4, 8, 12...
- question: Why is the first layer the most critical?
  options:
    - It must stick to the plate; too high it peels off, too low the nozzle scrapes
    - It uses the most plastic
    - It is printed fastest
  answer: 0
  explanation: Everything else is built on the first layer, so its height above the plate decides whether the print holds.
```
